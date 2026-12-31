import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionSnapshot, restoreAnchor } from '../src/storage.js';

const common = 'same text '.repeat(12);
const a = 'A'.repeat(40) + common;
const b = 'B'.repeat(40) + common;

test('Unique full context takes priority over repeated following text at the old offset', () => {
  const saved = positionSnapshot(40, b + a);
  const original = structuredClone(saved);
  assert.equal(restoreAnchor(saved, a + b), a.length + 40);
  assert.equal(restoreAnchor(saved, b + a), 40);
  assert.deepEqual(saved, original);
});

test('An unchanged position in repeated full context keeps its exact offset', () => {
  const text = a + a;
  const offset = a.length + 40;
  assert.equal(restoreAnchor(positionSnapshot(offset, text), text), offset);
});

test('Ambiguous or missing full context keeps the existing offset if following text matches', () => {
  const saved = positionSnapshot(40, b + a);
  assert.equal(restoreAnchor(saved, a + b + b), 40);
  assert.equal(restoreAnchor(saved, a + a), 40);
});

test('Moved unique context and approximate ratio fallback remain unchanged', () => {
  const saved = positionSnapshot(40, b + a);
  assert.equal(restoreAnchor(saved, 'prefix' + b + a), 46);
  const replacement = 'z'.repeat(500);
  assert.equal(restoreAnchor(saved, replacement), Math.floor(saved.ratio * replacement.length));
});
