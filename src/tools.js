import { findMatches, nextMatch, createJumpHistory } from './reading-tools.js';
import { pageForAnchor } from './pagination.js';
import { read, write, restoreAnchor, positionSnapshot } from './storage.js';

export function createReaderTools({state, navigate, focusReading}) {
  const $ = selector => document.querySelector(selector);
  const history = createJumpHistory();
  const keys = new Set(['/','n','N','t','m','u','U','?','Escape']);
  let query = '', matches = [], active = -1, headings = [], targets = new Map(), bookmarks = [], bookmarkKey;
  const announce = message => { $('#tool-status').textContent = message; };
  function open(id, focus) {
    if (!state().ready && id !== 'help' && id !== 'tools') return;
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    $(`#${id}`).showModal();
    if (focus) $(focus).focus({preventScroll:true});
  }
  function close(id) { if ($(`#${id}`).open) $(`#${id}`).close(); }
  function controls() {
    for (const id of ['tools-search','tools-outline','tools-bookmarks']) $(`#${id}`).disabled = !state().ready;
    $('#jump-back').disabled = !history.canBack || !state().ready;
    $('#jump-forward').disabled = !history.canForward || !state().ready;
  }
  function jump(offset) {
    const current = state();
    if (!current.ready) return;
    const destination = Math.max(0,Math.min(current.source.textContent.length - 1,offset));
    history.record(current.anchor,destination);
    navigate(destination); controls();
  }
  function returnTo(direction) {
    if (!state().ready) return;
    const offset = direction > 0 ? history.forward(state().anchor) : history.back(state().anchor);
    if (offset === null) { announce(direction > 0 ? 'No next jump position.' : 'No previous jump position.'); return; }
    navigate(offset); controls();
  }
  function rangeFor(page, start, end) {
    const range = document.createRange();
    const walker = document.createTreeWalker(page,NodeFilter.SHOW_TEXT);
    let offset = 0, started = false;
    while (walker.nextNode()) {
      const node = walker.currentNode, next = offset + node.length;
      if (!started && start < next) { range.setStart(node,start-offset); started = true; }
      if (started && end <= next) { range.setEnd(node,end-offset); return range; }
      offset = next;
    }
    return null;
  }
  function highlight() {
    if (!CSS.highlights || typeof Highlight === 'undefined') return;
    CSS.highlights.delete('reader-matches'); CSS.highlights.delete('reader-active');
    const {pages,current} = state();
    const page = pages[current];
    if (!page || !matches.length) return;
    const normal = new Highlight(), selected = new Highlight();
    // Binary search the first possibly visible match. Offscreen matches do not create ranges.
    let lo = 0, hi = matches.length;
    while (lo < hi) { const mid = (lo+hi)>>1; if (matches[mid].end <= page.start) lo=mid+1; else hi=mid; }
    for (let i=lo; i<matches.length && matches[i].start<page.end; i++) {
      const match = matches[i];
      const range = rangeFor(page.element,Math.max(page.start,match.start)-page.start,Math.min(page.end,match.end)-page.start);
      if (range) (i === active ? selected : normal).add(range);
    }
    CSS.highlights.set('reader-matches',normal); CSS.highlights.set('reader-active',selected);
  }
  function searchSummary() {
    if (!query) return '';
    return matches.length ? `${active < 0 ? matches.length + ' matches' : 'Match ' + (active+1) + ' of ' + matches.length}` : 'No matches';
  }
  function updateSearch() {
    const value = $('#search-query').value;
    if (value !== query) { query = value; active = -1; matches = findMatches(state().source?.textContent || '',query); }
    $('#search-count').textContent = query ? searchSummary() : 'Search the complete article. Enter opens a matching page.';
    $('#search-next').disabled = $('#search-previous').disabled = !matches.length;
    highlight(); announce(searchSummary());
  }
  function searchStep(direction) {
    // Re-read synchronously so immediate Enter cannot use an earlier query's matches.
    updateSearch();
    active = nextMatch(matches,active,direction,state().anchor);
    if (active < 0) return;
    jump(matches[active].start); close('search');
    $('#search-count').textContent = searchSummary(); announce(searchSummary()); focusReading();
  }
  function search() { open('search','#search-query'); updateSearch(); $('#search-query').select(); }
  function outline() {
    const list = $('#outline-list'); list.replaceChildren();
    for (const heading of headings) {
      const item = document.createElement('li'), button = document.createElement('button');
      button.type = 'button'; button.style.paddingInlineStart = `${Math.min(heading.level-1,4)+1}ch`;
      button.textContent = `${heading.title} · Page ${pageForAnchor(state().pages,heading.offset)+1}`;
      button.addEventListener('click',()=>{jump(heading.offset);close('outline');});
      item.append(button); list.append(item);
    }
    open('outline',headings.length ? '#outline-list button' : '#outline-close');
  }
  function renderBookmarks() {
    const list = $('#bookmark-list'); list.replaceChildren();
    $('#bookmark-count').textContent = bookmarks.length ? `${bookmarks.length} saved bookmark${bookmarks.length === 1 ? '' : 's'}` : 'No bookmarks for this article.';
    for (const bookmark of bookmarks) {
      const item = document.createElement('li'), button = document.createElement('button'), remove = document.createElement('button');
      const offset = restoreAnchor(bookmark.position,state().source.textContent);
      button.type = remove.type = 'button';
      button.textContent = `${bookmark.label} · Page ${pageForAnchor(state().pages,offset)+1}`;
      button.setAttribute('aria-label',`Go to ${bookmark.label}`);
      button.addEventListener('click',()=>{jump(offset);close('bookmarks');});
      remove.textContent = 'Remove'; remove.setAttribute('aria-label',`Remove ${bookmark.label}`);
      remove.addEventListener('click',async()=>{
        try {
          const remaining = (await storedBookmarks()).filter(entry=>entry.id !== bookmark.id);
          await write(bookmarkKey,remaining); bookmarks = remaining; renderBookmarks(); $('#bookmark-label').focus();
          announce('Bookmark removed.');
        } catch { $('#bookmark-count').textContent = 'Could not remove bookmark. Local storage is unavailable.'; }
      });
      item.append(button,remove); list.append(item);
    }
  }
  async function storedBookmarks() {
    const stored = await read(bookmarkKey);
    return Array.isArray(stored) ? stored.filter(entry=>typeof entry?.id==='string' && typeof entry.label==='string' && entry.label.length<=120 && Number.isFinite(entry.position?.offset) && typeof entry.position?.before==='string' && typeof entry.position?.after==='string').slice(0,100) : [];
  }
  async function bookmarkDialog() {
    try { bookmarks = await storedBookmarks(); }
    catch { announce('Could not load bookmarks. Local storage is unavailable.'); return; }
    const heading = headings.findLast(item=>item.offset <= state().anchor);
    $('#bookmark-label').value = (heading?.title || `Page ${state().current+1}`).slice(0,120);
    renderBookmarks(); open('bookmarks','#bookmark-label'); $('#bookmark-label').select();
  }
  async function saveBookmark() {
    const button = $('#bookmark-save');
    if (button.disabled || !state().ready) return;
    if (bookmarks.length >= 100) { $('#bookmark-count').textContent = 'This article has 100 bookmarks. Remove one before adding another.'; return; }
    button.disabled = true;
    try {
      const label = $('#bookmark-label').value.trim() || `Page ${state().current+1}`;
      const bookmark = {id:crypto.randomUUID(),label,position:positionSnapshot(state().anchor,state().source.textContent)};
      const latest = await storedBookmarks();
      if (latest.length >= 100) { $('#bookmark-count').textContent = 'This article has 100 bookmarks. Remove one before adding another.'; return; }
      const updated = [...latest,bookmark]; await write(bookmarkKey,updated); bookmarks = updated;
      renderBookmarks(); $('#bookmark-count').textContent = `Saved “${label}”.`; announce('Bookmark saved.');
    } catch { $('#bookmark-count').textContent = 'Could not save bookmark. Local storage may be full or unavailable.'; }
    finally { button.disabled = false; }
  }

  $('#tools-open').addEventListener('click',()=>{controls();open('tools','#tools-search');});
  $('#tools-search').addEventListener('click',search);
  $('#tools-outline').addEventListener('click',outline);
  $('#tools-bookmarks').addEventListener('click',bookmarkDialog);
  $('#tools-help').addEventListener('click',()=>open('help','#help-close'));
  $('#jump-back').addEventListener('click',()=>{returnTo(-1);close('tools');});
  $('#jump-forward').addEventListener('click',()=>{returnTo(1);close('tools');});
  $('#search-query').addEventListener('input',updateSearch);
  $('#search-query').addEventListener('keydown',event=>{
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); if (!event.repeat) searchStep(event.shiftKey ? -1 : 1); }
  });
  $('#search-next').addEventListener('click',()=>searchStep(1));
  $('#search-previous').addEventListener('click',()=>searchStep(-1));
  $('#bookmark-save').addEventListener('click',saveBookmark);
  $('#bookmark-label').addEventListener('keydown',event=>{if(event.key==='Enter' && !event.isComposing){event.preventDefault();if(!event.repeat)saveBookmark();}});
  for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click',()=>close(button.dataset.close));
  for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close',()=>{if(!document.querySelector('dialog[open]'))focusReading();});
  $('#visible').addEventListener('click',event=>{
    const link = event.target.closest('a[href]');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !state().ready) return;
    const url = new URL(link.href), original = new URL(state().article.url);
    let target; try { target = decodeURIComponent(url.hash.slice(1)); } catch { return; }
    url.hash = original.hash = '';
    if (url.href === original.href && link.href.includes('#') && (!target || targets.has(target))) {
      event.preventDefault(); jump(target ? targets.get(target) : 0); focusReading();
    }
  });
  return {
    handles:key=>keys.has(key),
    handle(key) {
      if (key === '/') search();
      else if (key === 'n' || key === 'N') { if (!query) search(); else searchStep(key === 'N' ? -1 : 1); }
      else if (key === 't') outline();
      else if (key === 'm') bookmarkDialog();
      else if (key === 'u' || key === 'U') returnTo(key === 'U' ? 1 : -1);
      else if (key === '?') open('help','#help-close');
      else if (key === 'Escape') { query = ''; matches = []; active = -1; $('#search-query').value = ''; highlight(); announce('Search cleared.'); }
    },
    async load() {
      bookmarkKey = state().savedPositionKey.replace(/^position:/,'bookmarks:');
      // Bookmarks are optional; bookmarkDialog reads storage again and reports a failure when opened.
      try { bookmarks = await storedBookmarks(); } catch { bookmarks = []; }
    },
    layoutReady() {
      const root = state().source;
      headings = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(el=>({title:el.textContent.trim(),level:Number(el.tagName[1]),offset:Number(el.dataset.start)})).filter(heading=>heading.title);
      targets = new Map();
      for (const element of root.querySelectorAll('[data-source-id],[data-source-name]')) {
        for (const target of [element.dataset.sourceId,element.dataset.sourceName]) if (target && !targets.has(target)) targets.set(target,Number(element.dataset.start));
      }
    },
    pageChanged() {
      const page = state().pages[state().current], match = matches[active];
      if (match && page && (match.end <= page.start || match.start >= page.end)) active = -1;
      highlight(); controls(); announce(searchSummary());
    },
    get diagnostics() { return {query,matches:matches.map(match=>({...match})),active,headings:headings.map(heading=>({...heading})),bookmarks:bookmarks.map(bookmark=>({...bookmark})),canBack:history.canBack,canForward:history.canForward}; },
  };
}
