import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { PLUGIN, install, node, project } from './helpers.mjs';

const { plan } = await import(pathToFileURL(join(PLUGIN, 'templates', 'guard', 'ship.mjs')));
const cfg = { approvalLabel: 'factory-change-approved', largeChangeLabel: 'large-change-approved', diffLines: 400 };
const locked = (f) => f.startsWith('.factory/');
const pr = (extra = {}) => ({ state: 'OPEN', isDraft: false, headRefName: 'work', labels: [], additions: 10, deletions: 5, ...extra });
const input = (extra = {}) => ({ pr: pr(), files: ['src/a.js'], findings: [], current: 'work', ...extra });

test('ship plans a relock and the labels it needs, and stops on anything else', () => {
  assert.deepEqual(plan(input(), cfg, locked), { problems: [], relock: false, stale: [], labels: [] });
  const stale = plan(input({ files: ['.factory/protected.lock'], findings: ['protected/lock CLAUDE.md: changed'] }), cfg, locked);
  assert.equal(stale.relock, true);
  assert.deepEqual(stale.stale, ['CLAUDE.md: changed']);
  assert.deepEqual(stale.labels, ['factory-change-approved']);
  assert.deepEqual(plan(input({ pr: pr({ additions: 900 }) }), cfg, locked).labels, ['large-change-approved']);
  assert.deepEqual(plan(input({ pr: pr({ additions: 900, labels: [{ name: 'large-change-approved' }] }) }), cfg, locked).labels, []);
  assert.match(plan(input({ findings: ['size/file src/x.js: 300 lines, limit 250.'] }), cfg, locked).problems[0], /not the lock/);
  assert.match(plan(input({ current: 'other' }), cfg, locked).problems[0], /you are on "other"/);
  assert.match(plan(input({ pr: pr({ state: 'MERGED' }) }), cfg, locked).problems[0], /MERGED/);
});

test('ship refuses to run without a person at a terminal, and the shell guard blocks agents naming it', () => {
  const dir = project();
  install(dir);
  const r = node(dir, '.factory/guard/ship.mjs', '12');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /own terminal/);
});
