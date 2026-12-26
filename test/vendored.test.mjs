import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { git, locked, node } from './helpers.mjs';

const SKILL = '.claude/skills/outside';
const NOISY = `// plain comment\n${'const a = 1;\n'.repeat(299)}`;
const FOCUSED = `test.${'only'}('a', () => {});\ntest.${'skip'}('b', () => {});\n`;
const OPTIONS = { source: ['**/*.mjs'] };

const put = (dir, rel, text) => {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
  return rel;
};
const verify = (dir) => node(dir, '.factory/guard/verify.mjs');
const hook = (dir, name, rel) => spawnSync(process.execPath, [`.claude/hooks/${name}.mjs`], { cwd: dir, encoding: 'utf8', input: JSON.stringify({ cwd: dir, tool_input: { file_path: join(dir, rel) } }), env: { ...process.env, FACTORY_ROOT: '' } });

function assertClean(rel, text = NOISY, config = OPTIONS) {
  const dir = locked(config);
  put(dir, rel, text);
  const result = verify(dir);
  assert.equal(result.status, 0, result.stdout);
}

function assertFlagged(rel) {
  const dir = locked(OPTIONS);
  put(dir, rel, NOISY);
  const result = verify(dir);
  assert.equal(result.status, 1, result.stdout);
  assert.ok(result.stdout.includes(`size/file ${rel}`), result.stdout);
  assert.ok(result.stdout.includes(`comments/plain ${rel}`), result.stdout);
  const edit = hook(dir, 'fast-check', rel);
  assert.equal(edit.status, 2, edit.stderr);
}

test('verify gives no size or comment finding for a vendored skill file', () => {
  assertClean(`${SKILL}/lib/big.mjs`);
});

test('the built-in exemption holds when the config has its own exclude list', () => {
  assertClean(`${SKILL}/big.mjs`, NOISY, { ...OPTIONS, exclude: ['docs/**'] });
});

test('a focused or skipped test in a vendored skill is not the project\'s', () => {
  assertClean(`${SKILL}/test/a.test.mjs`, FOCUSED, {});
});

test('the edit hook passes a vendored skill file', () => {
  const dir = locked(OPTIONS);
  const result = hook(dir, 'fast-check', put(dir, `${SKILL}/big.mjs`, NOISY));
  assert.equal(result.status, 0, result.stderr);
});

test('the edit hook does not run the project file check on a vendored skill file', () => {
  const dir = locked({ ...OPTIONS, commands: { fileCheck: [process.execPath, '-e', 'process.exit(1)'] } });
  const result = hook(dir, 'fast-check', put(dir, `${SKILL}/small.mjs`, 'export const a = 1;\n'));
  assert.equal(result.status, 0, result.stderr);
});

test('the size and comment check skips a vendored skill file named directly', () => {
  const dir = locked(OPTIONS);
  const rel = put(dir, `${SKILL}/big.mjs`, NOISY);
  const result = node(dir, '.factory/guard/checks.mjs', '--files', rel);
  assert.equal(result.status, 0, result.stdout);
});

test('the map does not list a vendored skill file', () => {
  const dir = locked(OPTIONS);
  put(dir, `${SKILL}/helper.mjs`, 'export const a = 1;\n');
  put(dir, 'src/own.mjs', 'export const b = 1;\n');
  assert.equal(node(dir, '.factory/guard/map.mjs').status, 0);
  const map = readFileSync(join(dir, 'docs/map/PROJECT_MAP.md'), 'utf8');
  assert.ok(map.includes('own.mjs'), map);
  assert.ok(!map.includes('helper.mjs'), map);
});

for (const rel of ['.claude/hooks/big.mjs', 'src/.claude/skills/outside/big.mjs', '.claude/skillsx/outside/big.mjs', '.claude/skills/big.mjs']) {
  test(`${rel} is still checked`, () => assertFlagged(rel));
}

const lockedSkill = () => {
  const dir = locked({ ...OPTIONS, protected: [`${SKILL}/**`] });
  const rel = put(dir, `${SKILL}/pinned.mjs`, 'export const a = 1;\n');
  git(dir, 'add', '.');
  return { dir, rel };
};

test('a locked path inside a vendored skill is still hashed against the lock', () => {
  const { dir, rel } = lockedSkill();
  const result = verify(dir);
  assert.equal(result.status, 1, result.stdout);
  assert.ok(result.stdout.includes(`protected/lock ${rel}: added`), result.stdout);
});

test('an edit to a locked path inside a vendored skill is still blocked', () => {
  const { dir, rel } = lockedSkill();
  const result = hook(dir, 'guard-files', rel);
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes('locked path'), result.stderr);
});
