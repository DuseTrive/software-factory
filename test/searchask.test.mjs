import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { locked } from './helpers.mjs';

const hook = (dir, data) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-bash.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, ...data }), encoding: 'utf8' });
const bash = (dir, command, agent) => hook(dir, { tool_input: { command }, ...(agent ? { agent_id: 'a1' } : {}) });

const asks = (dir, command) => {
  const r = bash(dir, command);
  assert.equal(r.status, 0, `${command}\n${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision === 'ask' : false;
};

const dir = locked();

for (const command of [
  'node --check scripts/install.mjs',
  'git commit -m "Fix install.mjs flags"',
  'git blame scripts/install.mjs',
  'grep -rn "install.mjs" docs',
]) {
  test(`does not ask about the installer: ${command}`, () => {
    assert.equal(asks(dir, command), false);
  });
}

test('an agent may search for merge words recursively', () => {
  const r = bash(dir, "grep -rn 'gh pr merge' docs", true);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

for (const command of [
  'node --check scripts/install.mjs --project .',
  'node --import ./scripts/install.mjs --check x.mjs',
  'node --check x.mjs && node scripts/install.mjs --project .',
  'git commit -m "$(node scripts/install.mjs)"',
  'sed -n 1,40p scripts/install.mjs',
  'git grep -On install.mjs',
  'rg --pre "node scripts/install.mjs" x',
]) {
  test(`still asks about the installer: ${command}`, () => {
    assert.equal(asks(dir, command), true);
  });
}

for (const command of [
  'grep -rn x docs; gh pr merge 5',
  "grep -rn 'gh pr merge' docs | sh",
]) {
  test(`an agent is still denied a merge: ${command}`, () => {
    const r = bash(dir, command, true);
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, /^guard-bash\/agent-merge/);
  });
}
