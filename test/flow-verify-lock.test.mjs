import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, before, test } from 'node:test';
import { git, locked, node, sh } from './helpers.mjs';

const COMMAND = [process.execPath, '-e', "if (require('fs').existsSync('break')) { console.log('suite is red'); process.exit(3); }"];
let dir;
let base;

before(() => {
  dir = locked({ commands: { verify: COMMAND } });
  writeFileSync(join(dir, 'src', 'old.py'), 'x = 1\n# old remark\n');
  assert.equal(node(dir, '.factory/guard/checks.mjs', '--baseline').status, 0);
  assert.equal(node(dir, '.factory/guard/map.mjs').status, 0);
  git(dir, 'add', '.');
  assert.equal(node(dir, '.factory/guard/protected.mjs', '--relock').status, 0);
  git(dir, 'add', '.');
  const commit = sh(dir, 'git', 'commit', '-q', '-m', 'baseline');
  assert.equal(commit.status, 0, commit.stderr);
  base = git(dir, 'rev-parse', 'HEAD');
});

afterEach(() => {
  git(dir, 'reset', '-q', '--hard', base);
  git(dir, 'clean', '-qfd');
});

const verify = (...args) => node(dir, '.factory/guard/verify.mjs', ...args);
const put = (rel, text) => writeFileSync(join(dir, rel), text);
const fails = (pattern, ...args) => {
  const result = verify(...args);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, pattern, result.stdout + result.stderr);
};

test('done when: a clean locked project says verify: ok', () => {
  const result = verify('--full');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /verify: ok/);
});

test('step 1 and never: a changed locked file fails and is named', () => {
  appendFileSync(join(dir, '.githooks', 'pre-commit'), '\nx\n');
  fails(/protected\/lock \.githooks\/pre-commit: changed/);
});

test('step 1: a removed locked file fails', () => {
  rmSync(join(dir, '.claude', 'agents', 'reviewer.md'));
  fails(/protected\/lock \.claude\/agents\/reviewer\.md: removed/);
});

const AGENT = '.claude/agents/reviewer.md';
const relock = () => node(dir, '.factory/guard/protected.mjs', '--relock');
const lockHas = (file) => file in JSON.parse(readFileSync(join(dir, '.factory/protected.lock'), 'utf8'));
const commitAll = () => {
  git(dir, 'add', '-A');
  const commit = sh(dir, 'git', 'commit', '-q', '-m', 'owner change');
  assert.equal(commit.status, 0, commit.stdout + commit.stderr);
};

test('step 1: a relock names each entry it drops, and verify passes once committed', () => {
  rmSync(join(dir, AGENT));
  const result = relock();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(lockHas(AGENT), false);
  assert.match(result.stdout, /(remov|drop)[^\n]*reviewer\.md|reviewer\.md[^\n]*(remov|drop)/i);
  commitAll();
  const after = verify();
  assert.equal(after.status, 0, after.stdout + after.stderr);
});

const lockQuoted = () => {
  git(dir, 'config', 'core.quotepath', 'true');
  mkdirSync(join(dir, 'tests/flows'), { recursive: true });
  put('tests/flows/é.js', 'export const a = 1;\n');
  git(dir, 'add', 'tests/flows');
  assert.equal(relock().status, 0);
  commitAll();
};

test('step 1: an edit to a locked file whose name git quotes fails and is named', () => {
  lockQuoted();
  put('tests/flows/é.js', 'export const a = 2;\n');
  fails(/protected\/lock tests\/flows\/é\.js: changed/);
});

test('step 1: deleting a locked file whose name git quotes fails and is named', () => {
  lockQuoted();
  rmSync(join(dir, 'tests/flows/é.js'));
  fails(/protected\/lock tests\/flows\/é\.js: removed/);
});

test('never: a locked file replaced by a broken link is not accepted as a removal', () => {
  rmSync(join(dir, AGENT));
  symlinkSync(join(dir, 'no-such-target'), join(dir, AGENT), 'junction');
  // WHY: git reset cannot clear a dangling junction on Windows, which would break the later tests.
  try {
    const before = verify();
    assert.equal(before.status, 1, before.stdout + before.stderr);
    assert.doesNotMatch(before.stdout, /reviewer\.md: removed/);
    const result = relock();
    assert.ok(result.status !== 0 || lockHas(AGENT), `relock dropped the entry: ${result.stdout}`);
  } finally {
    unlinkSync(join(dir, AGENT));
  }
});

const AGENTS = '.claude/agents';

