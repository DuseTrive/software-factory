import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PLUGIN, git, install, locked, node, project } from './helpers.mjs';

const { copyScanned, treeOf } = await import(pathToFileURL(join(PLUGIN, 'scripts', 'scantree.mjs')));

const temp = () => mkdtempSync(join(tmpdir(), 'factory-checks-'));
const write = (dir, file) => {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), `${file}\n`);
};
const link = (target, path) => symlinkSync(target, path, 'junction');

function linkedClone() {
  const clone = temp();
  const outside = temp();
  write(clone, 'plain/file.txt');
  write(outside, 'sub/secret.txt');
  link(outside, join(clone, 'linked'));
  return clone;
}

const LINKED = {
  'a path that is itself a link': { path: 'linked' },
  'a path behind a link': { path: 'linked/sub' },
  'a scan path that is itself a link': { scanPaths: ['plain', 'linked'] },
  'a scan path behind a link': { scanPaths: ['plain', 'linked/sub'] },
};

for (const [what, t] of Object.entries(LINKED)) {
  test(`the scan hash refuses ${what} and names it`, () => {
    const clone = linkedClone();
    assert.throws(() => treeOf(t, clone), /linked/);
  });
}

test('the scan hash accepts an ordinary target, also in a clone reached through a link', () => {
  const clone = linkedClone();
  const via = join(temp(), 'via');
  link(clone, via);
  const t = { path: 'plain' };
  assert.match(treeOf(t, clone), /^[0-9a-f]{40}$/);
  assert.equal(treeOf(t, via), treeOf(t, clone));
});

test('refusing leftover files says they may be from the previous version and nothing was copied', () => {
  const from = temp();
  const to = temp();
  write(from, 'SKILL.md');
  write(to, 'old.md');
  assert.throws(() => copyScanned(from, to), (e) => {
    assert.match(e.message, /old\.md/);
    assert.match(e.message, /previous version/i);
    assert.match(e.message, /nothing (was|has been) copied/i);
    return true;
  });
  assert.ok(!existsSync(join(to, 'SKILL.md')));
});

const noModes = process.platform === 'win32' && 'Windows has no file mode bits';

function dryRunAt(mode) {
  const dir = project();
  install(dir);
  chmodSync(join(dir, '.githooks', 'pre-commit'), mode);
  const r = node(dir, join(PLUGIN, 'scripts', 'install.mjs'), '--project', '.', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test('a dry run reports a git hook that everyone can write', { skip: noModes }, () => {
  assert.match(dryRunAt(0o777), /change \.githooks\/pre-commit /);
});

for (const mode of [0o755, 0o775]) {
  test(`a dry run accepts a git hook with mode ${mode.toString(8)}`, { skip: noModes }, () => {
    assert.match(dryRunAt(mode), /up to date/);
  });
}

function cut(dir, branch, lines) {
  git(dir, 'checkout', '-q', '-b', branch);
  writeFileSync(join(dir, 'src', `${branch.replace(/\W/g, '_')}.py`), 'x = 1\n'.repeat(lines));
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '--no-verify', '-m', branch);
}

function phases() {
  const dir = locked({ limits: { diffLines: 10 } });
  git(dir, 'branch', '-f', 'main', 'HEAD');
  cut(dir, 'p0', 20);
  cut(dir, 'p1', 20);
  cut(dir, 'agent/t1', 3);
  return dir;
}

function assertAgainstP1(dir, base) {
  const r = node(dir, '.factory/guard/review-size.mjs', '--base', base);
  assert.match(r.stdout, /^review-size: 3 changed lines /, r.stdout + r.stderr);
}

function remoteOnly(dir) {
  git(dir, 'update-ref', 'refs/remotes/origin/p1', 'refs/heads/p1');
  git(dir, 'branch', '-q', '-D', 'p1');
}

test('a given base name means the branch, not a tag of that name', () => {
  const dir = phases();
  git(dir, 'tag', 'p1', 'main');
  assertAgainstP1(dir, 'p1');
});

test('a given base name with no local branch means the remote branch', () => {
  const dir = phases();
  remoteOnly(dir);
  assertAgainstP1(dir, 'p1');
});

test('a given base name with no local branch means the remote branch, not a tag', () => {
  const dir = phases();
  remoteOnly(dir);
  git(dir, 'tag', 'p1', 'main');
  assertAgainstP1(dir, 'p1');
});

test('a remote name, a full ref and a commit hash still work as the base', () => {
  const dir = phases();
  git(dir, 'update-ref', 'refs/remotes/origin/p1', 'refs/heads/p1');
  const hash = git(dir, 'rev-parse', 'refs/heads/p1');
  git(dir, 'tag', 'p1', 'main');
  for (const base of ['origin/p1', 'refs/heads/p1', 'refs/remotes/origin/p1', hash]) assertAgainstP1(dir, base);
});

const DECOYS = { 'a remote branch': 'refs/remotes/origin/origin/p1', 'a local branch': 'refs/heads/origin/p1' };

for (const [what, ref] of Object.entries(DECOYS)) {
  test(`origin/p1 as the base means the remote ref, not ${what} literally named origin/p1`, () => {
    const dir = phases();
    git(dir, 'update-ref', 'refs/remotes/origin/p1', 'refs/heads/p1');
    git(dir, 'update-ref', ref, 'HEAD');
    assertAgainstP1(dir, 'origin/p1');
  });
}

test('HEAD as the base means HEAD, not the remote default branch', () => {
  const dir = phases();
  git(dir, 'update-ref', 'refs/remotes/origin/HEAD', 'refs/heads/p0');
  const r = node(dir, '.factory/guard/review-size.mjs', '--base', 'HEAD');
  assert.match(r.stdout, /^review-size: 0 changed lines /, r.stdout + r.stderr);
});

test('the update skill asks for a feature branch before the first block to run', () => {
  const skill = readFileSync(join(PLUGIN, 'skills', 'update', 'SKILL.md'), 'utf8');
  const section = skill.slice(skill.indexOf('\n## 2.'));
  assert.match(section.slice(0, section.indexOf('```')), /feature branch/i);
});
