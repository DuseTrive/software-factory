import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { install, locked, project } from './helpers.mjs';

const guard = (dir, file_path) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-files.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_input: { file_path } }), encoding: 'utf8' }).status;
const denyOf = (dir) => JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8')).permissions.deny;

test('the small core is blocked and the freed paths are writable', () => {
  const dir = locked();
  for (const f of ['docs/factory/03-flows.md', 'docs/factory/04-security.md', 'docs/factory/05-guardrails.md', '.githooks/pre-commit', '.claude/settings.json', '.claude/agents/reviewer.md', 'docs/factory/SELFTEST.md']) assert.equal(guard(dir, join(dir, f)), 2, f);
  for (const f of ['docs/factory/02-stack.md', 'docs/factory/01-brief.md', 'docs/factory/06-testing.md', 'CLAUDE.md']) assert.equal(guard(dir, join(dir, f)), 0, f);
});

test('install denies the core and no freed path', () => {
  const dir = project();
  install(dir);
  const deny = denyOf(dir);
  assert.ok(deny.includes('Write(/docs/factory/04-security.md)'));
  assert.ok(deny.includes('Edit(/.claude/agents/**)') && deny.includes('Write(/docs/factory/SELFTEST.md)'));
  assert.ok(!deny.some((r) => /CLAUDE\.md|02-stack|01-brief|06-testing|docs\/factory\/\*\*/.test(r)));
});

test('install --retire-old removes the old deny rules for freed paths and a second install changes nothing', () => {
  const dir = project();
  mkdirSync(join(dir, '.claude'));
  const old = ['CLAUDE.md', 'docs/factory/01-brief.md', 'docs/factory/02-stack.md', 'docs/factory/06-testing.md'].flatMap((g) => [`Edit(/${g})`, `Write(/${g})`]);
  writeFileSync(join(dir, '.claude', 'settings.json'), JSON.stringify({ permissions: { deny: [...old, 'Bash(curl:*)'] } }));
  install(dir, { retireOld: true });
  const first = readFileSync(join(dir, '.claude', 'settings.json'), 'utf8');
  const deny = denyOf(dir);
  for (const r of old) assert.ok(!deny.includes(r), r);
  assert.ok(deny.includes('Bash(curl:*)'));
  install(dir);
  assert.equal(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'), first);
});
