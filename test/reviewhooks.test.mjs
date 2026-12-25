import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { git, locked, node } from './helpers.mjs';

const hook = (dir, name, data) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', `${name}.mjs`)], { cwd: dir, input: JSON.stringify({ cwd: dir, ...data }), encoding: 'utf8' });
const stop = (dir, session, cwd = dir) => hook(dir, 'verify-gate', { session_id: session, cwd });
const bash = (dir, command) => hook(dir, 'guard-bash', { tool_input: { command } });
const fresh = (name) => `reviewhooks-${name}-${process.pid}-${Date.now()}`;
const write = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const commit = (dir, ...paths) => {
  git(dir, 'add', '-A', '--', ...paths);
  git(dir, 'commit', '-q', '--no-verify', '-m', 'change');
};
const quiet = { verify: null, verifyFast: null, fileCheck: null, serve: null };
const reads = (file) => ({ ...quiet, verifyFast: ['node', '-e', `process.exit(require('fs').readFileSync('${file}','utf8').startsWith('ok')?0:1)`] });
const settle = (dir, session) => {
  for (let i = 0; i < 2; i++) assert.equal(stop(dir, session).status, 0);
};

for (const [name, size] of [['a small', 2], ['a large', 6 * 1024 * 1024]]) {
  test(`breaking ${name} untracked file after a green stop runs verify again`, () => {
    const file = 'new dir/a file.txt';
    const dir = locked({ commands: reads(file) });
    const session = fresh('untracked');
    write(dir, file, 'ok'.padEnd(size, '.'));
    settle(dir, session);
    write(dir, file, 'no'.padEnd(size + 1, '.'));
    assert.match(stop(dir, session).stderr, /verify fails \(1 of 3\)/);
  });
}

test('breaking a staged file after a green stop runs verify again', () => {
  const dir = locked({ commands: reads('notes.txt') });
  const session = fresh('staged');
  write(dir, 'notes.txt', 'ok');
  git(dir, 'add', 'notes.txt');
  settle(dir, session);
  write(dir, 'notes.txt', 'no');
  git(dir, 'add', 'notes.txt');
  assert.match(stop(dir, session).stderr, /verify fails \(1 of 3\)/);
});

test('a git failure is not a clean tree', () => {
  const dir = locked({ commands: quiet });
  writeFileSync(join(dir, '.git', 'index'), 'garbage');
  const r = stop(dir, fresh('broken'));
  assert.equal(r.status, 2, r.stdout);
});

test('what the stop check remembers is per worktree', () => {
  const dir = locked({ commands: quiet });
  const session = fresh('worktree');
  write(dir, 'tests/flows/new.py', 'x = 1\n');
  commit(dir, 'tests/flows/new.py');
  const other = join(mkdtempSync(join(tmpdir(), 'factory-wt-')), 'wt');
  git(dir, 'worktree', 'add', '-q', '-b', 'agent/other', other);
  for (const at of [dir, other]) write(at, 'README.md', '# changed\n');
  assert.match(stop(dir, session).stderr, /only the owner/);
  assert.match(stop(dir, session, other).stderr, /only the owner/);
  write(dir, 'src/main.py', '# plain\n');
  for (const count of [1, 2]) assert.ok(stop(dir, session).stderr.includes(`verify fails (${count} of 3)`));
  write(other, 'src/main.py', '# plain\n');
  assert.match(stop(dir, session, other).stderr, /verify fails \(1 of 3\)/);
});

const PULL = 'repos/o/r/pulls/12';

test('a plain read of pull request comments or reviews is allowed', () => {
  const dir = locked();
  for (const command of [
    `gh api ${PULL}/comments`,
    'gh api repos/{owner}/{repo}/pulls/12/reviews --paginate',
    `gh api --paginate "${PULL}/comments?per_page=100" --jq '.[] | select(.user.login|test("copilot")) | .body'`,
    `cd src && gh api /${PULL}/comments --jq ".[].body" 2>&1 | head -50`,
    `gh api ${PULL}/comments -q .[].path; git status`,
  ]) {
    const r = bash(dir, command);
    assert.equal(r.status, 0, `${command}\n${r.stderr}`);
  }
});

test('anything more than a plain read of pull requests stays blocked', () => {
  const dir = locked();
  const read = `gh api ${PULL}/comments`;
  for (const command of [
    `gh api ${PULL}`,
    `${read} -X DELETE`,
    `${read} --method PATCH`,
    `${read} -f body=x`,
    `${read} -F body=x`,
    `${read} --field body=x`,
    `${read} --raw-field body=x`,
    `${read} --input body.json`,
    `gh api -XPOST ${PULL}/comments`,
    `${read} ${PULL}`,
    `${read}/../../12`,
    `${read} 2>&1 -f body=x`,
    `${read} > out.json -f body=x`,
    `${read} \\\n -f body=x`,
    `${read} --jq "$(gh api -X PATCH ${PULL} -f base=main)"`,
    `${read} --jq "a\\";" -X DELETE`,
    `${read}; gh api ${PULL} -f base=main`,
    `${read}\ngh api -X PATCH ${PULL}`,
    `${read} && g'h' api -X PATCH ${PULL}`,
    `${read}; gh pr edit 12 --base main`,
    'gh api graphql -f query=x',
    `gh api repos/o/r/pulls/12/comments?a=1&x=2`,
  ]) {
    const r = bash(dir, command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /^guard-bash\/pr-/, command);
  }
});

