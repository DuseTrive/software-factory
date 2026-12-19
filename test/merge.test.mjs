import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { PLUGIN, install, node, project } from './helpers.mjs';

const { problems } = await import(pathToFileURL(join(PLUGIN, 'templates', 'guard', 'merge.mjs')));
const cfg = { approvalLabel: 'factory-change-approved', largeChangeLabel: 'large-change-approved', diffLines: 400 };
const open = (extra = {}) => ({ state: 'OPEN', isDraft: false, labels: [], additions: 10, deletions: 5, ...extra });
const locked = (f) => f.startsWith('.factory/');

test('a pull request merges only when open, labelled for what it touches, and small or approved', () => {
  assert.deepEqual(problems(open(), ['src/a.js'], cfg, locked), []);
  assert.match(problems(open({ state: 'MERGED' }), [], cfg, locked)[0], /MERGED/);
  assert.match(problems(open({ isDraft: true }), [], cfg, locked)[0], /draft/);
  assert.match(problems(open(), ['.factory/protected.lock'], cfg, locked)[0], /factory-change-approved/);
  assert.deepEqual(problems(open({ labels: [{ name: 'factory-change-approved' }] }), ['.factory/protected.lock'], cfg, locked), []);
  assert.match(problems(open({ additions: 900 }), [], cfg, locked)[0], /large-change-approved/);
  assert.deepEqual(problems(open({ additions: 900, labels: [{ name: 'large-change-approved' }] }), [], cfg, locked), []);
});

test('the merge tool refuses to run without a person at a terminal, before it calls GitHub', () => {
  const dir = project();
  install(dir);
  const r = node(dir, '.factory/guard/merge.mjs', '12');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /own terminal/);
});
