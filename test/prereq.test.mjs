import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory', 'scripts', 'tools.mjs');
const { MANIFEST, scanTargets } = await import(pathToFileURL(SCRIPT));

function prereq(list) {
  const dir = mkdtempSync(join(tmpdir(), 'factory prereq '));
  mkdirSync(join(dir, '.factory'));
  if (list) writeFileSync(join(dir, '.factory', 'config.json'), JSON.stringify({ prerequisites: list }));
  const r = spawnSync(process.execPath, [SCRIPT, 'prereq', '--project', dir], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout };
}

test('scanPaths limits the scan to those folders, and is absent by default', () => {
  assert.deepEqual(scanTargets({ path: 'skills/x' }, '/r'), [join('/r', 'skills/x')]);
  assert.deepEqual(scanTargets({}, '/r'), ['/r']);
  assert.deepEqual(scanTargets({ scanPaths: ['a', 'b/c'] }, '/r'), [join('/r', 'a'), join('/r', 'b/c')]);
  for (const t of MANIFEST.tools) if (t.scanPaths) assert.ok(Array.isArray(t.scanPaths) && t.scanPaths.length, t.name);
});

test('prereq prints OK for a present program and exits 0', () => {
  const r = prereq([{ name: 'node', check: ['node', '--version'], install: 'get node' }]);
  assert.equal(r.code, 0);
  assert.match(r.out, /OK node/);
});

test('prereq prints NEEDED with the install text for a missing program and exits 1', () => {
  const r = prereq([{ name: 'ok', check: ['node', '--version'], install: 'x' }, { name: 'ghost', check: ['no-such-program-xyz'], install: 'brew install ghost' }]);
  assert.equal(r.code, 1);
  assert.match(r.out, /OK ok/);
  assert.match(r.out, /NEEDED ghost.*brew install ghost/);
});

test('a check is an argument list, never a shell string', () => {
  const r = prereq([{ name: 's', check: 'node --version', install: 'use a list' }, { name: 'e', check: [], install: 'use a list' }]);
  assert.equal(r.code, 1);
  assert.equal((r.out.match(/NEEDED/g) ?? []).length, 2);
});

test('no prerequisites means nothing to do', () => {
  assert.equal(prereq(null).code, 0);
  assert.equal(prereq([]).code, 0);
});
