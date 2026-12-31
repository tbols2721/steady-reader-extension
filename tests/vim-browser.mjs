import assert from 'node:assert/strict';

export async function checkVimBindings(page, { screenshot } = {}) {
  const surface = page.locator('#surface');
  const state = () => page.evaluate(() => steadyReader.state);
  const expectPage = async (expected, reason) => assert.equal((await state()).current, expected, reason);
  const bounds = await surface.boundingBox();
  const last = (await state()).total - 1;
  assert.ok(last > 2, 'Vim checks need a multipage article');

  await surface.press('Home');
  for (const [key, expected] of [['j',1],['l',2],['k',1],['h',0],['h',0],['k',0]]) {
    await surface.press(key); await expectPage(expected, `${key} turns one page and respects boundaries`);
  }
  await surface.press('Shift+G'); await expectPage(last, 'G selects the last page');
  await surface.press('j'); await surface.press('l'); await expectPage(last, 'next keys clamp at the last page');

  // A held g must not complete gg; a held j must not skip several pages.
  await page.keyboard.down('g'); await page.keyboard.down('g'); await page.keyboard.down('g');
  await page.keyboard.up('g'); await expectPage(last, 'a held g is a single sequence press');
  await surface.press('g'); await expectPage(0, 'a second separate g selects the first page');
  await page.keyboard.down('j'); await page.keyboard.down('j'); await page.keyboard.down('j');
  await page.keyboard.up('j'); await expectPage(1, 'a held j advances once');

  await surface.press('Shift+G');
  await surface.press('g'); await surface.press('x'); await surface.press('g');
  await expectPage(last, 'an unrelated key cancels gg');
  await page.locator('#original').focus();
  await surface.press('g'); await expectPage(last, 'a focus change cancels gg');
  await surface.press('g'); await expectPage(0, 'gg works after regaining reading focus');

  // Synthetic modifier events avoid opening Chrome Downloads or other browser UI.
  for (const flags of [{ctrlKey:true},{altKey:true},{metaKey:true},{isComposing:true}]) {
    await surface.press('g');
    const prevented = await surface.evaluate((element, flags) => {
      const event = new KeyboardEvent('keydown', {key:'j',bubbles:true,cancelable:true,...flags});
      element.dispatchEvent(event); return event.defaultPrevented;
    }, flags);
    assert.equal(prevented,false,'modified keys and composition keep their default behavior');
    await expectPage(0,'modified keys and composition do not turn pages');
    await surface.press('g'); await expectPage(0,'modified keys and composition cancel gg');
  }

  await page.locator('#settings-open').click();
  const before = (await state()).current;
  for (const key of ['j','k','h','l','g','G']) {
    await page.locator('#brightness').press(key);
    await expectPage(before,'Vim keys do not navigate from a setting');
  }
  assert.match(await page.locator('#settings').innerText(),/Vim keys: j\/l next, k\/h previous, gg first, G last/);
  if (screenshot) await page.screenshot({path:screenshot});
  await page.getByRole('button',{name:'Close settings'}).click();
  await surface.press('Home');
  assert.deepEqual(await surface.boundingBox(),bounds,'Vim navigation keeps the reading area stationary');
  assert.equal(await page.evaluate(()=>scrollY),0,'Vim navigation never scrolls');
}