test('never: a broken link in place of a parent folder is not accepted as removals', () => {
  const lock = () => readFileSync(join(dir, '.factory/protected.lock'), 'utf8');
  const old = lock();
  rmSync(join(dir, AGENTS), { recursive: true });
  symlinkSync(join(dir, 'no-such-target'), join(dir, AGENTS), 'junction');
  try {
    const checked = verify();
    assert.equal(checked.status, 1, checked.stdout + checked.stderr);
    assert.match(checked.stdout, /\.claude\/agents/);
    assert.doesNotMatch(checked.stdout, /reviewer\.md: removed/);
    const result = relock();
    assert.notEqual(result.status, 0, `relock accepted it: ${result.stdout}`);
    assert.equal(lock(), old);
  } finally {
    unlinkSync(join(dir, AGENTS));
  }
});

test('step 1: a parent folder that is really deleted counts as removed', () => {
  rmSync(join(dir, AGENTS), { recursive: true });
  fails(/protected\/lock \.claude\/agents\/reviewer\.md: removed/);
  const result = relock();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(lockHas(AGENT), false);
});

test('step 1: a file added to a locked path fails', () => {
  put('.githooks/extra', 'x\n');
  git(dir, 'add', '.githooks/extra');
  fails(/protected\/lock \.githooks\/extra: added/);
});

test('step 2: an oversized file fails', () => {
  put('src/big.py', 'x = 1\n'.repeat(260));
  fails(/size\/file src\/big\.py/);
});

test('step 2: a new comment fails', () => {
  put('src/noisy.py', '# sets x\nx = 1\n');
  fails(/comments\/plain src\/noisy\.py/);
});

test('step 2: the baseline allows old findings but no more', () => {
  assert.equal(verify().status, 0);
  appendFileSync(join(dir, 'src', 'old.py'), '# new remark\n');
  fails(/comments\/plain src\/old\.py/);
});

const marked = (mark) => `it${'.'}${mark}('x', () => {});\n`;

test('step 2: a focused test fails', () => {
  put('src/a.test.js', marked('only'));
  fails(/tests\/focused src\/a\.test\.js/);
});

test('step 2: a skipped test fails', () => {
  put('src/a.test.js', marked('skip'));
  fails(/tests\/skipped src\/a\.test\.js/);
});

test('step 3: in CI a stale map fails', () => {
  put('src/extra.py', 'def extra():\n    pass\n');
  fails(/map\/stale/, '--ci');
});

test('step 3: locally the map is rewritten instead', () => {
  put('src/extra.py', 'def extra():\n    pass\n');
  const result = verify();
  assert.equal(result.status, 0, result.stdout);
  assert.match(readFileSync(join(dir, 'docs/map/PROJECT_MAP.md'), 'utf8'), /extra\.py/);
});

const correction = (date) => appendFileSync(join(dir, 'CORRECTIONS.md'), `\n| ${date} | wrong thing | a rule | open |\n`);

test('step 4: a correction open more than 7 days fails', () => {
  correction('2020-01-01');
  fails(/corrections\/open 2020-01-01/);
});

test('step 4: a correction opened today passes', () => {
  correction(new Date().toISOString().slice(0, 10));
  assert.equal(verify().status, 0);
});

test('step 5: a failing project command fails verify and shows its output', () => {
  put('break', '');
  fails(/project command failed[\s\S]*suite is red/, '--full');
});

test('branch: many findings stay within 60 lines naming rule and file', () => {
  for (let i = 0; i < 70; i++) put(`src/n${i}.py`, '# remark\n');
  const result = verify();
  assert.equal(result.status, 1);
  const lines = result.stdout.trimEnd().split('\n');
  assert.ok(lines.length <= 60, `${lines.length} lines`);
  for (const line of lines.slice(1)) assert.match(line, /^comments\/plain src\/n\d+\.py/);
});

test('trigger CI: the installed workflow runs verify --ci', () => {
  assert.match(readFileSync(join(dir, '.github/workflows/factory.yml'), 'utf8'), /node \.factory\/guard\/verify\.mjs --ci/);
});

test('trigger pre-push: a clean project pushes and a failing one is stopped', () => {
  const remote = mkdtempSync(join(tmpdir(), 'factory-test-'));
  git(remote, 'init', '-q', '--bare');
  const push = (branch) => sh(dir, 'git', 'push', remote, `HEAD:refs/heads/agent/${branch}`);
  const good = push('good');
  assert.equal(good.status, 0, good.stderr);
  put('break', '');
  const bad = push('bad');
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /pre-push: verify failed/);
});

const stop = () => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'verify-gate.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, session_id: 'flow-verify' }), encoding: 'utf8' });

test('trigger Stop and branch: two failed stops block, the third is allowed and marks STATUS: FAILED', () => {
  put('break', '');
  const progress = join(dir, '.wrapup/progress/setup-factory.md');
  for (let i = 0; i < 2; i++) {
    const blocked = stop();
    assert.equal(blocked.status, 2, blocked.stderr);
    assert.match(blocked.stderr, /verify fails/);
  }
  assert.equal(existsSync(progress), false);
  assert.equal(stop().status, 0);
  assert.match(readFileSync(progress, 'utf8'), /STATUS: FAILED/);
});
