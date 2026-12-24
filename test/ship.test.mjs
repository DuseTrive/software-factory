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
  assert.deepEqual(plan(input(), cfg, locked), { problems: [], lockedFiles: [], relock: false, close: false, stale: [], labels: [] });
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

test('ship will not lock code that GitHub has not seen, and lists the locked files it approves', () => {
  const sha = (c) => c.repeat(40);
  const base = { pr: pr({ headRefOid: sha('a') }), files: ['.factory/x', 'src/a.js'], findings: [], current: 'work' };
  assert.match(plan({ ...base, local: sha('b') }, cfg, locked).problems[0], /GitHub has aaaaaaa/);
  assert.match(plan({ ...base, local: sha('a'), dirty: ['src/new.js'] }, cfg, locked).problems[0], /uncommitted changes/);
  const ok = plan({ ...base, local: sha('a'), dirty: ['.factory/protected.lock'] }, cfg, locked);
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.lockedFiles, ['.factory/x']);
});

test('ship refuses to run without a person at a terminal, and the shell guard blocks agents naming it', () => {
  const dir = project();
  install(dir);
  const r = node(dir, '.factory/guard/ship.mjs', '12');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /own terminal/);
});

test('ship closes only the current branch\'s window or an expired one', async () => {
  const { closes } = await import(pathToFileURL(join(PLUGIN, 'templates', 'guard', 'ship.mjs')));
  const now = 1000;
  assert.equal(closes({ branch: 'a', until: 2000 }, 'b', now), false);
  assert.equal(closes({ branch: 'a', until: 500 }, 'b', now), true);
  assert.equal(closes({ branch: 'b', until: 2000 }, 'b', now), true);
  assert.equal(closes({ branch: '', until: 0 }, 'b', now), false);
});
