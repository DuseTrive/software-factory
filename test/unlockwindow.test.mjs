import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { PLUGIN, git, locked, node } from './helpers.mjs';
const { readWindow } = await import(pathToFileURL(join(PLUGIN, 'templates', 'guard', 'window.mjs')));

const hook = (dir, name, tool_input, extra = {}) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', `${name}.mjs`)], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_input, ...extra }), encoding: 'utf8' }).status;
const write = (dir, rel) => hook(dir, 'guard-files', { file_path: join(dir, rel) });
const FLOWS = 'docs/factory/03-flows.md';
const MACHINE = '.factory/guard/x.mjs';
const stale = (dir, until, branch = 'setup/factory') => writeFileSync(join(dir, '.factory', 'unlock.json'), JSON.stringify({ branch, until: new Date(until).toISOString(), all: false }));

test('an open window frees the core but never the window file, the lock or (without --all) the machinery', () => {
  const dir = locked();
  assert.equal(write(dir, FLOWS), 2);
  const r = node(dir, '.factory/guard/unlock.mjs');
  assert.match(r.stdout, /^Unlocked on setup\/factory for 30 min\. Edit the core, commit, then run ship\.mjs \(it relocks\)\.$/m);
  assert.equal(write(dir, FLOWS), 0);
  assert.equal(write(dir, MACHINE), 2);
  assert.equal(write(dir, '.claude/settings.json'), 2);
  assert.equal(write(dir, '.factory/unlock.json'), 2);
  assert.equal(write(dir, '.factory/protected.lock'), 2);
  assert.equal(hook(dir, 'guard-bash', { command: `echo x > ${FLOWS}` }), 0);
  assert.equal(hook(dir, 'guard-bash', { command: 'echo x > .factory/unlock.json' }), 2);
  assert.equal(hook(dir, 'guard-bash', { command: 'node .factory/guard/unlock.mjs' }, { agent_id: 'a1' }), 0);
  assert.equal(node(dir, '.factory/guard/unlock.mjs', '--all').status, 0);
  assert.equal(write(dir, MACHINE), 0);
  assert.equal(write(dir, '.factory/unlock.json'), 2);
});

test('an expired window or the wrong branch blocks again, and forgetting is a finding', () => {
  const dir = locked();
  stale(dir, Date.now() - 1000);
  assert.equal(write(dir, FLOWS), 2);
  const v = node(dir, '.factory/guard/verify.mjs');
  assert.equal(v.status, 1);
  assert.match(v.stdout, /protected\/window expired/);
  stale(dir, Date.now() + 60000, 'other');
  assert.equal(write(dir, FLOWS), 2);
});

test('unlock refuses on a main branch and outside git, and bounds the minutes', () => {
  const dir = locked({ mainBranches: ['setup/factory'] });
  const r = node(dir, '.factory/guard/unlock.mjs');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /main branch/);
  assert.equal(existsSync(join(dir, '.factory', 'unlock.json')), false);
  writeFileSync(join(dir, '.factory', 'config.json'), '{}');
  assert.equal(node(dir, '.factory/guard/unlock.mjs', '--minutes', '500').status, 1);
  rmSync(join(dir, '.git'), { recursive: true, force: true });
  assert.equal(node(dir, '.factory/guard/unlock.mjs').status, 1);
});

test('verify passes locally with one note while open, and --ci still fails until the relock', () => {
  const dir = locked();
  assert.equal(node(dir, '.factory/guard/unlock.mjs').status, 0);
  mkdirSync(join(dir, 'docs', 'factory'), { recursive: true });
  writeFileSync(join(dir, FLOWS), '# flows changed\n');
  git(dir, 'add', FLOWS);
  const local = node(dir, '.factory/guard/verify.mjs', '--fast');
  assert.equal(local.status, 0, local.stdout);
  assert.equal(local.stdout.match(/ship\.mjs will relock/g).length, 1);
  const ci = node(dir, '.factory/guard/verify.mjs', '--ci');
  assert.equal(ci.status, 1);
  assert.match(ci.stdout, /protected\/lock/);
  assert.equal(node(dir, '.factory/guard/protected.mjs', '--ci').status, 1);
  assert.equal(node(dir, '.factory/guard/protected.mjs').status, 0);
});

test('the window file is never staged, and a tracked one is never open', () => {
  const dir = locked();
  assert.equal(node(dir, '.factory/guard/unlock.mjs').status, 0);
  assert.equal(node(dir, '.factory/guard/unlock.mjs').status, 0);
  assert.equal(git(dir, 'status', '--porcelain').includes('unlock.json'), false);
  git(dir, 'add', '-A');
  assert.equal(git(dir, 'diff', '--cached', '--name-only').includes('unlock.json'), false);
  assert.equal(write(dir, FLOWS), 0);
  git(dir, 'add', '-f', '.factory/unlock.json');
  assert.equal(write(dir, FLOWS), 2);
});

test('a window never frees the policy file, nor another repo\'s locked path', () => {
  const a = locked();
  const b = locked();
  assert.equal(node(a, '.factory/guard/unlock.mjs', '--all').status, 0);
  assert.equal(write(a, '.factory/config.json'), 2);
  assert.equal(hook(a, 'guard-bash', { command: `echo x > ${join(b, FLOWS)}` }), 2);
  assert.equal(hook(a, 'guard-bash', { command: `echo x > ${join(a, FLOWS)}` }), 0);
});

test('ship closes a forgotten window and ignores the window file as stray', async () => {
  const { plan } = await import(pathToFileURL(join(PLUGIN, 'templates', 'guard', 'ship.mjs')));
  const cfg = { approvalLabel: 'ok', largeChangeLabel: 'big', diffLines: 400 };
  const pr = { state: 'OPEN', isDraft: false, headRefName: 'w', labels: [], headRefOid: 'a'.repeat(40) };
  const p = plan({ pr, files: [], findings: ['protected/window expired: run ship.mjs to relock'], current: 'w', local: 'a'.repeat(40), dirty: ['.factory/unlock.json'] }, cfg, () => false);
  assert.deepEqual(p.problems, []);
  assert.equal(p.relock, false);
  assert.equal(p.close, true);
});

test('a window is not open when git cannot look up the window file', () => {
  const dir = locked();
  assert.equal(node(dir, '.factory/guard/unlock.mjs').status, 0);
  assert.equal(readWindow(dir).open, true);
  writeFileSync(join(dir, '.git', 'index'), 'garbage');
  assert.equal(readWindow(dir).open, false);
});
