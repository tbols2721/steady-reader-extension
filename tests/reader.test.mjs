import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';
import { checkVimBindings } from './vim-browser.mjs';
import { checkReaderTools } from './tools-browser.mjs';

test('local prototype: continuity, complete lines, stationary navigation, settings and errors', { timeout:180000 }, async () => {
  // Browser plugin not available. Use Playwright with the installed Linux Chrome.
  const server = await serve(0);
  const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome', headless:true });
  const page = await browser.newPage({ viewport:{ width:1280, height:900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const url = `http://127.0.0.1:${server.address().port}/reader.html`;
  const state = () => page.evaluate(() => steadyReader.state);
  const ready = () => page.waitForFunction(() => {
    const surface = document.querySelector('#surface').getBoundingClientRect();
    const measured = document.querySelector('#measure').getBoundingClientRect();
    return steadyReader.state.ready && Math.abs(surface.width - measured.width) < 1 && Math.abs(surface.height - measured.height) < 1;
  }, null, { timeout:30000 });
  async function continuity() {
    const s = await state();
    assert.equal(s.pageTexts.join(''), s.text, 'pagination must preserve every source character exactly once');
    assert.equal(s.intervals[0].start, 0);
    assert.equal(s.intervals.at(-1).end, s.text.length);
    for (let i=1; i<s.total; i++) assert.equal(s.intervals[i].start, s.intervals[i-1].end);
    return s;
  }
  async function checkGeometry() {
    const geometry = await page.evaluate(() => {
      const surface = document.querySelector('#surface').getBoundingClientRect();
      const content = document.querySelector('.page');
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
      const bad = [];
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(walker.currentNode);
        for (const rect of range.getClientRects()) if (rect.bottom > surface.bottom + .5 || rect.right > surface.right + .5 || rect.left < surface.left - .5) bad.push({ text:walker.currentNode.textContent.slice(0,60), bottom:rect.bottom, right:rect.right });
      }
      return { bad, scroll:scrollY, pageHeight:content.getBoundingClientRect().height, height:surface.height };
    });
    assert.deepEqual(geometry.bad, [], 'no rendered text line may extend past the page');
    assert.equal(geometry.scroll, 0);
    assert.ok(geometry.pageHeight <= geometry.height);
  }
  try {
    await page.goto(`${url}?demo=short`); await ready();
    assert.equal((await continuity()).total, 1);
    assert.equal(await page.locator('#previous').isDisabled(), true);
    assert.equal(await page.locator('#next').isDisabled(), true);
    await checkGeometry();
    // Anchors that collide with document/form properties, and anchors inside flattened tables, survive as inert data.
    const anchors = await page.evaluate(async () => {
      const { prepareContent } = await import('./src/content.js');
      const root = prepareContent({ title:'Anchors', url:'https://example.com/', content:'<h2 id="title">T</h2><h3 id="location">L</h3><p><a name="submit">S</a> <a href="#fn3">3</a></p><table id="notes"><caption id="cap">Notes</caption><tr id="row"><td id="fn3">Footnote</td></tr></table>' });
      return { ids:[...root.querySelectorAll('[data-source-id]')].map(el => el.dataset.sourceId), names:[...root.querySelectorAll('[data-source-name]')].map(el => el.dataset.sourceName), live:root.querySelectorAll('[id],[name]').length };
    });
    assert.deepEqual(anchors.ids.sort(), ['cap','fn3','location','notes','row','title']);
    assert.deepEqual(anchors.names, ['submit']);
    assert.equal(anchors.live, 0);
    await page.goto(`${url}?demo=long`); await ready();
    let s = await continuity(); assert.ok(s.total > 20);
    await checkVimBindings(page);
    await checkReaderTools(page);
    const layout = await page.locator('#surface').boundingBox();
    await page.locator('#next').click(); assert.equal((await state()).current,1);
    await page.locator('#previous').click(); assert.equal((await state()).current,0);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'surface');
    for (let i=0; i<s.total; i++) {
      await checkGeometry();
      await page.keyboard.press('PageDown');
    }
    assert.equal((await state()).current, s.total - 1);
    assert.deepEqual(await page.locator('#surface').boundingBox(), layout);
    await page.keyboard.press('Home'); assert.equal((await state()).current, 0);
    await page.keyboard.press('Space'); assert.equal((await state()).current, 1);
    await page.keyboard.press('Shift+Space'); assert.equal((await state()).current, 0);
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowRight'); await page.keyboard.down('ArrowRight');
    await page.keyboard.up('ArrowRight'); assert.equal((await state()).current, 1);
    await page.mouse.move(600,400); await page.mouse.wheel(0,1000);
    assert.equal((await state()).current, 1); await checkGeometry();
    await page.keyboard.press('End');
    const anchor = (await state()).anchor;
    await page.setViewportSize({ width:850, height:650 }); await ready();
    s = await continuity();
    assert.ok(s.intervals[s.current].start <= anchor && s.intervals[s.current].end > anchor, 'resize retains content position');
    await checkGeometry();
    await page.locator('#settings-open').click();
    await page.locator('#fontSize').focus(); await page.keyboard.press('ArrowRight'); await ready();
    assert.equal((await state()).settings.fontSize, 20);
    const before = (await state()).current;
    await page.locator('#brightness').focus(); await page.keyboard.press('Home');
    assert.equal((await state()).current, before);
    assert.equal((await state()).settings.brightness,75);
    await page.locator('#lineHeight').focus(); await page.keyboard.press('ArrowRight'); await ready();
    assert.equal((await state()).settings.lineHeight,1.65);
    await page.locator('#width').focus(); await page.keyboard.press('End'); await ready();
    assert.equal((await state()).settings.width,100);
    await page.getByRole('button', {name:'Close settings'}).click();
    s = await continuity(); await checkGeometry();
    assert.ok(s.intervals[s.current].start <= anchor && s.intervals[s.current].end > anchor);
    await page.reload(); await ready(); assert.equal((await state()).settings.fontSize, 20);
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${url}?demo=headings`); await ready();
    s = await continuity();
    const orphaned = await page.evaluate(() => steadyReader.state.pageTexts.filter(t => /Heading \d+$/.test(t.trim())));
    assert.deepEqual(orphaned, []);
    await page.setViewportSize({ width:480, height:720 }); await ready(); await continuity(); await checkGeometry();
    await page.screenshot({ path:'/tmp/steady-reader-narrow.png' });
    await page.goto(`${url}?demo=unicode`); await ready();
    s = await continuity();
    const boundaries = new Set([...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s.text)].map(part=>part.index));
    boundaries.add(s.text.length);
    for (const interval of s.intervals) { assert.ok(boundaries.has(interval.start)); assert.ok(boundaries.has(interval.end)); }
    for (let i=0;i<s.total;i++) { await checkGeometry(); await page.keyboard.press('PageDown'); }
    await page.setViewportSize({ width:1280, height:900 });
    await page.goto(`${url}?demo=long`); await ready();
    await page.screenshot({ path:'/tmp/steady-reader-desktop.png' });
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => typeof steadyReader.state.metrics.turns.at(-1)?.nextFrameMs === 'number');
    console.log('Prepared turn sample:', JSON.stringify((await state()).metrics.turns.at(-1)));
    await page.goto(`${url}?demo=failure`);
    await page.locator('html[data-state="error"]').waitFor();
    assert.match(await page.locator('#message').innerText(), /No readable article/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
});
