import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
const text=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
test('MIT metadata applies to original project only and upstream notices remain',()=>{
  const pkg=JSON.parse(text('package.json')),lock=JSON.parse(text('package-lock.json')),manifest=JSON.parse(text('manifest.json'))
  assert.equal(pkg.license,'MIT')
  assert.equal(lock.packages[''].license,'MIT')
  assert.equal(pkg.version,manifest.version)
  assert.equal(lock.version,manifest.version)
  assert.equal(lock.packages[''].version,manifest.version)
  assert.match(text('LICENSE'),/^MIT License\n\nCopyright \(c\) 2027 Steady Reader contributors/)
  assert.match(text('LICENSE'),/The above copyright notice and this permission notice/)
  assert.match(text('LICENSE'),/THE SOFTWARE IS PROVIDED "AS IS"/)
  assert.match(text('THIRD_PARTY.md'),/does not relicense these bundled dependencies/)
  assert.match(text('vendor/Readability-LICENSE.md'),/Apache License/)
  assert.match(text('vendor/DOMPurify-LICENSE'),/Apache License|Apache-2\.0|Apache Software License/)
  assert.ok(text('vendor/purify.min.js').split('\n',1)[0].includes('Mozilla Public License 2.0'))
})
test('Actual install ZIP packaging verifies original MIT and unchanged vendor notices',()=>{
  const run=spawnSync(process.execPath,['scripts/package.mjs'],{cwd:new URL('../',import.meta.url),encoding:'utf8',timeout:30000})
  assert.equal(run.status,0,run.stderr)
  assert.match(run.stdout,/Verified original and third-party license notices in install ZIP/)
})
