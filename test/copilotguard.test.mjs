import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { PLUGIN, git, locked, node } from './helpers.mjs';

const bash = (dir, command, extra = {}) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-bash.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_input: { command }, ...extra }), encoding: 'utf8' });
const write = (dir, rel) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-files.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_input: { file_path: join(dir, rel) } }), encoding: 'utf8' }).status;
const FLOWS = 'docs/factory/03-flows.md';
const mkflows = (dir) => {
  mkdirSync(join(dir, 'docs', 'factory'), { recursive: true });
  writeFileSync(join(dir, FLOWS), '# flows changed\n');
};

test('an open window defers only what it covers, and still reports a missing lock', () => {
  const dir = locked();
  assert.equal(node(dir, '.factory/guard/unlock.mjs').status, 0);
  mkflows(dir);
  assert.equal(node(dir, '.factory/guard/verify.mjs', '--fast').status, 0);
  writeFileSync(join(dir, '.factory', 'guard', 'x.mjs'), 'export {};\n');
  git(dir, 'add', '-f', '.factory/guard/x.mjs');
  const m = node(dir, '.factory/guard/verify.mjs', '--fast');
  assert.equal(m.status, 1);
  assert.match(m.stdout, /protected\/lock \.factory\/guard\/x\.mjs/);
  git(dir, 'rm', '-q', '--cached', '.factory/guard/x.mjs');
  const cfg = join(dir, '.factory', 'config.json');
  writeFileSync(cfg, `${JSON.stringify({ owner: 'Tester', protected: ['tests/flows/**', 'extra/**'] })}\n`);
  const c = node(dir, '.factory/guard/verify.mjs', '--fast');
  assert.equal(c.status, 1, c.stdout);
  assert.match(c.stdout, /protected\/lock/);
});

test('a missing lock fails even while the window is open', () => {
  const dir = locked();
  assert.equal(node(dir, '.factory/guard/unlock.mjs').status, 0);
  rmSync(join(dir, '.factory', 'protected.lock'));
  assert.equal(node(dir, '.factory/guard/verify.mjs', '--fast').status, 1);
});

test('baseline.json is never writable, even with --all', () => {
  const dir = locked();
  assert.equal(node(dir, '.factory/guard/unlock.mjs', '--all').status, 0);
  assert.equal(write(dir, '.factory/baseline.json'), 2);
});

test('an expired window left on another branch fails nothing here', () => {
  const dir = locked();
  writeFileSync(join(dir, '.factory', 'unlock.json'), JSON.stringify({ branch: 'other', until: new Date(Date.now() - 1000).toISOString(), all: false }));
  const v = node(dir, '.factory/guard/verify.mjs', '--fast');
  assert.equal(v.status, 0, v.stdout);
  assert.doesNotMatch(v.stdout, /expired/);
});

test('unlock refuses while the window file is tracked or staged, before writing anything', () => {
  const dir = locked();
  const file = join(dir, '.factory', 'unlock.json');
  writeFileSync(file, '{}\n');
  git(dir, 'add', '-f', '.factory/unlock.json');
  rmSync(file);
  const r = node(dir, '.factory/guard/unlock.mjs');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /git rm --cached \.factory\/unlock\.json/);
  assert.equal(existsSync(file), false);
});

test('ship closes a live window without a lock change, and an expired one needs no lock commit', async () => {
  const { plan } = await import(pathToFileURL(join(PLUGIN, 'templates', 'guard', 'ship.mjs')));
  const cfg = { approvalLabel: 'ok', largeChangeLabel: 'big', diffLines: 400 };
  const pr = { state: 'OPEN', isDraft: false, headRefName: 'w', labels: [], headRefOid: 'a'.repeat(40) };
  const base = { pr, files: [], current: 'w', local: 'a'.repeat(40), dirty: ['.factory/unlock.json'] };
  const live = plan({ ...base, findings: [], window: true }, cfg, () => false);
  assert.equal(live.relock, false);
  assert.equal(live.close, true);
  const old = plan({ ...base, findings: ['protected/window expired: run ship.mjs to relock'] }, cfg, () => false);
  assert.equal(old.relock, false);
  assert.equal(old.close, true);
  assert.equal(plan({ ...base, findings: [] }, cfg, () => false).close, false);
});

const ask = (r) => JSON.parse(r.stdout).hookSpecificOutput;

test('an agent can never merge a pull request, whatever the spelling', () => {
  const dir = locked();
  for (const c of ['gh pr merge 5', 'gh -R o/r pr merge 5', 'gh "pr" merge 5', 'glab mr merge 3', 'gh.exe pr merge 5 --repo o/r']) assert.equal(bash(dir, c, { agent_id: 'a1' }).status, 2, c);
});

test('the orchestrator is asked before a merge or an unlock, whatever the spelling', () => {
  const dir = locked();
  for (const c of ['gh -R o/r pr merge 5', 'gh pr merge 5 --merge', 'node ./.factory/guard/unlock.mjs', 'node .\\.factory\\guard\\unlock.mjs --all', '& node "./.factory/guard/unlock.mjs"']) {
    const r = bash(dir, c);
    assert.equal(r.status, 0, c);
    const out = ask(r);
    assert.equal(out.hookEventName, 'PreToolUse');
    assert.equal(out.permissionDecision, 'ask');
    assert.ok(out.permissionDecisionReason);
  }
});

test('a normal command passes silently', () => {
  const dir = locked();
  const r = bash(dir, 'git log -3');
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('unlock fails on an unreadable index instead of reading it as untracked', () => {
  const dir = locked();
  writeFileSync(join(dir, '.git', 'index'), 'garbage');
  const r = node(dir, '.factory/guard/unlock.mjs');
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /cannot read the git index/);
  assert.equal(existsSync(join(dir, '.factory', 'unlock.json')), false);
});
