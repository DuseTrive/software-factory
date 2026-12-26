import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test from 'node:test';
import { PLUGIN, git, install, locked, node, project, sh } from './helpers.mjs';

const INSTALLER = join(PLUGIN, 'scripts', 'install.mjs');
const dryRun = (dir) => {
  const r = node(dir, INSTALLER, '--project', '.', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const tree = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => {
  const path = join(e.parentPath, e.name);
  return [relative(dir, path), e.isFile() ? readFileSync(path, 'base64') : 'dir'];
}));

test('a dry run on a drifted project changes no byte and names each change', () => {
  const dir = project();
  install(dir);
  writeFileSync(join(dir, '.factory', 'guard', 'map.mjs'), 'old\n');
  unlinkSync(join(dir, 'SECURITY.md'));
  rmSync(join(dir, '.githooks'), { recursive: true });
  git(dir, 'config', '--unset', 'core.hooksPath');
  const before = tree(dir);
  const out = dryRun(dir);
  assert.deepEqual(tree(dir), before);
  assert.match(out, /change \.factory\/guard\/map\.mjs \(\+\d+ -1\)/);
  assert.match(out, /create SECURITY\.md \(\+\d+ -0\)/);
  assert.match(out, /create \.githooks\/pre-commit /);
  assert.match(out, /core\.hooksPath/);
  assert.doesNotMatch(out, /up to date|deny rule/);
});

test('a dry run says up to date straight after an install, line endings aside', () => {
  const dir = project();
  install(dir);
  assert.match(dryRun(dir), /up to date/);
  const hook = join(dir, '.githooks', 'pre-commit');
  writeFileSync(hook, readFileSync(hook, 'utf8').replace(/\n/g, '\r\n'));
  assert.match(dryRun(dir), /up to date/);
});

test('a dry run names the deny rules that would go away or come in, and the ones kept', () => {
  const dir = project();
  install(dir);
  const path = join(dir, '.claude', 'settings.json');
  const settings = JSON.parse(readFileSync(path, 'utf8'));
  settings.permissions.deny = [...settings.permissions.deny.filter((r) => r !== 'Bash(git push -f:*)'), 'Edit(/old/thing)'];
  settings.factoryManaged.deny.push('Edit(/old/thing)');
  writeFileSync(path, JSON.stringify(settings, null, 2));
  const out = dryRun(dir);
  assert.match(out, /deny rule removed: Edit\(\/old\/thing\)/);
  assert.match(out, /deny rule added: Bash\(git push -f:\*\)/);
  delete settings.factoryManaged;
  settings.permissions.deny.push('Bash(gh pr merge:*)');
  writeFileSync(path, JSON.stringify(settings, null, 2));
  assert.match(dryRun(dir), /old rules kept: Bash\(gh pr merge:\*\)/);
});

test('a dry run before any config writes nothing', () => {
  const dir = project();
  unlinkSync(join(dir, '.factory', 'config.json'));
  const before = tree(dir);
  assert.match(dryRun(dir), /create \.factory\/config\.json/);
  assert.deepEqual(tree(dir), before);
});

const SHELLS = {
  // WHY: a git alias runs in git's own sh; "bash" on a Windows PATH may be WSL
  bash: (dir, script) => sh(dir, 'git', '-c', `alias.block=!${script}`, 'block'),
  pwsh: (dir, script) => {
    const file = join(mkdtempSync(join(tmpdir(), 'factory-block-')), 'block.ps1');
    writeFileSync(file, script);
    return sh(dir, 'pwsh', '-NoProfile', '-File', file);
  },
};
const noPwsh = sh(tmpdir(), 'pwsh', '-NoProfile', '-Command', 'exit 0').status !== 0 && 'PowerShell 7 (pwsh) is not installed';
const blocks = () => [...readFileSync(join(PLUGIN, 'skills', 'update', 'SKILL.md'), 'utf8').matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1].replace('<installer>', INSTALLER.replace(/\\/g, '/')));
const PROOFS = '\n## Stack rules\n\nwritten by hand\n';

const lockOf = (dir) => JSON.parse(readFileSync(join(dir, '.factory', 'protected.lock'), 'utf8'));

