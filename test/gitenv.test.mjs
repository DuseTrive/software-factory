import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const { run } = await import(pathToFileURL(join(import.meta.dirname, '..', 'plugins', 'factory', 'templates', 'guard', 'config.mjs')));

test('a project command does not inherit the git hook environment', () => {
  const decoy = mkdtempSync(join(tmpdir(), 'factory decoy '));
  const probe = [process.execPath, '-e', 'process.stdout.write(String(process.env.GIT_DIR) + "|" + process.env.KEEP)'];
  process.env.GIT_DIR = decoy;
  try {
    assert.equal(run(probe, { env: { KEEP: 'yes' } }).output, 'undefined|yes');
  } finally {
    delete process.env.GIT_DIR;
  }
});

const { locked } = await import(pathToFileURL(join(import.meta.dirname, 'helpers.mjs')));

test('gh pr merge asks the owner each time instead of being denied or silently allowed', async () => {
  const { spawnSync } = await import('node:child_process');
  const { readFileSync } = await import('node:fs');
  const dir = locked();
  const perms = JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8')).permissions;
  assert.ok(perms.ask.includes('Bash(gh pr merge:*)'));
  assert.ok(!perms.deny.some((d) => d.includes('gh pr merge')));
  const bash = (command) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-bash.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_input: { command } }), encoding: 'utf8' }).status;
  assert.equal(bash('gh pr merge 5 --merge'), 0);
  assert.equal(bash('node .factory/guard/ship.mjs'), 2);
});

test('the test helpers never write into the repository a git hook points at', async () => {
  const { execFileSync, spawnSync } = await import('node:child_process');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const decoy = mkdtempSync(join(tmpdir(), 'factory decoy '));
  execFileSync('git', ['init', '-q'], { cwd: decoy, env });
  const code = `const { project } = await import(${JSON.stringify(String(pathToFileURL(join(import.meta.dirname, 'helpers.mjs'))))}); project();`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...env, GIT_DIR: join(decoy, '.git') }, encoding: 'utf8' });
  assert.equal(spawnSync('git', ['config', '--local', '--get', 'user.name'], { cwd: decoy, env, encoding: 'utf8' }).stdout, '');
  assert.equal(child.status, 0, child.stderr);
});
