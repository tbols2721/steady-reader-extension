import test from 'node:test';
import assert from 'node:assert/strict';
import { staleKeys } from '../src/storage.js';

const position = updated => ({offset:0,before:'',after:'x',ratio:0,updated});
const bookmark = updated => ({id:`b${updated}`,label:'Mark',position:position(updated)});

test('unbookmarked articles keep the newest position records', () => {
  const entries = Array.from({length:105}, (_, i) => [`position:p${i}`, position(i)]);
  entries.push(['steady-settings', {fontSize:19}]);
  const stale = staleKeys(entries);
  assert.deepEqual(stale.sort(), ['position:p0','position:p1','position:p2','position:p3','position:p4']);
});

test('bookmarked articles keep both records up to their own limit', () => {
  const entries = [];
  for (let i = 0; i < 203; i++) entries.push([`position:b${i}`, position(i)], [`bookmarks:b${i}`, [bookmark(i)]]);
  for (let i = 0; i < 100; i++) entries.push([`position:p${i}`, position(1000 + i)]);
  const stale = staleKeys(entries);
  assert.deepEqual(stale.sort(), ['bookmarks:b0','bookmarks:b1','bookmarks:b2','position:b0','position:b1','position:b2']);
});

test('a recent bookmark keeps an article whose position is old, and a missing position is handled', () => {
  const entries = [['position:old', position(1)], ['bookmarks:old', [bookmark(1), bookmark(5000)]], ['bookmarks:orphan', [bookmark(4000)]]];
  for (let i = 0; i < 2; i++) entries.push([`position:x${i}`, position(10 + i)], [`bookmarks:x${i}`, [bookmark(10 + i)]]);
  const stale = staleKeys(entries, {bookmarkedLimit:2});
  assert.deepEqual(stale.sort(), ['bookmarks:x0','bookmarks:x1','position:x0','position:x1']);
});

test('empty bookmark lists are removed and the open article is never removed', () => {
  const entries = [['bookmarks:empty', []], ['position:open', position(0)], ['bookmarks:open', []], ['position:newer', position(10)]];
  const stale = staleKeys(entries, {keep:'position:open', positionLimit:0});
  assert.deepEqual(stale.sort(), ['bookmarks:empty','position:newer']);
});
