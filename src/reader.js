import { prepareContent, safeURL } from './content.js';
import { paginate, pageForAnchor } from './pagination.js';
import { destination, navigationKeys, createNavigationSequence } from './navigation.js';
import { read, write, positionKey, restoreAnchor, savePosition, pruneStorage } from './storage.js';
import { createReaderTools } from './tools.js';
const $ = selector => document.querySelector(selector);
const defaults = { brightness:100, fontSize:19, lineHeight:1.6, width:76 };
const limits = { brightness:[75,125], fontSize:[16,30], lineHeight:[1.35,1.9], width:[48,100] };
let settings = { ...defaults }, pages = [], current = 0, anchor = 0, source, article, controller, layoutTimer;
let ready = false, savedPositionKey, positionTimer, readerTools;
const metrics = { turns:[], preparationMs:0 };
const navigationSequence = createNavigationSequence();
function cleanSettings(value) {
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, Number.isFinite(value?.[key]) ? Math.max(limits[key][0], Math.min(limits[key][1], value[key])) : fallback]));
}
function applySettings() {
  const style = document.documentElement.style;
  for (const [name, color] of [['body',[102,204,136]], ['heading',[153,238,170]]]) style.setProperty(`--${name}`, `rgb(${color.map(channel => Math.min(255, Math.round(channel * settings.brightness / 100))).join(' ')})`);
  style.setProperty('--font-size', `${settings.fontSize}px`);
  style.setProperty('--line-height', settings.lineHeight);
  style.setProperty('--column', `${settings.width}ch`);
  for (const key of Object.keys(defaults)) {
    $(`#${key}`).value = settings[key];
    $(`#${key}-value`).value = `${settings[key]}${key === 'brightness' ? '%' : key === 'fontSize' ? ' px' : key === 'width' ? ' ch' : ''}`;
  }
}
async function loadArticle() {
  const params = new URL(location.href).searchParams;
  const demo = params.get('demo');
  if (demo && location.protocol !== 'chrome-extension:') {
    const { fixtures } = await import('../fixtures/articles.js');
    if (!fixtures[demo]) throw new Error('Unknown local fixture.');
    return fixtures[demo];
  }
  if (params.has('error')) throw new Error('The local article session could not be saved. Close other Steady Reader tabs to free session space, then try again.');
  if (location.protocol === 'chrome-extension:' && params.get('id')) {
    const key = `article:${params.get('id')}`;
    const record = (await chrome.storage.session.get(key))[key];
    if (!record) throw new Error('This article session has expired. Return to the original website and use the Steady Reader toolbar button again.');
    const url = safeURL(record.url);
    if (url) { $('#original').href = url; $('#original').hidden = false; }
    if (record.error) throw new Error(record.error);
    return record;
  }
  throw new Error('Open a web article, then use the Steady Reader toolbar button.');
}
function showError(error) {
  ready = false; document.documentElement.dataset.state = 'error';
  $('#message').textContent = error.message; $('#message').hidden = false;
  $('#visible').replaceChildren(); $('#surface').setAttribute('aria-busy','false');
  $('#progress').textContent = 'Article unavailable'; $('#previous').disabled = $('#next').disabled = true;
}
function showPage(number, record = true) {
  if (!ready) return;
  const begin = performance.now();
  current = Math.max(0, Math.min(pages.length - 1, number));
  const page = pages[current];
  $('#visible').replaceChildren(page.element);
  $('#visible').setAttribute('aria-label', `Page ${current + 1} of ${pages.length}`);
  $('#progress').textContent = `Page ${current + 1} of ${pages.length}`;
  $('#previous').disabled = current === 0; $('#next').disabled = current === pages.length - 1;
  anchor = page.start;
  readerTools?.pageChanged();
  if (record && savedPositionKey) {
    clearTimeout(positionTimer);
    positionTimer = setTimeout(() => savePosition(savedPositionKey, anchor, source.textContent).catch(storageError), 200);
  }
  if (record) {
    // Forces layout to include style/layout work. rAF is a scheduling proxy, not display latency.
    page.element.getBoundingClientRect();
    const measurement = { domAndLayoutMs:performance.now() - begin, nextFrameMs:null };
    metrics.turns.push(measurement);
    if (metrics.turns.length > 100) metrics.turns.shift();
    requestAnimationFrame(() => { measurement.nextFrameMs = performance.now() - begin; });
  }
}
async function repaginate() {
  clearTimeout(layoutTimer);
  navigationSequence.reset();
  controller?.abort(); controller = new AbortController();
  const local = controller, savedAnchor = anchor;
  ready = false; $('#surface').setAttribute('aria-busy','true'); document.documentElement.dataset.state = 'preparing';
  $('#previous').disabled = $('#next').disabled = true;
  $('#progress').textContent = 'Preparing pages…';
  const rect = $('#surface').getBoundingClientRect();
  $('#measure').style.width = `${rect.width}px`; $('#measure').style.height = `${rect.height}px`;
  const begin = performance.now();
  try {
    const result = await paginate(source, $('#measure'), { signal:local.signal });
    if (local.signal.aborted) return;
    pages = result.pages; metrics.preparationMs = performance.now() - begin;
    readerTools.layoutReady();
    ready = true; $('#message').hidden = true;
    showPage(pageForAnchor(pages, savedAnchor), false);
    anchor = savedAnchor;
    $('#surface').setAttribute('aria-busy','false'); document.documentElement.dataset.state = 'ready';
  } catch (error) { if (error.name !== 'AbortError') showError(error); }
}
function scheduleLayout() {
  if (!source) return;
  navigationSequence.reset();
  ready = false; controller?.abort(); clearTimeout(layoutTimer);
  $('#previous').disabled = $('#next').disabled = true;
  $('#surface').setAttribute('aria-busy','true');
  layoutTimer = setTimeout(repaginate, 100);
}
function storageError() {
  $('#progress').textContent = `Page ${current + 1} of ${pages.length} · Local save failed`;
}
readerTools = createReaderTools({
  state:()=>({ready,pages,current,anchor,source,article,savedPositionKey}),
  navigate:offset=>{showPage(pageForAnchor(pages,offset));anchor=offset;},
  focusReading:()=>$('#surface').focus({preventScroll:true}),
});
$('#previous').addEventListener('click', () => { showPage(current - 1); $('#surface').focus({ preventScroll:true }); });
$('#next').addEventListener('click', () => { showPage(current + 1); $('#surface').focus({ preventScroll:true }); });
$('#surface').addEventListener('keydown', event => {
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey
    || (!navigationKeys.has(event.key) && !readerTools.handles(event.key))
    || (event.target !== $('#surface') && event.target.closest('a,button,input,select,textarea,[contenteditable],[role="button"]'))) {
    navigationSequence.reset();
    return;
  }
  event.preventDefault();
  if (event.repeat || !ready) return;
  if (readerTools.handles(event.key)) { navigationSequence.reset();readerTools.handle(event.key);return; }
  const key = navigationSequence.press(event.key);
  if (key !== null) showPage(destination(key, event.shiftKey, current, pages.length));
});
$('#surface').addEventListener('focusout', () => navigationSequence.reset());
window.addEventListener('blur', () => navigationSequence.reset());
$('#surface').addEventListener('wheel', event => event.preventDefault(), { passive:false });
$('#surface').addEventListener('touchmove', event => event.preventDefault(), { passive:false });
$('#surface').addEventListener('pointerdown', event => { if (!event.target.closest('a')) $('#surface').focus({ preventScroll:true }); });
$('#settings-open').addEventListener('click', () => $('#settings').showModal());
for (const key of Object.keys(defaults)) $(`#${key}`).addEventListener('input', event => {
  settings[key] = Number(event.target.value); applySettings();
  write('steady-settings', settings).catch(storageError);
  if (key !== 'brightness') scheduleLayout();
});
$('#reset').addEventListener('click', () => { settings = { ...defaults }; applySettings(); write('steady-settings', settings).catch(storageError); scheduleLayout(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && source && savedPositionKey) {
    clearTimeout(positionTimer); savePosition(savedPositionKey, anchor, source.textContent).catch(storageError);
  }
});
new ResizeObserver(() => {
  if (!source) return;
  const surface = $('#surface').getBoundingClientRect();
  const measured = $('#measure').getBoundingClientRect();
  // The observer also fires on registration. Do not rebuild an already measured layout.
  if (Math.abs(surface.width - measured.width) > .01 || Math.abs(surface.height - measured.height) > .01) scheduleLayout();
}).observe($('#surface'));
// Read-only diagnostics make continuity and timing checks possible without exposing hidden pages to AT.
globalThis.steadyReader = {
  get state() { return { ready, current, anchor, total:pages.length, text:source?.textContent, intervals:pages.map(({start,end}) => ({start,end})), pageTexts:pages.map(p => p.element.textContent), settings:{...settings}, metrics:structuredClone(metrics), tools:readerTools.diagnostics }; },
};
try {
  // Local storage is optional for reading: failed reads fall back to defaults instead of blocking the article.
  settings = cleanSettings(await read('steady-settings').catch(() => null)); applySettings();
  await document.fonts.ready;
  article = await loadArticle(); document.title = `${article.title || 'Article'} — Steady Reader`;
  const url = safeURL(article.url);
  if (url) { $('#original').href = url; $('#original').hidden = false; }
  source = prepareContent(article);
  if (article.lang) $('#visible').lang = article.lang;
  if (['ltr','rtl'].includes(article.dir)) $('#visible').dir = $('#measure').dir = article.dir;
  savedPositionKey = await positionKey(article.url + (article.mode === 'selection' ? `\nselection:${source.textContent}` : ''));
  pruneStorage(savedPositionKey).catch(() => {});
  anchor = restoreAnchor(await read(savedPositionKey).catch(() => null), source.textContent);
  await readerTools.load();
  await repaginate(); $('#surface').focus({ preventScroll:true });
} catch (error) { showError(error); }
