// Checks that the offline file list in sw.js and the numbered screen parts stay in step
// with the files and docs/PARTS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PARTS } from '../js/marks.js';

const root = new URL('../', import.meta.url);

test('every file in the offline list exists', () => {
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const list = JSON.parse(sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
  for (const f of list) if (f !== './') assert.ok(existsSync(new URL(f, root)), `missing ${f}`);
});

test('every js module is in the offline list', () => {
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const html = readFileSync(new URL('index.html', root), 'utf8');
  const main = readFileSync(new URL('js/main.js', root), 'utf8');
  for (const m of main.matchAll(/from '\.\/([\w-]+\.js)'/g)) assert.ok(sw.includes(`js/${m[1]}`), `js/${m[1]} not in sw.js`);
  assert.ok(html.includes('js/main.js'));
});

test('screen part numbers are unique and match docs/PARTS.md', () => {
  const nums = PARTS.map(p => p.n);
  assert.equal(new Set(nums).size, nums.length);
  const doc = readFileSync(new URL('docs/PARTS.md', root), 'utf8');
  const docNums = [...doc.matchAll(/^- חלק (\d+):/gm)].map(m => +m[1]);
  assert.deepEqual(docNums, nums);
});
