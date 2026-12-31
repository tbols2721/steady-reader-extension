import test from 'node:test';
import assert from 'node:assert/strict';
import { destination, createNavigationSequence } from '../src/navigation.js';
test('navigation keys clamp at the article boundaries', () => {
  for (const key of [' ', 'PageDown', 'ArrowRight', 'j', 'l']) {
    assert.equal(destination(key, false, 0, 3), 1);
    assert.equal(destination(key, false, 2, 3), 2);
  }
  for (const [key, shift] of [[' ', true], ['PageUp', false], ['ArrowLeft', false], ['k',false], ['h',false]]) {
    assert.equal(destination(key, shift, 2, 3), 1);
    assert.equal(destination(key, shift, 0, 3), 0);
  }
  assert.equal(destination('Home', false, 2, 3), 0);
  assert.equal(destination('End', false, 0, 3), 2);
  assert.equal(destination('G', true, 0, 3), 2);
  assert.equal(destination('G', false, 0, 3), 2);
  assert.equal(destination(' ', false, 0, 0), 0);
});

test('gg jumps only after two consecutive presses within one second', () => {
  const sequence = createNavigationSequence();
  assert.equal(sequence.press('g',0),null);
  assert.equal(sequence.press('g',500),'Home');
  assert.equal(sequence.press('g',600),null);
  assert.equal(sequence.press('g',1601),null);
  assert.equal(sequence.press('g',1700),'Home');
});

test('other keys and reset cancel a pending gg sequence', () => {
  const sequence = createNavigationSequence();
  sequence.press('g',0);
  assert.equal(sequence.press('j',50),'j');
  assert.equal(sequence.press('g',100),null);
  assert.equal(sequence.press('x',200),null);
  assert.equal(sequence.press('g',300),null);
  sequence.reset();
  assert.equal(sequence.press('g',400),null);
  assert.equal(sequence.press('G',500),'G');
  assert.equal(sequence.press('g',600),null);
});
