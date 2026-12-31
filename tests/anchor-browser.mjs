import assert from 'node:assert/strict';

// Use the real extension toolbar and bookmark UI, with a synthetic article
// served at one URL whose two equal-length passages change order.
export async function checkAnchorRecovery({source,open,ready,state,base,context,extensionURL}) {
  const url = `${base}/fixtures/reordered-anchor.html`;
  const marker = 'Repeated passage marker.';
  const shared = marker + ' ' + 'The reader must keep the correct place while this document changes. Both passages share these sentences. '.repeat(16);
  const a = 'A'.repeat(40) + ' ' + shared;
  const b = 'B'.repeat(40) + ' ' + shared;
  let body = [b,a];
  const route = request => request.fulfill({contentType:'text/html',body:`<!doctype html><html lang="en"><head><title>Anchor recovery fixture</title></head><body><article><h1>Anchor recovery fixture</h1>${body.map(part=>`<p>${part}</p>`).join('')}</article></body></html>`});
  await source.route(url,route);
  let reader;
  try {
    await source.goto(url);
    reader = await open(source);
    let s = await state(reader);
    const first = s.text.indexOf(marker);
    assert.ok(first >= 40 && s.text.slice(first - 40,first).startsWith('B'),'first passage has its own preceding context');
    assert.ok(s.text.lastIndexOf(marker) > first,'two occurrences retained by extraction');
    const surface = () => reader.locator('#surface');
    await surface().press('/');
    await reader.locator('#search-query').fill(marker);
    await reader.locator('#search-query').press('Enter');
    assert.equal((await state(reader)).anchor,first,'navigate to first repeated passage');
    await surface().press('m');
    await reader.locator('#bookmark-label').fill('Original B passage');
    await reader.locator('#bookmark-save').click();
    await reader.waitForFunction(() => steadyReader.state.tools.bookmarks.length === 1);
    const bookmark = (await state(reader)).tools.bookmarks[0];
    assert.equal(bookmark.position.offset,first);
    await reader.getByRole('button',{name:'Close bookmarks'}).click();
    const key = await reader.evaluate(async url => (await import('./src/storage.js')).positionKey(url),url);
    // The page-turn save is debounced. Poll the actual value in extension
    // storage, rather than treating an async waitForFunction as evidence.
    let saved;
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      saved = await reader.evaluate(async key => (await chrome.storage.local.get(key))[key],key);
      if (saved?.offset === first) break;
      await new Promise(resolve => setTimeout(resolve,50));
    }
    assert.equal(saved?.offset,first,'startup position really persisted before reopening');
    assert.equal(saved.before,bookmark.position.before);
    assert.equal(saved.after,bookmark.position.after);
    await reader.close();
    reader = null;

    // The previous offset still has exactly the same following text. Only
    // the unique complete context identifies the moved B passage.
    body = [a,b];
    await source.reload();
    reader = await open(source);
    s = await state(reader);
    const moved = s.text.lastIndexOf(marker);
    assert.ok(moved > first);
    assert.equal(s.text.slice(first,first + saved.after.length),saved.after,'regression fixture retains old following text');
    assert.notEqual(s.text.slice(first - saved.before.length,first),saved.before);
    assert.equal(s.text.indexOf(saved.before + saved.after),moved - saved.before.length);
    assert.equal(s.anchor,moved,'startup restores the moved full-context anchor');
    await surface().press('Home');
    await surface().press('m');
    await reader.getByRole('button',{name:'Go to Original B passage'}).click();
    s = await state(reader);
    assert.equal(s.anchor,moved,'named bookmark restores the moved full-context anchor');
    assert.deepEqual(s.tools.bookmarks[0],bookmark,'bookmark does not mutate its saved anchor');
    await reader.setViewportSize({width:960,height:700});
    await ready(reader);
    s = await state(reader);
    assert.equal(s.anchor,moved,'resize retains restored anchor');
    assert.ok(s.intervals[s.current].start <= moved && s.intervals[s.current].end > moved);
    assert.equal(s.pageTexts.join(''),s.text);
    await reader.close();
    reader = null;

    // Seed the original saved snapshot in the isolated profile to check the
    // real startup path with unchanged, ambiguous and missing context.
    for (const [name,passages] of [
      ['unchanged',[b,a]], ['ambiguous',[a,b,b]], ['missing',[a,a]],
    ]) {
      const worker = context.serviceWorkers().find(candidate=>candidate.url().startsWith(extensionURL));
      assert.ok(worker,'extension service worker is available');
      await worker.evaluate(({key,saved})=>chrome.storage.local.set({[key]:saved}),{key,saved});
      body = passages;
      await source.reload();
      reader = await open(source);
      s = await state(reader);
      assert.equal(s.text.slice(first,first + saved.after.length),saved.after,`${name}: same following text`);
      const full = saved.before + saved.after;
      const match = s.text.indexOf(full);
      if (name === 'unchanged') assert.equal(match,first - saved.before.length);
      if (name === 'ambiguous') assert.ok(match >= 0 && s.text.indexOf(full,match + 1) >= 0,'ambiguity retained');
      if (name === 'missing') assert.equal(match,-1);
      assert.equal(s.anchor,first,`${name}: startup keeps stored offset`);
      await surface().press('End');
      await surface().press('m');
      await reader.getByRole('button',{name:'Go to Original B passage'}).click();
      s = await state(reader);
      assert.equal(s.anchor,first,`${name}: bookmark keeps stored offset`);
      assert.deepEqual(s.tools.bookmarks[0],bookmark);
      await reader.close();
      reader = null;
    }
  } finally {
    if (reader) await reader.close();
    await source.unroute(url,route);
  }
}
