// Optional Linux/X11 test: native browser shortcuts cannot be triggered by page.keyboard.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';

const profile=await mkdtemp('/tmp/steady-selection-native-');
const server=await serve(0);
const context=await chromium.launchPersistentContext(profile,{
  executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',headless:false,
  ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging'],viewport:{width:1280,height:900},
});
try {
  const session=await context.browser().newBrowserCDPSession();
  const {id}=await session.send('Extensions.loadUnpacked',{path:path.resolve(process.env.EXTENSION_PATH || '.')});
  const source=context.pages()[0];await source.goto(`http://127.0.0.1:${server.address().port}/fixtures/short.html`);
  const worker=context.serviceWorkers().find(worker=>worker.url().startsWith(`chrome-extension://${id}/`)) || await context.waitForEvent('serviceworker');
  const commands=await worker.evaluate(()=>chrome.commands.getAll());
  assert.ok(commands.find(command=>command.name==='read-selection')?.shortcut,'selection command is registered');
  const {processInfo}=await session.send('SystemInfo.getProcessInfo');
  const browserPID=String(processInfo.find(process=>process.type==='browser').id);
  const windowIds=execFileSync('xwininfo',['-root','-tree'],{encoding:'utf8'}).split('\n').map(line=>line.match(/^\s*(0x[0-9a-f]+)/i)?.[1]).filter(Boolean);
  let window;
  for (const id of windowIds) {
    try {
      const pid=execFileSync('xprop',['-id',id,'_NET_WM_PID'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).match(/= (\d+)/)?.[1];
      if(pid===browserPID && execFileSync('xwininfo',['-id',id],{encoding:'utf8'}).includes('Map State: IsViewable')){window=id;break;}
    } catch { /* An unrelated desktop window may disappear while enumerating. */ }
  }
  assert.ok(window,'mapped X11 window for this isolated Chrome process');
  async function invoke(error=false) {
    await source.bringToFront();
    const created=context.waitForEvent('page',{timeout:10000});created.catch(()=>{});
    execFileSync('python3',['tests/native-keys.py',window,'Alt_L','Shift_L','s']);
    const reader=await created;
    await reader.locator(`html[data-state="${error?'error':'ready'}"]`).waitFor({timeout:30000});
    return reader;
  }
  async function select(selector) {
    return source.locator(selector).first().evaluate(element=>{
      const range=document.createRange();range.selectNodeContents(element);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);return selection.toString();
    });
  }
  let selected=await select('article p');const original=await source.locator('html').innerHTML();
  let reader=await invoke();
  assert.match(await reader.title(),/^Selected text/);
  assert.equal(await reader.locator('.selection-text').textContent(),selected);
  assert.equal(await source.locator('html').innerHTML(),original,'source remains intact');
  await reader.close();
  await source.locator('article p').first().evaluate(element=>{element.textContent='<script>alert("test")</script> & literal text\nSecond line';});
  selected=await select('article p');reader=await invoke();
  assert.equal(await reader.locator('.selection-text').textContent(),selected);
  assert.equal(await reader.locator('#visible script').count(),0);
  await reader.screenshot({path:'/tmp/steady-reader-selected-text.png'});await reader.close();
  await source.evaluate(()=>window.getSelection().removeAllRanges());reader=await invoke(true);
  assert.match(await reader.locator('#message').innerText(),/No text is selected/);
  console.log(JSON.stringify({case:'native Alt+Shift+S, temporary page access, literal selected text, source preservation, empty selection',result:'PASS',chrome:await context.browser().version()}));
} finally {await context.close();await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true});}
