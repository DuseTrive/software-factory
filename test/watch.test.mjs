import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

const script = join(import.meta.dirname, '..', 'plugins', 'factory', 'scripts', 'watch.mjs');
const { worktreeSignal } = await import(pathToFileURL(script));
const proj = () => mkdtempSync(join(tmpdir(), 'factory watch '));
const at = (dir, time, ...args) => spawnSync(process.execPath, [script, ...args, '--project', dir], { encoding: 'utf8', env: { ...process.env, FACTORY_NOW: `2026-12-20T${time}:00Z` } });
const ledger = (dir) => JSON.parse(readFileSync(join(dir, '.wrapup', 'agents.json'), 'utf8'));

test('a fresh agent is ok, an idle one is told to restart, and a done one is left alone', () => {
  const dir = proj();
  at(dir, '10:00', 'register', 'a1', 'build login');
  assert.match(at(dir, '10:05', 'status').stdout, /a1\s+ok/);
  assert.match(at(dir, '10:20', 'status').stdout, /a1\s+idle/);
  at(dir, '10:21', 'done', 'a1');
  assert.match(at(dir, '12:00', 'status').stdout, /a1\s+done/);
});

test('a beat from the agent resets the idle clock but not the 60 minute cap', () => {
  const dir = proj();
  at(dir, '10:00', 'register', 'a1', 'task');
  at(dir, '10:14', 'beat', 'a1');
  assert.match(at(dir, '10:28', 'status').stdout, /a1\s+ok/);
  at(dir, '10:50', 'beat', 'a1');
  assert.match(at(dir, '11:01', 'status').stdout, /a1\s+overrun/);
});

test('after two restarts a stuck agent is escalated to the owner, not restarted again', () => {
  const dir = proj();
  at(dir, '10:00', 'register', 'a1', 'task');
  at(dir, '10:20', 'restarted', 'a1');
  at(dir, '10:40', 'restarted', 'a1');
  assert.equal(ledger(dir).agents.a1.restarts, 2);
  assert.match(at(dir, '11:00', 'status').stdout, /a1\s+escalate/);
});

test('an unknown agent or command fails with a usage line', () => {
  const dir = proj();
  assert.equal(at(dir, '10:00', 'done', 'ghost').status, 1);
  assert.match(at(dir, '10:00', 'nope').stderr, /usage/);
});

function repo() {
  const dir = proj();
  const git = (...a) => execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...a], { cwd: dir, env: { ...process.env, GIT_COMMITTER_DATE: '2026-12-20T09:00:00Z' } });
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'one');
  return dir;
}

test('more than 1 MB of untracked names is still read as activity', () => {
  const dir = repo();
  mkdirSync(join(dir, 'u'));
  const name = (i) => join(dir, 'u', `${'n'.repeat(175)}${String(i).padStart(5, '0')}`);
  for (let i = 0; i < 6200; i++) writeFileSync(name(i), '');
  const late = new Date('2100-01-01');
  utimesSync(name(6199), late, late);
  assert.equal(worktreeSignal(dir), late.getTime());
});

test('a worktree whose git status fails is unknown, not idle', () => {
  const dir = proj();
  const wt = repo();
  writeFileSync(join(wt, '.git', 'index'), 'garbage');
  at(dir, '10:00', 'register', 'a1', 'task', '--worktree', wt);
  const out = at(dir, '10:20', 'status');
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /a1\s+unknown/);
  assert.match(at(dir, '11:01', 'status').stdout, /a1\s+overrun/);
});
