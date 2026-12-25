import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { git, locked } from './helpers.mjs';

const dir = locked();
const onMain = join(mkdtempSync(join(tmpdir(), 'factory-main-')), 'wt');
git(dir, 'worktree', 'add', '-q', onMain, 'main');

const bash = (command, { cwd = dir, agent } = {}) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-bash.mjs')], { cwd: dir, input: JSON.stringify({ cwd, tool_input: { command }, ...(agent ? { agent_id: 'a1' } : {}) }), encoding: 'utf8' });

const allowed = (command) => {
  const r = bash(command);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
};

const JOINS = [['backslash LF', '\\\n'], ['backslash CRLF', '\\\r\n'], ['backtick LF', '`\n']];

const CASES = [
  ['force push with --force', 'force-push', (j) => `git push origin feature ${j} --force`],
  ['force push with -f', 'force-push', (j) => `git push origin feature ${j} -f`],
  ['push to main', 'push-main', (j) => `git push origin ${j} main`],
  ['commit -n', 'no-verify', (j) => `git commit ${j} -n -m x`],
  ['branch -D', 'branch-delete', (j) => `git branch ${j} -D old`],
  ['forced worktree removal', 'worktree-force', (j) => `git worktree remove ${j} --force ../old`],
  ['commit on a main checkout', 'main', (j) => `git ${j} commit -m x`, { cwd: onMain }],
  ['agent push', 'agent-push', (j) => `git ${j} push origin agent/x`, { agent: true }],
  ['agent merge', 'agent-merge', (j) => `gh pr ${j} merge 5`, { agent: true }],
  ['redirect into a locked path', 'protected', (j) => `echo x > ${j} .factory/guard/verify.mjs`],
];

for (const [title, rule, command, options] of CASES) {
  for (const [name, join_] of JOINS) {
    test(`blocks ${title} continued with ${name}`, () => {
      const r = bash(command(join_), options);
      assert.equal(r.status, 2, r.stdout);
      assert.ok(r.stderr.startsWith(`guard-bash/${rule}:`), r.stderr);
    });
  }
}

for (const [title, command] of [
  ['a commit with a multi-line message', 'git commit -m "first\n\nsecond"'],
  ['a continued commit', 'git commit \\\n -m x'],
  ['a continued push of a feature branch', 'git push \\\n -u origin agent/x'],
  ['separate push and ls -f lines', 'git push -u origin agent/x\nls -f'],
]) {
  test(`regression, allows ${title}`, () => allowed(command));
}
