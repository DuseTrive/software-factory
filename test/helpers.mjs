import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

export const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory');
export const { install, mergeClaudeMd, mergeSettings } = await import(pathToFileURL(join(PLUGIN, 'scripts', 'install.mjs')));

export const sh = (cwd, program, ...args) => spawnSync(program, args, { cwd, encoding: 'utf8', env: { ...process.env, FACTORY_OWNER_COMMIT: '1', FACTORY_ROOT: '' } });
export const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
export const node = (cwd, ...args) => sh(cwd, process.execPath, ...args);

export function project(config = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-test-'));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'tester@example.invalid');
  git(dir, 'config', 'user.name', 'Tester');
  writeFileSync(join(dir, 'README.md'), '# sample\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'first');
  git(dir, 'checkout', '-q', '-b', 'setup/factory');
  mkdirSync(join(dir, '.factory'), { recursive: true });
  writeFileSync(join(dir, '.factory', 'config.json'), JSON.stringify({ owner: 'Tester', source: ['src/**'], protected: ['tests/flows/**'], privateTerms: ['acmewidget'], ...config }));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'main.py'), 'def run():\n    return 1\n');
  return dir;
}

export function locked(config) {
  const dir = project(config);
  install(dir);
  assert.equal(node(dir, '.factory/guard/map.mjs').status, 0);
  git(dir, 'add', '.');
  assert.equal(node(dir, '.factory/guard/protected.mjs', '--relock').status, 0);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '--no-verify', '-m', 'factory');
  return dir;
}