const asks = (dir, command) => {
  const r = bash(dir, command);
  assert.equal(r.status, 0, `${command}\n${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision === 'ask' : false;
};

test('running the installer on a locked project asks the owner', () => {
  const dir = locked();
  for (const command of [
    'node scripts/install.mjs',
    'node "C:\\plugins\\factory\\scripts\\install.mjs" --project .',
    "node scripts/in'stall'.mjs --project .",
    'node scripts/install.mjs --dry-run && node scripts/install.mjs',
    'node scripts/install.mjs # --dry-run',
    'node scripts/install.mjs --dry-run=false',
    './scripts/install.mjs --project .',
    'cat $(node scripts/install.mjs)',
    'ls `node scripts/install.mjs`',
    'diff <(node scripts/install.mjs) x',
    "git -c alias.x='!node scripts/install.mjs' x",
    'rg --pre "node scripts/install.mjs" x',
    'node scripts/install.mjs "--dry-run "',
    'node scripts/install.mjs > --dry-run',
    'node scripts/install.mjs --dry-run" "',
    'node scripts/install.mjs x\\ --dry-run',
  ]) assert.equal(asks(dir, command), true, command);
  for (const command of [
    'node scripts/install.mjs --project . --dry-run',
    'npm install',
    'pip install -r requirements.txt',
    'node scripts/myinstall.mjs',
    'cat scripts/install.mjs',
    'git add scripts/install.mjs',
    'grep -n main scripts/install.mjs',
    'node scripts/install.mjs --dry-run 2>&1',
    'git status',
  ]) assert.equal(asks(dir, command), false, command);
});

test('the installer asks by what it targets, and not before the first lock', () => {
  const dir = locked();
  const target = mkdtempSync(join(tmpdir(), 'factory-target-'));
  const bare = mkdtempSync(join(tmpdir(), 'factory-bare-'));
  write(target, '.factory/protected.lock', '{}\n');
  rmSync(join(dir, '.factory', 'protected.lock'));
  const run = 'node "${CLAUDE_PLUGIN_ROOT}/scripts/install.mjs" --project';
  assert.equal(asks(dir, `${run} .`), false);
  assert.equal(asks(dir, `${run} "${bare}"`), false);
  assert.equal(asks(dir, `${run} "${target}"`), true);
  assert.equal(asks(dir, `${run} "$TARGET"`), true);
});

const otherCase = () => {
  const probe = mkdtempSync(join(tmpdir(), 'factory-case-'));
  writeFileSync(join(probe, 'A'), '');
  return existsSync(join(probe, 'a')) ? false : 'file names are case-sensitive here';
};

test('a tracked unlock file in another letter case opens no window', { skip: otherCase() }, () => {
  const dir = locked({ commands: quiet });
  write(dir, '.factory/Unlock.json', JSON.stringify({ branch: 'setup/factory', until: new Date(Date.now() + 600000).toISOString(), all: false }));
  git(dir, 'add', '-f', '.factory/Unlock.json');
  const r = hook(dir, 'guard-files', { tool_input: { file_path: 'tests/flows/x.py' } });
  assert.equal(r.status, 2, r.stderr);
  const opened = node(dir, '.factory/guard/unlock.mjs');
  assert.equal(opened.status, 1, opened.stdout);
  assert.match(opened.stderr, /tracked or staged/);
});

const merge = (dir, command, agent) => hook(dir, 'guard-bash', { tool_input: { command }, ...(agent ? { agent_id: 'a1' } : {}) });

test('a repository flag attached to -R does not hide a merge', () => {
  const dir = locked();
  for (const command of [
    'gh pr -Ro/r merge 5',
    'gh -Ro/r pr merge 5',
    'gh pr -R"o/r" merge 5',
    'gh pr -R=o/r merge 5',
    'gh pr -R "my org/r" merge 5',
    'gh pr --repo=o/r merge 5',
  ]) {
    assert.match(merge(dir, command, true).stderr, /^guard-bash\/agent-merge/, command);
    assert.equal(asks(dir, command), true, command);
  }
});

test('a single text search for merge words is not a merge', () => {
  const dir = locked();
  for (const command of [
    "grep -n 'gh pr merge' CLAUDE.md",
    'rg -n "gh pr merge" docs',
    "git grep -n 'gh pr merge'",
    "Select-String -Path CLAUDE.md -Pattern 'gh pr merge'",
    'grep -r -n unlock.mjs docs',
  ]) {
    const r = merge(dir, command, true);
    assert.equal(r.status, 0, `${command}\n${r.stderr}`);
    assert.equal(r.stdout, '', command);
  }
});

test('anything that could run a merge next to a search still counts', () => {
  const dir = locked();
  for (const command of [
    'grep x; gh pr merge 5',
    'grep x && gh pr merge 5',
    'grep x f | gh pr merge 5',
    'grep x\ngh pr merge 5',
    'grep "$(gh pr merge 5)" f',
    'grep `gh pr merge 5` f',
    'grep x <(gh pr merge 5)',
    'grep x > "gh pr merge 5"',
    'Select-String x (gh pr merge 5)',
    'rg --pre "gh pr merge 5" x',
    'rg "--pre=gh pr merge 5" x',
    'rg --hostname-bin "gh pr merge 5" x',
    'git grep -nO"gh pr merge 5" x',
    'git grep --open-files-in-pager="gh pr merge 5" x',
    "git -c alias.grep='!gh pr merge 5' grep",
    'git grep -5O"gh pr merge 5" x',
    'git grep -nO"gh pr merge 5" x',
    'git grep "-O" "gh pr merge 5"',
    'git grep -\\O"gh pr merge 5" x',
    'git grep "x"-O"gh pr merge 5"',
    'git grep x,-O"gh pr merge 5"',
    'git grep \u2018-Ogh pr merge 5\u2019 x',
  ]) assert.match(merge(dir, command, true).stderr, /^guard-bash\/agent-merge/, command);
});
