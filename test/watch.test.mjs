import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const script = join(import.meta.dirname, '..', 'plugins', 'factory', 'scripts', 'watch.mjs');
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
