import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory', 'scripts', 'tools.mjs');
const { MANIFEST, scanTargets, treeOf } = await import(pathToFileURL(SCRIPT));

function prereq(list, ...flags) {
  const dir = mkdtempSync(join(tmpdir(), 'factory prereq '));
  mkdirSync(join(dir, '.factory'));
  if (list) writeFileSync(join(dir, '.factory', 'config.json'), JSON.stringify({ prerequisites: list }));
  const r = spawnSync(process.execPath, [SCRIPT, 'prereq', '--project', dir, ...flags], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout, dir };
}

test('scanPaths limits the scan to those folders, and is absent by default', () => {
  assert.deepEqual(scanTargets({ path: 'skills/x' }, '/r'), [join('/r', 'skills/x')]);
  assert.deepEqual(scanTargets({}, '/r'), ['/r']);
  assert.deepEqual(scanTargets({ scanPaths: ['a', 'b/c'] }, '/r'), [join('/r', 'a'), join('/r', 'b/c')]);
  for (const t of MANIFEST.tools) if (t.scanPaths) assert.ok(Array.isArray(t.scanPaths) && t.scanPaths.length, t.name);
});

test('prereq prints OK for a present program and exits 0', () => {
  const r = prereq([{ name: 'node', check: ['node', '--version'], install: 'get node' }], '--run');
  assert.equal(r.code, 0);
  assert.match(r.out, /OK node/);
});

test('prereq prints NEEDED with the install text for a missing program and exits 1', () => {
  const r = prereq([{ name: 'ok', check: ['node', '--version'], install: 'x' }, { name: 'ghost', check: ['no-such-program-xyz'], install: 'brew install ghost' }], '--run');
  assert.equal(r.code, 1);
  assert.match(r.out, /OK ok/);
  assert.match(r.out, /NEEDED ghost.*brew install ghost/);
});

test('a check is an argument list, never a shell string', () => {
  const r = prereq([{ name: 's', check: 'node --version', install: 'use a list' }, { name: 'e', check: [], install: 'use a list' }], '--run');
  assert.equal(r.code, 1);
  assert.equal((r.out.match(/NEEDED/g) ?? []).length, 2);
});

test('no prerequisites means nothing to do', () => {
  assert.equal(prereq(null).code, 0);
  assert.equal(prereq([]).code, 0);
});

test('the scan key changes when scanPaths changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory key '));
  for (const a of [['init', '-q'], ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'x']]) execFileSync('git', a, { cwd: dir });
  const whole = treeOf({}, dir);
  const some = treeOf({ scanPaths: ['a'] }, dir);
  assert.notEqual(whole, some);
  assert.notEqual(some, treeOf({ scanPaths: ['b'] }, dir));
  assert.equal(some, treeOf({ scanPaths: ['a'] }, dir));
});

test('by default nothing is run, and --run runs the checks', () => {
  const marker = (dir) => join(dir, 'marker');
  const check = (dir) => ['node', '-e', `require('fs').writeFileSync(${JSON.stringify(marker(dir))}, 'x')`];
  const dir = mkdtempSync(join(tmpdir(), 'factory marker '));
  const list = [{ name: 'm', check: check(dir), install: 'i' }];
  mkdirSync(join(dir, '.factory'));
  writeFileSync(join(dir, '.factory', 'config.json'), JSON.stringify({ prerequisites: list }));
  const go = (...f) => spawnSync(process.execPath, [SCRIPT, 'prereq', '--project', dir, ...f], { encoding: 'utf8' });
  const listed = go();
  assert.equal(listed.status, 0);
  assert.match(listed.stdout, /would run \["node"/);
  assert.equal(existsSync(marker(dir)), false);
  assert.equal(go('--run').status, 0);
  assert.equal(existsSync(marker(dir)), true);
});

test('a program with a path separator is rejected, even with --run', () => {
  for (const bad of ['./x', 'a/b', 'a\\b', '..']) {
    const r = prereq([{ name: 'p', check: [bad], install: 'i' }], '--run');
    assert.equal(r.code, 1, bad);
    assert.match(r.out, /NEEDED p: check rejected \(program must be a bare name\)/);
  }
});

test('control characters are stripped and text is capped at 200', () => {
  const r = prereq([{ name: 'n\u001b[31m\nx', check: ['no-such-program-xyz'], install: `a\r\nFAKE OK line${'z'.repeat(500)}` }], '--run');
  assert.doesNotMatch(r.out, /\u001b|\r/);
  assert.equal(r.out.split('\n').filter((l) => l.startsWith('NEEDED')).length, 1);
  assert.match(r.out, /install \(from project config, untrusted\): a {2}FAKE OK/);
  assert.ok(r.out.split('\n')[0].length < 450);
});
