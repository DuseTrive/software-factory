import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { install, project } from './helpers.mjs';

const read = (dir) => JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'));
const seed = (settings) => {
  const dir = project();
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'settings.json'), JSON.stringify(settings));
  return dir;
};

test('install records the deny rules it writes under factoryManaged', () => {
  const dir = project();
  install(dir);
  const s = read(dir);
  assert.deepEqual(s.factoryManaged.deny.filter((r) => r.startsWith('Edit(')).includes('Edit(/.claude/agents/**)'), true);
  for (const r of s.factoryManaged.deny) assert.ok(s.permissions.deny.includes(r), r);
});

test('an owner rule for a freed path survives, historical ones go with --retire-old on first run only', () => {
  const dir = seed({ permissions: { deny: ['Edit(/docs/factory/02-stack.md)', 'Bash(gh pr merge:*)', 'Edit(/src/**)'] } });
  install(dir, { retireOld: true });
  let deny = read(dir).permissions.deny;
  assert.ok(!deny.includes('Edit(/docs/factory/02-stack.md)') && !deny.includes('Bash(gh pr merge:*)'));
  assert.ok(deny.includes('Edit(/src/**)'));
  const owner = read(dir);
  owner.permissions.deny.push('Edit(/docs/factory/02-stack.md)', 'Bash(gh pr merge:*)');
  writeFileSync(join(dir, '.claude', 'settings.json'), JSON.stringify(owner));
  install(dir);
  deny = read(dir).permissions.deny;
  assert.ok(deny.includes('Edit(/docs/factory/02-stack.md)') && deny.includes('Bash(gh pr merge:*)'));
});

test('a managed rule the new list drops is removed, others stay, second install is stable', () => {
  const dir = seed({ permissions: { deny: ['Edit(/old/thing)', 'Edit(/mine)'] }, factoryManaged: { deny: ['Edit(/old/thing)'] } });
  install(dir);
  const deny = read(dir).permissions.deny;
  assert.ok(!deny.includes('Edit(/old/thing)') && deny.includes('Edit(/mine)'));
  assert.ok(!read(dir).factoryManaged.deny.includes('Edit(/old/thing)'));
  const first = readFileSync(join(dir, '.claude', 'settings.json'), 'utf8');
  install(dir);
  assert.equal(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'), first);
});

test('install asks before unlock and a second install changes nothing', () => {
  const dir = project();
  install(dir);
  assert.ok(read(dir).permissions.ask.includes('Bash(node .factory/guard/unlock.mjs:*)'));
  const first = readFileSync(join(dir, '.claude', 'settings.json'), 'utf8');
  install(dir);
  assert.equal(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'), first);
});
