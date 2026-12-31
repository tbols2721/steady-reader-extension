import test from 'node:test';
import assert from 'node:assert/strict';
import { findMatches, nextMatch, createJumpHistory, selectionArticle } from '../src/reading-tools.js';

test('literal search preserves source offsets, Unicode text, and page-boundary matches',()=>{
  const text='😀 a+b [literal] A+B [LITERAL] xſy';
  assert.deepEqual(findMatches(text,'a+b [literal]'),[{start:3,end:16},{start:17,end:30}]);
  const unicode=findMatches(text,'S');
  assert.equal(text.slice(unicode[0].start,unicode[0].end),'ſ');
  assert.deepEqual(findMatches('first second','st se'),[{start:3,end:8}]);
  assert.deepEqual(findMatches('aaaa','aa'),[{start:0,end:2},{start:2,end:4}]);
  assert.deepEqual(findMatches(text,''),[]);
  assert.deepEqual(findMatches(text,'not present'),[]);
});
test('match navigation starts near the reading position and wraps in either direction',()=>{
  const matches=[{start:10,end:12},{start:50,end:52},{start:90,end:92}];
  assert.equal(nextMatch(matches,-1,1,40),1);
  assert.equal(nextMatch(matches,-1,-1,40),0);
  assert.equal(nextMatch(matches,2,1,0),0);
  assert.equal(nextMatch(matches,0,-1,0),2);
  assert.equal(nextMatch([],0,1,0),-1);
});
test('jump history supports return, forward, branching, and a bounded history',()=>{
  const history=createJumpHistory(2);
  assert.equal(history.back(0),null);
  history.record(0,10);history.record(10,20);history.record(20,30);
  assert.equal(history.back(30),20);assert.equal(history.back(20),10);assert.equal(history.back(10),null);
  assert.equal(history.forward(10),20);
  history.record(20,80);assert.equal(history.canForward,false);
  history.record(80,80);assert.equal(history.back(80),20);
});
test('selected text remains literal markup and empty selections produce a useful error',()=>{
  const article=selectionArticle('<script>alert("x")</script> & text\nNext line','Source','https://example.com/');
  assert.equal(article.mode,'selection');
  assert.ok(article.content.includes('&lt;script&gt;'));
  assert.ok(!article.content.includes('<script>'));
  assert.ok(article.content.includes('\nNext line'));
  assert.throws(()=>selectionArticle('  ','Source','https://example.com/'),/No text is selected/);
});