function olderProject(config) {
  const dir = locked(config);
  assert.equal(node(dir, '.factory/guard/selftest.mjs', '--write').status, config ? 1 : 0);
  const page = join(dir, 'docs', 'factory', 'SELFTEST.md');
  writeFileSync(page, readFileSync(page, 'utf8') + PROOFS);
  git(dir, 'rm', '-q', '.factory/guard/window.mjs');
  const { '.factory/guard/window.mjs': _, ...older } = lockOf(dir);
  writeFileSync(join(dir, '.factory', 'protected.lock'), `${JSON.stringify(older, null, 2)}\n`);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '--no-verify', '-m', 'older factory');
  return dir;
}

const lastLine = (r) => r.stdout.trim().split('\n').pop().trim();
const LATE = {
  'a staged edit': (dir) => {
    writeFileSync(join(dir, 'README.md'), 'late\n');
    git(dir, 'add', 'README.md');
  },
  'an unstaged edit': (dir) => writeFileSync(join(dir, 'README.md'), 'late\n'),
  'a new file': (dir) => writeFileSync(join(dir, 'late.txt'), 'late\n'),
};

for (const [shell, run] of Object.entries(SHELLS)) {
  for (const [what, edit] of Object.entries(LATE)) {
    test(`${shell}: ${what} between the blocks stops the relock`, { skip: shell === 'pwsh' && noPwsh }, () => {
      const dir = olderProject();
      const [first, second] = blocks();
      const tree = lastLine(run(dir, first));
      edit(dir);
      run(dir, second.replace('<tree>', tree));
      assert.ok(!('.factory/guard/window.mjs' in lockOf(dir)));
    });
  }
}

for (const [shell, run] of Object.entries(SHELLS)) {
  const skip = shell === 'pwsh' && noPwsh;

  test(`${shell}: the owner's two blocks stage, show, then lock a new file and keep the proofs`, { skip }, () => {
    const dir = olderProject();
    const [first, second] = blocks();
    const shown = run(dir, first);
    assert.match(shown.stdout, /\+\+\+ b\/\.factory\/guard\/window\.mjs/, shown.stderr);
    assert.ok(!('.factory/guard/window.mjs' in lockOf(dir)));
    const done = run(dir, second.replace('<tree>', lastLine(shown)));
    assert.ok('.factory/guard/window.mjs' in lockOf(dir), done.stdout + done.stderr);
    assert.ok(readFileSync(join(dir, 'docs', 'factory', 'SELFTEST.md'), 'utf8').endsWith(PROOFS));
    assert.equal(node(dir, '.factory/guard/protected.mjs').status, 0);
  });

  test(`${shell}: a dirty worktree stops the first block before it writes or stages`, { skip }, () => {
    const dir = olderProject();
    writeFileSync(join(dir, 'stray.txt'), 'late edit\n');
    run(dir, blocks()[0]);
    assert.ok(!existsSync(join(dir, '.factory', 'guard', 'window.mjs')));
    assert.equal(git(dir, 'diff', '--cached', '--name-only'), '');
  });
}

for (const [shell, run] of Object.entries(SHELLS)) {
  test(`${shell}: the way back after a failed self-test cleans the tree and keeps what was written`, { skip: shell === 'pwsh' && noPwsh }, () => {
    const dir = olderProject({ protected: ['tests/flows/**', 'selftest-scratch/**'] });
    run(dir, blocks()[0]);
    assert.notEqual(git(dir, 'status', '--porcelain'), '');
    const back = readFileSync(join(PLUGIN, 'skills', 'update', 'SKILL.md'), 'utf8').match(/`(git stash push[^`]*)`/)?.[1];
    assert.ok(back, 'the skill gives a way back');
    run(dir, back);
    assert.equal(git(dir, 'status', '--porcelain'), '');
    assert.match(git(dir, 'stash', 'show', '--include-untracked', '--name-only'), /\.factory\/guard\/window\.mjs/);
  });
}

test('a dry run reports a git hook that lost its executable bit', { skip: process.platform === 'win32' && 'Windows has no executable bit' }, () => {
  const dir = project();
  install(dir);
  chmodSync(join(dir, '.githooks', 'pre-commit'), 0o644);
  assert.match(dryRun(dir), /change \.githooks\/pre-commit \(\+0 -0, mode 755\)/);
});
