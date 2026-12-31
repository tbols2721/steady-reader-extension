import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, cp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';

const tmp = await mkdtemp('/tmp/steady-reader-reload-');
const upstream = path.join(tmp, 'upstream');
const clone = path.join(tmp, 'clone');
const git = (...args) => execFileSync('git', args, {stdio:'pipe'});
const localGit = (...args) => git('-C', upstream, '-c','user.name=Test Fixture','-c','user.email=test@example.invalid',...args);
let context, server;
try {
  await cp('.',upstream,{recursive:true,filter:src=>!['.git','node_modules','dist','test-results'].includes(path.basename(src))});
  const manifestPath=path.join(upstream,'manifest.json');
  const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
  const originalVersion=manifest.version;
  manifest.version='0.0.1'; // Synthetic previous version, unchanged extension code.
  await writeFile(manifestPath,JSON.stringify(manifest,null,2));
  localGit('init','-b','main');
  localGit('add','.');
  localGit('commit','-m','Initial synthetic checkout');
  git('clone',upstream,clone);
  server=await serve(0);
  context=await chromium.launchPersistentContext(path.join(tmp,'profile'),{
    executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,
    ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging'],
  });
  const session=await context.browser().newBrowserCDPSession();
  const {id}=await session.send('Extensions.loadUnpacked',{path:clone});
  const extensionURL=`chrome-extension://${id}/`;
  const source=context.pages()[0];
  await source.goto(`http://127.0.0.1:${server.address().port}/fixtures/short.html`);
  async function invoke(){
    const worker=context.serviceWorkers().find(w=>w.url().startsWith(extensionURL))||
      await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith(extensionURL),timeout:30000});
    let registered=false;
    for(let i=0;i<120 && !registered;i++){
      registered=await worker.evaluate(()=>chrome.action.onClicked.hasListeners()).catch(()=>false);
      if(!registered) await new Promise(r=>setTimeout(r,50));
    }
    assert.ok(registered);
    await source.bringToFront();
    const {targetInfos}=await session.send('Target.getTargets',{filter:[{type:'tab'}]});
    const target=targetInfos.find(t=>t.url===source.url());
    assert.ok(target);
    const opened=context.waitForEvent('page');
    await session.send('Extensions.triggerAction',{id,targetId:target.targetId});
    const reader=await opened;
    await reader.locator('html[data-state="ready"]').waitFor({timeout:30000});
    return reader;
  }
  let reader=await invoke();
  assert.equal(await reader.evaluate(()=>chrome.runtime.getManifest().version),'0.0.1');
  // Save a synthetic setting and local marker; both should survive extension reload.
  await reader.evaluate(()=>chrome.storage.local.set({'reload-test-marker':'persisted'}));
  await reader.locator('#settings-open').click();
  await reader.locator('#fontSize').focus();
  await reader.keyboard.press('End');
  await reader.waitForFunction(async()=> (await chrome.storage.local.get('steady-settings'))['steady-settings']?.fontSize===30);
  await reader.close();
  manifest.version=originalVersion;
  await writeFile(manifestPath,JSON.stringify(manifest,null,2));
  localGit('add','manifest.json');
  localGit('commit','-m','Synthetic updated version');
  git('-C',clone,'pull','--ff-only');
  const extensionsPage=await context.newPage();
  await extensionsPage.goto('chrome://extensions/');
  const mode=extensionsPage.locator('#devMode');
  await mode.waitFor();
  if(await mode.getAttribute('aria-pressed')!=='true' && await mode.getAttribute('aria-checked')!=='true' && !(await mode.evaluate(e=>e.checked))) await mode.click();
  const item=extensionsPage.locator('extensions-item').filter({hasText:'Steady Reader'});
  await item.waitFor();
  // Chrome's real extensions card Reload control (same folder, ID, profile).
  await item.locator('#dev-reload-button').click();
  let updated=false;
  for(let i=0;i<120;i++){
    updated=(await item.evaluate(card=>card.data?.version))===originalVersion;
    if(updated) break;
    await new Promise(r=>setTimeout(r,50));
  }
  assert.ok(updated,'extension card shows new version');
  assert.ok((await session.send('Extensions.getExtensions')).extensions.some(e=>e.id===id&&e.enabled));
  await extensionsPage.close();
  reader=await invoke();
  assert.equal(await reader.evaluate(()=>chrome.runtime.getManifest().version),originalVersion);
  assert.equal(await reader.evaluate(async()=> (await chrome.storage.local.get('reload-test-marker'))['reload-test-marker']),'persisted');
  assert.equal(await reader.evaluate(()=>steadyReader.state.settings.fontSize),30);
  assert.ok((await reader.evaluate(()=>steadyReader.state.text)).length>0);
  console.log('PASS: fresh clone, git pull, Chrome UI Reload, same extension ID and local settings, new manifest version and article extraction.');
} finally {
  if(context) await context.close();
  if(server) await new Promise(r=>server.close(r));
  await rm(tmp,{recursive:true,force:true});
}
