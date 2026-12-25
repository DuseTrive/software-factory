import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { git, locked, node } from './helpers.mjs';

const stop = (dir, session) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'verify-gate.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, session_id: session }), encoding: 'utf8' });
const fresh = (name) => `stopcheck-${name}-${process.pid}-${Date.now()}`;
const write = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const commit = (dir, ...paths) => {
  git(dir, 'add', '-A', '--', ...paths);
  git(dir, 'commit', '-q', '--no-verify', '-m', 'change');
};
const quiet = { verify: null, verifyFast: null, fileCheck: null, serve: null };
const failed = (dir) => {
  const note = join(dir, '.wrapup', 'progress', 'setup-factory.md');
  return existsSync(note) && readFileSync(note, 'utf8').includes('STATUS: FAILED');
};

function mismatched(count = 1) {
  const dir = locked({ commands: quiet });
  for (let i = 0; i < count; i++) write(dir, `tests/flows/f${String(i).padStart(2, '0')}.py`, 'x = 1\n');
  commit(dir, 'tests/flows');
  write(dir, 'README.md', '# changed\n');
  return dir;
}

test('an untracked file at a protected path means the stop is not owner-only', () => {
  const dir = mismatched();
  const session = fresh('untracked');
  write(dir, '.github/workflows/second.yml', 'on: push\n');
  const r = stop(dir, session);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /verify fails \(1 of 3\)/);
  assert.ok(r.stderr.includes('.github/workflows/second.yml'), r.stderr);
});

test('the unlock file and ignored files do not spoil an owner-only stop', () => {
  const dir = mismatched();
  const session = fresh('ignored');
  write(dir, '.git/info/exclude', '.github/workflows/ignored.yml\n');
  write(dir, '.github/workflows/ignored.yml', 'on: push\n');
  write(dir, '.factory/unlock.json', JSON.stringify({ branch: 'other', until: '2000-01-01T00:00:00Z' }));
  assert.match(stop(dir, session).stderr, /only the owner/);
  assert.equal(stop(dir, session).status, 0);
});

let shared;
const sixty = () => (shared ??= mismatched(60));

test('60 owner-only mismatches are reported once, then the stop is allowed', () => {
  const dir = sixty();
  const session = fresh('many');
  const first = stop(dir, session);
  assert.equal(first.status, 2, first.stderr);
  assert.match(first.stderr, /only the owner can fix this/);
  for (let i = 0; i < 3; i++) assert.equal(stop(dir, session).status, 0);
  assert.equal(failed(dir), false);
});

test('60 mismatches mixed with another kind of finding still block', () => {
  const dir = sixty();
  const session = fresh('mixed');
  write(dir, 'src/main.py', '# plain\n');
  for (const count of [1, 2]) {
    const r = stop(dir, session);
    assert.equal(r.status, 2, r.stderr);
    assert.ok(r.stderr.includes(`verify fails (${count} of 3)`), r.stderr);
  }
});

test('a workflow file under .claude/worktrees does not deny the owner-only stop', () => {
  const dir = mismatched();
  write(dir, '.claude/worktrees/x/.github/workflows/ci.yml', 'on: push\n');
  assert.match(stop(dir, fresh('checkout-ci')).stderr, /only the owner/);
});

function gitCalls(dir) {
  const trace = join(mkdtempSync(join(tmpdir(), 'factory-trace-')), 'git.log');
  const r = spawnSync(process.execPath, ['.factory/guard/protected.mjs'], { cwd: dir, encoding: 'utf8', env: { ...process.env, FACTORY_ROOT: '', GIT_TRACE: trace } });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /unlocked until/);
  return readFileSync(trace, 'utf8').match(/trace: built-in: git /g).length;
}

test('an open window is read once, however many changed files it covers', () => {
  const dir = locked({ commands: quiet });
  assert.equal(node(dir, '.factory/guard/unlock.mjs').status, 0);
  const change = (from, to) => {
    for (let i = from; i < to; i++) write(dir, `tests/flows/f${i}.py`, 'x = 1\n');
    git(dir, 'add', 'tests/flows');
  };
  change(0, 2);
  const two = gitCalls(dir);
  change(2, 20);
  assert.equal(gitCalls(dir), two, 'git processes grew with the number of changed files');
});

