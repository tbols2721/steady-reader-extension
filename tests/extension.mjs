import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import { serve } from '../scripts/serve.mjs';
import { checkVimBindings } from './vim-browser.mjs';
import { checkReaderTools } from './tools-browser.mjs';
import { checkAnchorRecovery } from './anchor-browser.mjs';

const profile = await mkdtemp('/tmp/steady-reader-chrome-');
const server = await serve(0);
const base = `http://127.0.0.1:${server.address().port}`;
const context = await chromium.launchPersistentContext(profile, {
  executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless:process.env.HEADED !== '1', viewport:{width:1280,height:900},
  ignoreDefaultArgs:['--disable-extensions'], args:['--enable-unsafe-extension-debugging'],
});
const errors = [], requests = [], results = [];
let expectedSanitizerCSP = [];
context.on('page', page => {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && page.url().startsWith('chrome-extension:')) errors.push(message.text()); });
  page.on('request', request => { if (page.url().startsWith('chrome-extension:') && /^https?:/.test(request.url())) requests.push(request.url()); });
});
const session = await context.browser().newBrowserCDPSession();
const { id } = await session.send('Extensions.loadUnpacked', { path:path.resolve(process.env.EXTENSION_PATH || '.') });
const extensionURL = `chrome-extension://${id}/`;
// Triggering the action before the service worker registers its listeners intermittently opens nothing.
if (!context.serviceWorkers().some(worker => worker.url().startsWith(extensionURL))) {
  await context.waitForEvent('serviceworker', { predicate:worker => worker.url().startsWith(extensionURL), timeout:30000 });
}
// The serviceworker event can precede top-level listener registration.
const actionWorker = context.serviceWorkers().find(worker=>worker.url().startsWith(extensionURL));
let actionRegistered = false;
for (let attempt=0; attempt<120; attempt++) {
  actionRegistered = await actionWorker.evaluate(() => chrome.action.onClicked.hasListeners()).catch(() => false);
  if (actionRegistered) break;
  await new Promise(resolve=>setTimeout(resolve,50));
}
assert.ok(actionRegistered,'actual extension toolbar listener registered');
const state = page => page.evaluate(() => steadyReader.state);
async function ready(page) {
  await page.locator('html[data-state="ready"]').waitFor({timeout:30000});
  await page.waitForFunction(() => {
    const surface = document.querySelector('#surface').getBoundingClientRect();
    const measure = document.querySelector('#measure').getBoundingClientRect();
    return steadyReader.state.ready && Math.abs(surface.width-measure.width)<1 && Math.abs(surface.height-measure.height)<1;
  });
}
async function open(source, error = false) {
  await source.bringToFront();
  const { targetInfos } = await session.send('Target.getTargets', {filter:[{type:'tab'}]});
  const targetInfo = targetInfos.find(target => target.url === source.url());
  assert.ok(targetInfo,'Chrome tab target');
  const created = context.waitForEvent('page');
  created.catch(() => {});
  // This invokes the actual toolbar action and grants activeTab. Manifest and source are unmodified.
  try { await session.send('Extensions.triggerAction', { id, targetId:targetInfo.targetId }); }
  catch (error) { console.error('Toolbar invocation failed:',error); throw error; }
  const reader = await created;
  await reader.bringToFront();
  await reader.locator(`html[data-state="${error ? 'error' : 'ready'}"]`).waitFor({timeout:30000});
  if (!error) { await ready(reader); await reader.locator('#surface').focus(); }
  return reader;
}
async function checkContinuity(reader) {
  const s = await state(reader);
  assert.equal(s.pageTexts.join(''), s.text);
  assert.equal(s.intervals[0].start,0);
  assert.equal(s.intervals.at(-1).end,s.text.length);
  for (let i=1;i<s.total;i++) assert.equal(s.intervals[i].start,s.intervals[i-1].end);
  return s;
}
try {
  assert.equal((await session.send('Extensions.getExtensions')).extensions.find(e=>e.id===id)?.enabled,true);
  const source = context.pages()[0];
  await source.goto(`${base}/fixtures/short.html`);
  const originalDOM = await source.locator('html').innerHTML();
  let reader = await open(source);
  assert.match(await reader.locator('.page').evaluate(el=>getComputedStyle(el).fontFamily),/DejaVu Sans Mono/);
  assert.equal((await checkContinuity(reader)).total,1);
  assert.equal(await source.locator('html').innerHTML(),originalDOM,'extraction leaves source document intact');
  assert.equal(await reader.locator('#original').getAttribute('href'),source.url());
  const linkPage = context.waitForEvent('page');
  await reader.getByRole('link',{name:'reference link'}).click();
  const linked = await linkPage; await linked.close();
  assert.equal(await reader.locator('#surface script, #surface img, #surface table').count(),0);
  results.push({case:'short article, source preserved, external link',pages:1,result:'PASS'});
  await reader.close();
  await source.goto(`${base}/fixtures/long.html`);
  reader = await open(source);
  let s = await checkContinuity(reader);
  assert.ok(s.text.includes('END OF ARTICLE.'));
  assert.ok(s.text.includes('END OF CODE'));
  assert.ok(s.text.includes('A large image used to check the image policy'));
  await reader.screenshot({path:'/tmp/steady-reader-extension.png'});
  for (let i=0;i<30;i++) await reader.locator('#surface').press('ArrowRight');
  await reader.waitForFunction(() => typeof steadyReader.state.metrics.turns.at(-1)?.nextFrameMs === 'number');
  s = await state(reader);
  assert.equal(s.current,30,'keyboard navigation advances prepared pages');
  assert.equal(s.metrics.turns.length,30);
  const measurements = s.metrics.turns.map(t=>t.domAndLayoutMs).sort((a,b)=>a-b);
  results.push({case:'prepared navigation',samples:measurements.length,p95DOMAndLayoutMs:measurements[Math.floor(measurements.length*.95)],maxDOMAndLayoutMs:measurements.at(-1),maxNextFrameProxyMs:Math.max(...s.metrics.turns.map(t=>t.nextFrameMs || 0)),preparationMs:s.metrics.preparationMs,pages:s.total,result:'PASS'});
  // Read the installed local history without changing article/anchor/settings.
  const snapshot = async () => {
    const q=await state(reader);
    return {current:q.current,anchor:q.anchor,text:q.text,settings:q.settings,visible:await reader.locator('#visible').innerText()};
  };
  const beforeHistory=await snapshot();
  await reader.locator('#settings-open').click();
  const historyLink=reader.locator('#history');
  await historyLink.focus();
  await context.setOffline(true);
  try {
    const [notes]=await Promise.all([context.waitForEvent('page'),historyLink.press('Enter')]);
    await notes.waitForLoadState('domcontentloaded');
    try {
      assert.equal(notes.url(),extensionURL+'changelog.html');
      assert.equal(await notes.locator('h1').innerText(),"What's new");
      const ledger=JSON.parse(await readFile(path.resolve(process.env.EXTENSION_PATH||'.','changelog.json'),'utf8'));
      assert.equal(ledger.releases[0].version,await notes.evaluate(()=>chrome.runtime.getManifest().version));
      assert.equal(await notes.locator('section').count(),ledger.releases.length);
      for (const row of ledger.releases) {
        const section=notes.locator('section[data-version="'+row.version+'"]');
        assert.equal(await section.locator('time').innerText(),row.date);
        assert.deepEqual(await section.locator('li').allTextContents(),row.changes);
      }
      assert.equal(await notes.locator('script').count(),0);
      await notes.setViewportSize({width:320,height:568});
      await notes.locator('html').evaluate(e=>e.style.fontSize='200%');
      assert.ok(await notes.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    } finally { await notes.close(); }
  } finally { await context.setOffline(false); }
  await reader.getByRole('button',{name:'Close settings'}).click();
  assert.deepEqual(await snapshot(),beforeHistory);
  results.push({case:'offline version history, keyboard link, enlarged narrow page, article and anchor preserved',result:'PASS'});
  const savedAnchor = s.anchor;
  await reader.mouse.move(600,400); await reader.mouse.wheel(0,1000);
  assert.equal((await state(reader)).current,30,'wheel does not turn a page');
  assert.equal(await reader.evaluate(()=>scrollY),0);
  await reader.waitForFunction(async offset => Object.entries(await chrome.storage.local.get(null)).some(([key,value])=>key.startsWith('position:') && value.offset===offset),savedAnchor);
  await reader.reload(); await ready(reader);
  assert.equal((await state(reader)).anchor,savedAnchor);
  await reader.setViewportSize({width:960,height:700}); await ready(reader);
  s = await checkContinuity(reader);
  assert.ok(s.intervals[s.current].start<=savedAnchor && s.intervals[s.current].end>savedAnchor);
  await reader.locator('#settings-open').click();
  await reader.locator('#fontSize').focus(); await reader.keyboard.press('End'); await ready(reader);
  s = await checkContinuity(reader);
  assert.equal(s.settings.fontSize,30);
  assert.ok(s.intervals[s.current].start<=savedAnchor && s.intervals[s.current].end>savedAnchor);
  await reader.getByRole('button',{name:'Close settings'}).click();
  await reader.reload(); await ready(reader); assert.equal((await state(reader)).settings.fontSize,30);
  await reader.locator('#settings-open').click(); await reader.locator('#reset').click(); await ready(reader);
  await reader.getByRole('button',{name:'Close settings'}).click();
  // Inspect representative content pages and check all rendered text rectangles after extension extraction.
  const all = await state(reader);
  const targets = ['END OF LONG PARAGRAPH','END OF CODE','Instrument readings','Open original image'];
  for (const target of targets) {
    const offset = all.text.indexOf(target); assert.ok(offset>=0,target);
    const index = all.intervals.findIndex(p=>p.start<=offset && p.end>offset); assert.ok(index>=0,target);
    await reader.locator('#surface').press('Home');
    for (let i=0;i<index;i++) await reader.locator('#surface').press('PageDown');
    assert.equal((await state(reader)).current,index,'representative page reached');
    const geometry = await reader.evaluate(() => {
      const surface=document.querySelector('#surface').getBoundingClientRect();
      const page=document.querySelector('.page');
      const walker=document.createTreeWalker(page,NodeFilter.SHOW_TEXT); let overflow=false;
      while(walker.nextNode()) { if(!walker.currentNode.textContent.trim()) continue; const range=document.createRange(); range.selectNodeContents(walker.currentNode); for(const r of range.getClientRects()) if(r.bottom>surface.bottom+.5 || r.right>surface.right+.5 || r.left<surface.left-.5) overflow=true; }
      return {overflow,scroll:scrollY};
    });
    assert.deepEqual(geometry,{overflow:false,scroll:0},target);
    if (target==='END OF CODE') await reader.screenshot({path:'/tmp/steady-reader-code.png'});
    if (target==='Instrument readings') await reader.screenshot({path:'/tmp/steady-reader-table.png'});
  }
  const linkedOffset=all.text.indexOf('working link');
  const linkedIndex=all.intervals.findIndex(p=>p.start<=linkedOffset && p.end>linkedOffset);
  await reader.locator('#surface').press('Home');
  for(let i=0;i<linkedIndex;i++) await reader.locator('#surface').press('PageDown');
  await reader.getByRole('link',{name:'working link'}).press('ArrowRight');
  assert.equal((await state(reader)).current,linkedIndex,'focused links keep their own keyboard behavior');
  for (const key of ['j','k','h','l','g','G']) {
    await reader.getByRole('link',{name:'working link'}).press(key);
    assert.equal((await state(reader)).current,linkedIndex,'Vim keys do not intercept focused article links');
  }
  await reader.locator('#surface').press('End');
  const last=(await state(reader)).current;
  assert.equal(last,(await state(reader)).total-1);
  await reader.locator('#surface').press('ArrowRight'); assert.equal((await state(reader)).current,last);
  await reader.locator('#surface').press('Home'); await reader.locator('#surface').press('ArrowLeft'); assert.equal((await state(reader)).current,0);
  await checkVimBindings(reader,{screenshot:'/tmp/steady-reader-vim-settings.png'});
  results.push({case:'Vim navigation, gg cancellation, held keys, modifiers, settings and focused links',result:'PASS'});
  await checkReaderTools(reader,{screenshot:'/tmp/steady-reader-keyboard-help.png'});
  results.push({case:'article-wide search, cross-page highlights, section links, jump history, bookmarks and keyboard help',result:'PASS'});
  // Sanitizer is checked separately from Readability so extraction cannot mask a sanitization error.
  const hostileBegin = errors.length;
  const sanitization = await reader.evaluate(async () => {
    const {prepareContent}=await import('./src/content.js');
    const root=prepareContent({title:'Unsafe input',url:'https://example.com/',content:'<p onclick="alert(1)">Keep <em>this text</em><script>alert(1)</script><a href="javascript:alert(1)">unsafe link</a><a href="/safe">safe link</a></p><iframe src="https://example.com"></iframe><form><input autofocus></form><svg onload="alert(1)"></svg><div style="position:fixed" id="surface">Plain text</div>'});
    return {bad:root.querySelectorAll('script,iframe,form,input,svg,[onclick],[style],[id]').length,unsafe:root.querySelector('a').hasAttribute('href'),safe:root.querySelectorAll('a')[1].href,text:root.textContent};
  });
  await reader.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expectedSanitizerCSP = errors.splice(hostileBegin);
  for (const warning of expectedSanitizerCSP) assert.match(warning,/Executing inline event handler violates the following Content Security Policy/);
  assert.equal(sanitization.bad,0); assert.equal(sanitization.unsafe,false); assert.equal(sanitization.safe,'https://example.com/safe'); assert.ok(sanitization.text.includes('Keep this text'));
  results.push({case:'long article, code, tables, image policy, settings, resize, saved location, sanitizer',result:'PASS'});
  await reader.locator('#surface').press('Home');
  for(let i=0;i<6;i++) await reader.locator('#surface').press('PageDown');
  const reopenAnchor=(await state(reader)).anchor;
  await reader.waitForFunction(async offset=>Object.entries(await chrome.storage.local.get(null)).some(([key,value])=>key.startsWith('position:') && value.offset===offset),reopenAnchor);
  const oldId = new URL(reader.url()).searchParams.get('id');
  await reader.close();
  // Opening again uses the saved content position rather than a stale page index.
  reader=await open(source); await ready(reader); assert.equal((await state(reader)).anchor,reopenAnchor); await reader.close();
  const worker = context.serviceWorkers().find(worker=>worker.url().startsWith(extensionURL));
  const sessionData = await worker.evaluate(()=>chrome.storage.session.get(null));
  assert.equal(sessionData[`article:${oldId}`],undefined,'closed reader sessions are removed');
  await checkAnchorRecovery({source,open,ready,state,base,context,extensionURL});
  results.push({case:'reordered repeated text startup and named bookmarks; unchanged, ambiguous and missing context; resize',result:'PASS'});
  await source.goto(`${base}/fixtures/failure.html`); reader=await open(source,true);
  assert.match(await reader.locator('#message').innerText(),/No readable article/); await reader.close();
  await source.goto('chrome://settings/'); reader=await open(source,true);
  assert.match(await reader.locator('#message').innerText(),/Chrome cannot extract/);
  await reader.screenshot({path:'/tmp/steady-reader-error.png'}); await reader.close();
  reader=await context.newPage(); await reader.goto(`${extensionURL}reader.html?id=expired`);
  await reader.locator('html[data-state="error"]').waitFor();
  assert.match(await reader.locator('#message').innerText(),/session has expired/);
  results.push({case:'empty extraction, restricted Chrome page, expired session',result:'PASS'});
  // Optional local storage failures (settings, position, bookmarks) must not block the article.
  await context.addInitScript(() => {
    if (location.protocol !== 'chrome-extension:' || localStorage.getItem('steady-test-storage-failure') !== '1') return;
    const local = chrome.storage.local, get = local.get.bind(local);
    local.get = keys => keys === null || /^(steady-settings|position:|bookmarks:)/.test(String(keys)) ? Promise.reject(new Error('Simulated storage failure')) : get(keys);
  });
  await reader.evaluate(() => localStorage.setItem('steady-test-storage-failure','1')); await reader.close();
  await source.goto(`${base}/fixtures/long.html`); reader=await open(source);
  assert.equal(await reader.evaluate(() => chrome.storage.local.get('bookmarks:x').then(() => 'resolved', () => 'rejected')),'rejected','storage failure is simulated');
  assert.ok((await checkContinuity(reader)).total > 1,'article opens without local storage');
  await reader.locator('#surface').press('m');
  await reader.waitForFunction(() => /Could not load bookmarks/.test(document.querySelector('#tool-status').textContent));
  await reader.evaluate(() => localStorage.removeItem('steady-test-storage-failure'));
  results.push({case:'article opens when local settings, position, and bookmark reads fail',result:'PASS'});
  if (process.env.LIVE === '1') {
    for (const url of ['https://developer.chrome.com/docs/extensions/develop/concepts/activeTab','https://www.paulgraham.com/worked.html']) {
      await source.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
      const samples=await source.evaluate(()=> {
        const root=document.querySelector('.devsite-article-body') || document.querySelector('article') || document.querySelector('main') || document.body;
        let paragraphs=[...root.querySelectorAll('p')].filter(p=>!p.closest('nav,aside,footer,header')).map(p=>p.textContent.replace(/\s+/g,' ').trim()).filter(t=>t.length>150);
        if (paragraphs.length<3) {
          paragraphs=[]; const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
          while(walker.nextNode()) { const node=walker.currentNode; const text=node.textContent.replace(/\s+/g,' ').trim(); if(text.length>200 && !node.parentElement.closest('script,style,nav,aside,footer,header')) paragraphs.push(text); }
        }
        return paragraphs.length ? [paragraphs[0],paragraphs[Math.floor(paragraphs.length/2)],paragraphs.at(-1)] : [];
      });
      reader=await open(source); const s=await checkContinuity(reader);
      assert.ok(s.text.length>2000,url);
      const normalized=s.text.replace(/\s+/g,' ');
      assert.equal(samples.length,3,'source samples');
      for (const sample of samples) assert.ok(normalized.includes(sample),`retained source passage: ${sample.slice(0,70)}`);
      await reader.screenshot({path:url.includes('developer.chrome')?'/tmp/steady-reader-live-docs.png':'/tmp/steady-reader-live-essay.png'});
      results.push({case:'live extraction',url,characters:s.text.length,pages:s.total,sourcePassages:samples.length,result:'PASS'});
      await reader.close();
    }
  }
  assert.deepEqual(requests,[],'reader must not issue remote requests');
  assert.deepEqual(errors,[],'reader console must remain clear');
  console.log(JSON.stringify({chrome:await context.browser().version(),results,remoteReaderRequests:requests.length,consoleErrors:errors.length,hostileFixtureCSPBlocks:expectedSanitizerCSP.length},null,2));
} finally {
  await context.close(); await new Promise(resolve=>server.close(resolve)); await rm(profile,{recursive:true,force:true});
}
