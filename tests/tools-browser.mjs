import assert from 'node:assert/strict';
import { findMatches } from '../src/reading-tools.js';

export async function checkReaderTools(page,{screenshot}={}) {
  const surface=page.locator('#surface');
  const state=()=>page.evaluate(()=>steadyReader.state);
  const ready=()=>page.waitForFunction(()=>globalThis.steadyReader?.state.ready);
  const bounds=await surface.boundingBox();
  await surface.press('Home');
  let s=await state();const original=s.text;
  let crossing;
  for (const interval of s.intervals.slice(0,-1)) {
    for (const width of [16,40,100]) {
      const start=Math.max(0,interval.end-width),query=s.text.slice(start,interval.end+width);
      if (!/[\r\n]/.test(query) && findMatches(s.text,query).length===1) {crossing={start,end:start+query.length,query};break;}
    }
    if(crossing)break;
  }
  assert.ok(crossing,'unique search query crossing a prepared page boundary');
  await surface.press('/');
  await page.locator('#search-query').fill(crossing.query);
  await page.locator('#search-query').press('Enter');
  s=await state();assert.equal(s.anchor,crossing.start);
  assert.deepEqual(s.tools.matches,[{start:crossing.start,end:crossing.end}]);
  if(screenshot)await page.screenshot({path:'/tmp/steady-reader-search-match.png'});
  const highlightText=()=>page.evaluate(()=>[...CSS.highlights.get('reader-active')].map(range=>range.toString()).join(''));
  assert.equal(await highlightText(),original.slice(crossing.start,Math.min(crossing.end,s.intervals[s.current].end)));
  await surface.press('j');s=await state();
  assert.equal(await highlightText(),original.slice(s.intervals[s.current].start,crossing.end));
  assert.equal(s.pageTexts.join(''),original,'highlighting must not change article text');

  await surface.press('Home');await surface.press('j');await surface.press('j');
  const returnAnchor=(await state()).anchor;
  await surface.press('/');
  await page.locator('#search-query').fill('Section 2');
  await page.locator('#search-query').fill('END OF ARTICLE.');
  await page.locator('#search-query').press('Enter');
  s=await state();assert.equal(s.anchor,original.indexOf('END OF ARTICLE.'));
  assert.equal(s.tools.matches.length,1,'immediate Enter uses the latest query');
  await surface.press('u');assert.equal((await state()).anchor,returnAnchor);
  await surface.press('U');assert.equal((await state()).anchor,original.indexOf('END OF ARTICLE.'));

  await surface.press('Home');await surface.press('/');
  await page.locator('#search-query').fill('stable');await page.locator('#search-query').press('Enter');
  const first=(await state()).tools.active;
  await surface.press('n');assert.equal((await state()).tools.active,first+1);
  await surface.press('Shift+N');assert.equal((await state()).tools.active,first);
  // Leaving the active match's page makes n start at the new reading position.
  await surface.press('Shift+G');await surface.press('n');
  assert.ok((await state()).tools.active>=0);
  await surface.press('Escape');assert.equal((await state()).tools.matches.length,0);
  await surface.press('/');await page.locator('#search-query').fill('THIS TEXT DOES NOT OCCUR');
  assert.equal(await page.locator('#search-next').isDisabled(),true);
  assert.match(await page.locator('#search-count').innerText(),/No matches/);
  const unchanged=(await state()).current;await page.locator('#search-query').press('Enter');
  assert.equal((await state()).current,unchanged);await page.keyboard.press('Escape');

  await surface.press('Escape');await surface.press('Home');
  const heading=(await state()).tools.headings.find(h=>h.title.startsWith('Section 12:'));
  await surface.press('t');
  if(screenshot)await page.screenshot({path:'/tmp/steady-reader-contents.png'});
  await page.locator('#outline-list button').filter({hasText:'Section 12:'}).click();
  assert.equal((await state()).anchor,heading.offset);
  await surface.press('u');assert.equal((await state()).anchor,0);
  // Both prototype and extracted articles preserve internal anchor names without live IDs.
  const internal=page.getByRole('link',{name:'Jump to section twelve'});
  assert.equal(await internal.count(),1);
  await internal.click();assert.equal((await state()).anchor,heading.offset);

  await surface.press('m');await page.locator('#bookmark-label').fill('Review section twelve');
  await page.locator('#bookmark-save').click();
  await page.waitForFunction(()=>steadyReader.state.tools.bookmarks.length===1);
  const bookmarked=(await state()).tools.bookmarks[0];assert.equal(bookmarked.position.offset,heading.offset);
  if(screenshot)await page.screenshot({path:'/tmp/steady-reader-bookmarks.png'});
  await page.getByRole('button',{name:'Close bookmarks'}).click();
  await surface.press('/');await page.locator('#search-query').fill('Section 12:');await page.locator('#search-query').press('Enter');
  await page.locator('#settings-open').click();
  const font=(await state()).settings.fontSize;
  const adjustment=font<30?'ArrowRight':'ArrowLeft';
  await page.locator('#fontSize').focus();await page.keyboard.press(adjustment);await ready();
  assert.equal((await state()).anchor,heading.offset,'repagination preserves the search or section text anchor');
  assert.equal(await highlightText(),'Section 12:','active search highlighting survives repagination');
  await page.keyboard.press(adjustment==='ArrowRight'?'ArrowLeft':'ArrowRight');await ready();
  await page.getByRole('button',{name:'Close settings'}).click();
  await surface.press('Shift+G');await surface.press('m');
  await page.getByRole('button',{name:'Go to Review section twelve'}).click();
  assert.equal((await state()).anchor,heading.offset);
  await page.reload();await ready();
  await surface.press('m');assert.equal(await page.getByRole('button',{name:'Go to Review section twelve'}).count(),1);
  await page.getByRole('button',{name:'Go to Review section twelve'}).click();
  assert.equal((await state()).anchor,heading.offset,'bookmark survives reload');
  await surface.press('m');await page.getByRole('button',{name:'Remove Review section twelve'}).click();
  await page.waitForFunction(()=>steadyReader.state.tools.bookmarks.length===0);
  await page.getByRole('button',{name:'Close bookmarks'}).click();

  await surface.press('Shift+?');
  assert.equal(await page.locator('#help').isVisible(),true);
  assert.match(await page.locator('#help').innerText(),/Search the complete article/);
  if(screenshot)await page.screenshot({path:screenshot});
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'surface');
  await page.locator('#tools-open').click();await page.locator('#tools-search').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'search-query');
  await page.keyboard.press('Escape');await surface.press('Home');await surface.press('Escape');
  assert.deepEqual(await surface.boundingBox(),bounds,'tool dialogs and jumps preserve reading-area geometry');
  assert.equal((await state()).pageTexts.join(''),original);
  assert.equal(await page.evaluate(()=>scrollY),0);
}
