import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory', 'scripts', 'tools.mjs');
const { MANIFEST, scanTargets, treeOf } = await import(pathToFileURL(SCRIPT));

const hashOf = (list) => createHash('sha256').update(JSON.stringify(list.map((p) => p.check))).digest('hex').slice(0, 8);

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
  const list = [{ name: 'node', check: ['node', '--version'], install: 'get node' }];
  const r = prereq(list, '--run', hashOf(list));
  assert.equal(r.code, 0);
  assert.match(r.out, /OK node/);
});

test('prereq prints NEEDED with the install text for a missing program and exits 1', () => {
  const list = [{ name: 'ok', check: ['node', '--version'], install: 'x' }, { name: 'ghost', check: ['no-such-program-xyz'], install: 'brew install ghost' }];
  const r = prereq(list, '--run', hashOf(list));
  assert.equal(r.code, 1);
  assert.match(r.out, /OK ok/);
  assert.match(r.out, /NEEDED ghost.*brew install ghost/);
});

test('a check is an argument list, never a shell string', () => {
  const list = [{ name: 's', check: 'node --version', install: 'use a list' }, { name: 'e', check: [], install: 'use a list' }];
  const r = prereq(list, '--run', hashOf(list));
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
  assert.match(listed.stdout, /list hash: [0-9a-f]{8}/);
  assert.equal(go('--run').status, 1);
  assert.equal(go('--run', '00000000').status, 1);
  assert.equal(existsSync(marker(dir)), false);
  assert.equal(go('--run', hashOf(list)).status, 0);
  assert.equal(existsSync(marker(dir)), true);
});

test('a program with a path separator is rejected, even with --run', () => {
  for (const bad of ['./x', 'a/b', 'a\\b', '..']) {
    const list = [{ name: 'p', check: [bad], install: 'i' }];
    const r = prereq(list, '--run', hashOf(list));
    assert.equal(r.code, 1, bad);
    assert.match(r.out, /NEEDED p: check rejected \(program must be a bare name\)/);
  }
});

test('control characters are stripped and text is capped at 200', () => {
  const list = [{ name: 'n\u001b[31m\nx', check: ['no-such-program-xyz'], install: `a\r\nFAKE OK line${'z'.repeat(500)}` }];
  const r = prereq(list, '--run', hashOf(list));
  assert.doesNotMatch(r.out, /\u001b|\r/);
  assert.equal(r.out.split('\n').filter((l) => l.startsWith('NEEDED')).length, 1);
  assert.match(r.out, /install \(from project config, untrusted\): a {2}FAKE OK/);
  assert.ok(r.out.split('\n')[0].length < 450);
});

test('an argument with a control character or over 200 chars is refused and never run', () => {
  for (const arg of ['a\u001bb', 'a\nb', 'a\u2028b', 'z'.repeat(201)]) {
    const list = [{ name: 'w', check: ['node', arg], install: 'i' }];
    for (const flags of [[], ['--run', hashOf(list)]]) {
      const r = prereq(list, ...flags);
      assert.equal(r.code, 1);
      assert.match(r.out, /NEEDED w: check rejected \(argument not displayable in full\)/);
    }
  }
});