function nestedRepo(dir) {
  write(dir, 'nested/sub/notes.txt', 'ok');
  const nested = join(dir, 'nested');
  git(nested, 'init', '-q');
  git(nested, 'add', '.');
  git(nested, '-c', 'user.name=Tester', '-c', 'user.email=tester@example.invalid', 'commit', '-q', '-m', 'first');
}

test('editing a file in an untracked nested repository runs verify again', () => {
  const reads = "process.exit(require('fs').readFileSync('nested/sub/notes.txt','utf8')==='ok'?0:1)";
  const dir = locked({ commands: { ...quiet, verifyFast: ['node', '-e', reads] } });
  const session = fresh('nested');
  nestedRepo(dir);
  for (let i = 0; i < 2; i++) assert.equal(stop(dir, session).status, 0);
  const folders = () => ['nested', 'nested/sub'].map((path) => statSync(join(dir, path)).mtimeMs);
  const before = folders();
  writeFileSync(join(dir, 'nested', 'sub', 'notes.txt'), 'no', { flag: 'r+' });
  assert.deepEqual(folders(), before);
  const r = stop(dir, session);
  assert.equal(r.status, 2, 'verify did not run again');
  assert.match(r.stderr, /verify fails \(1 of 3\)/);
});

function counted() {
  const marker = join(mkdtempSync(join(tmpdir(), 'factory-runs-')), 'runs');
  const append = `require('fs').appendFileSync(${JSON.stringify(marker)},'x')`;
  const dir = locked({ commands: { ...quiet, verifyFast: ['node', '-e', append] } });
  return { dir, runs: () => (existsSync(marker) ? readFileSync(marker, 'utf8').length : 0) };
}

test('a clean tree skips verify', () => {
  const { dir, runs } = counted();
  assert.equal(stop(dir, fresh('clean')).status, 0);
  assert.equal(runs(), 0);
});

const checkout = (dir, name) => git(dir, 'worktree', 'add', '-q', '-b', `agent/${name}`, join(dir, '.claude', 'worktrees', name));
let prepared;

function crowded() {
  if (prepared) return prepared;
  const made = counted();
  write(made.dir, 'README.md', '# changed\n');
  checkout(made.dir, 'a');
  write(made.dir, 'nested/node_modules/pkg/index.js', 'x = 1\n');
  nestedRepo(made.dir);
  assert.match(git(made.dir, 'status', '--porcelain', '--untracked-files=all'), /\.claude\/worktrees\/a\//);
  prepared = made;
  return prepared;
}

function settled(name) {
  const { dir, runs } = crowded();
  const session = fresh(name);
  const rerun = () => {
    const before = runs();
    assert.equal(stop(dir, session).status, 0);
    return runs() - before;
  };
  assert.equal(rerun(), 1);
  return { dir, rerun };
}

test('an unchanged dirty tree, nested repository included, skips verify', () => {
  const { rerun } = settled('same');
  assert.equal(rerun(), 0);
});

test('an edit inside a checkout under .claude/worktrees does not run verify again', () => {
  const { dir, rerun } = settled('agent-edit');
  appendFileSync(join(dir, '.claude', 'worktrees', 'a', 'README.md'), 'more\n');
  assert.equal(rerun(), 0);
});

test('an edit inside node_modules of a nested repository does not run verify again', () => {
  const { dir, rerun } = settled('modules');
  appendFileSync(join(dir, 'nested', 'node_modules', 'pkg', 'index.js'), 'y = 2\n');
  assert.equal(rerun(), 0);
});

test('adding or removing a checkout under .claude/worktrees runs verify again', () => {
  const { dir, rerun } = settled('add-remove');
  checkout(dir, 'b');
  assert.equal(rerun(), 1, 'added');
  rmSync(join(dir, '.claude', 'worktrees', 'b'), { recursive: true, force: true });
  assert.equal(rerun(), 1, 'removed');
});

for (const [name, branch, until] of [['an expired', 'setup/factory', -60000], ['a wrong-branch', 'other', 600000]]) {
  test(`${name} window allows nothing`, () => {
    const dir = locked({ commands: quiet });
    write(dir, '.factory/unlock.json', JSON.stringify({ branch, until: new Date(Date.now() + until).toISOString(), all: true }));
    write(dir, 'tests/flows/new.py', 'x = 1\n');
    git(dir, 'add', 'tests/flows/new.py');
    const r = node(dir, '.factory/guard/protected.mjs');
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /tests\/flows\/new\.py: added/);
  });
}
