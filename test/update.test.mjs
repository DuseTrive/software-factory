import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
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

test('the commands the update skill hands the owner lock a file the installer creates', () => {
  const dir = locked();
  git(dir, 'rm', '-q', '.factory/guard/window.mjs');
  git(dir, 'commit', '-q', '--no-verify', '-m', 'older factory');
  const skill = readFileSync(join(PLUGIN, 'skills', 'update', 'SKILL.md'), 'utf8');
  const lines = skill.match(/```sh\n([\s\S]*?)```/)[1].trim().split('\n');
  for (const line of lines) {
    const [program, ...args] = line.replace(/ &&$/, '').split(' ').map((a) => a.replace('"<installer>"', INSTALLER));
    const r = program === 'node' ? node(dir, ...args) : sh(dir, program, ...args);
    assert.equal(r.status, 0, `${line}\n${r.stdout}${r.stderr}`);
  }
  assert.ok('.factory/guard/window.mjs' in JSON.parse(readFileSync(join(dir, '.factory', 'protected.lock'), 'utf8')));
  assert.equal(node(dir, '.factory/guard/protected.mjs').status, 0);
});
