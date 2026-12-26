import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, locked, node } from './helpers.mjs';

function commit(dir, name, lines) {
  writeFileSync(join(dir, 'src', `${name}.py`), 'x = 1\n'.repeat(lines));
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '--no-verify', '-m', name);
}

function cut(dir, branch, lines) {
  git(dir, 'checkout', '-q', '-b', branch);
  commit(dir, branch.replace(/\W/g, '_'), lines);
}

function phases(config) {
  const dir = locked({ limits: { diffLines: 10 }, ...config });
  git(dir, 'branch', '-f', 'main', 'HEAD');
  cut(dir, 'p0', 20);
  cut(dir, 'p1', 20);
  cut(dir, 'agent/t1', 3);
  return dir;
}

const size = (dir, ...args) => node(dir, '.factory/guard/review-size.mjs', ...args).stdout;

test('a task branch is measured against its nearest integration branch', () => {
  const dir = phases({ integrationBranches: ['p*'] });
  assert.match(size(dir), /3 changed lines .* against p1,/);
  assert.match(size(dir, '--base', 'main'), /43 changed lines .* against main,/);
  git(dir, 'update-ref', 'refs/remotes/origin/p1', 'p1');
  git(dir, 'branch', '-q', '-D', 'p1');
  assert.match(size(dir), /3 changed lines .* against origin\/p1,/);
});

test('without the list nothing changes', () => {
  assert.match(size(phases()), /43 changed lines .* against main,/);
});

test('an integration branch is measured against the base branch, and a tie goes to it', () => {
  const dir = phases({ integrationBranches: ['p*'] });
  git(dir, 'checkout', '-q', 'p1');
  assert.match(size(dir), /40 changed lines .* against main,/);
  git(dir, 'checkout', '-q', '-b', 'agent/t2', 'main');
  git(dir, 'branch', '-q', 'p2', 'main');
  commit(dir, 't2', 4);
  assert.match(size(dir), /4 changed lines .* against main,/);
});

test('a broad glob never takes the current branch, its remote copy or a detached checkout as base', () => {
  const dir = phases({ integrationBranches: ['**'] });
  git(dir, 'branch', '-q', '-D', 'p0', 'p1', 'setup/factory');
  git(dir, 'update-ref', 'refs/remotes/origin/agent/t1', 'HEAD');
  assert.match(size(dir), /43 changed lines .* against main,/);
  git(dir, 'branch', '-q', 'copy', 'HEAD');
  git(dir, 'checkout', '-q', '--detach');
  assert.match(size(dir), /43 changed lines .* against main,/);
});

test('a tag named like the base or the phase branch is not used in the diff', () => {
  const dir = phases({ integrationBranches: ['p0', 'p1'] });
  git(dir, 'tag', 'p1', 'main');
  assert.match(size(dir), /3 changed lines .* against p1,/);
  git(dir, 'checkout', '-q', 'p0');
  git(dir, 'tag', 'main', 'HEAD');
  assert.match(size(dir), /20 changed lines .* against main,/);
});
