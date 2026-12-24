import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { install, node, PLUGIN, project } from './helpers.mjs';

const read = (dir) => JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'));
const seed = (settings, config) => {
  const dir = project(config);
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'settings.json'), JSON.stringify(settings));
  return dir;
};
const OLD = ['Bash(gh pr merge:*)', 'Edit(/docs/factory/02-stack.md)'];

test('ask rules cover Bash and PowerShell and stay idempotent', () => {
  const dir = project();
  install(dir);
  const { ask } = read(dir).permissions;
  for (const t of ['Bash', 'PowerShell']) for (const c of ['gh pr merge:*', 'node .factory/guard/unlock.mjs:*', 'node .factory\\guard\\unlock.mjs:*']) assert.ok(ask.includes(`${t}(${c})`), `${t} ${c}`);
  const first = readFileSync(join(dir, '.claude', 'settings.json'), 'utf8');
  install(dir);
  assert.equal(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'), first);
});

test('first install keeps historical rules and lists them', () => {
  const dir = seed({ permissions: { deny: [...OLD, 'Edit(/mine)'] } });
  const result = install(dir);
  const deny = read(dir).permissions.deny;
  for (const r of [...OLD, 'Edit(/mine)']) assert.ok(deny.includes(r), r);
  assert.deepEqual(result.kept.sort(), [...OLD].sort());
  assert.deepEqual(result.retired, []);
  install(dir);
  for (const r of OLD) assert.ok(read(dir).permissions.deny.includes(r), r);
});

test('--retire-old drops the historical rules and says which', () => {
  const dir = seed({ permissions: { deny: [...OLD, 'Edit(/mine)'] } });
  const result = install(dir, { retireOld: true });
  const deny = read(dir).permissions.deny;
  for (const r of OLD) assert.ok(!deny.includes(r), r);
  assert.ok(deny.includes('Edit(/mine)'));
  assert.deepEqual(result.retired.sort(), [...OLD].sort());
});

test('cli output names kept rules, the flag, and the unlock note', () => {
  const dir = seed({ permissions: { deny: OLD } });
  const script = join(PLUGIN, 'scripts', 'install.mjs');
  const out = node(dir, script, '--project', dir).stdout;
  assert.match(out, /old rules kept: .*Bash\(gh pr merge:\*\)/);
  assert.match(out, /--retire-old/);
  assert.match(out, /An unlock window lifts the hooks' blocks only; the settings deny rules on locked paths still apply to Edit and Write during the window\./);
  assert.doesNotMatch(out, /remove them/);
  const out2 = node(dir, script, '--project', dir, '--retire-old').stdout;
  assert.match(out2, /old rules retired: .*Bash\(gh pr merge:\*\)/);
});

test('lock skill states the real window behaviour', () => {
  const skill = readFileSync(join(PLUGIN, 'skills', 'lock', 'SKILL.md'), 'utf8');
  const intro = skill.split('## 0.')[0];
  assert.match(intro, /unlock window/);
  assert.match(intro, /03-flows\.md/);
  assert.match(intro, /\/factory:change/);
  for (const fact of [/--all/, /120/, /config\.json/]) assert.match(intro, fact);
  assert.doesNotMatch(skill, /machinery stays locked|window stays open 30 minutes/);
  assert.match(skill, /deny rules[^.]*still apply to Edit and Write/);
});

test('a rule that is added back is never announced as kept or retired', () => {
  const stays = 'Edit(/CLAUDE.md)';
  const dir = seed({ permissions: { deny: [stays, ...OLD] } }, { protected: ['CLAUDE.md'] });
  assert.ok(!install(dir).kept.includes(stays));
  const result = install(dir, { retireOld: true });
  assert.deepEqual(result.retired.sort(), [...OLD].sort());
  assert.ok(read(dir).permissions.deny.includes(stays));
});

test('a second run with --retire-old removes the rule the first run announced', () => {
  const dir = seed({ permissions: { deny: OLD } });
  assert.ok(install(dir).kept.includes(OLD[1]));
  assert.ok(install(dir, { retireOld: true }).retired.includes(OLD[1]));
  assert.ok(!read(dir).permissions.deny.includes(OLD[1]));
});

test('a managed rule that a newer version drops is printed', () => {
  const dir = seed({ permissions: { deny: ['Edit(/old/thing)'] }, factoryManaged: { deny: ['Edit(/old/thing)'] } });
  const out = node(dir, join(PLUGIN, 'scripts', 'install.mjs'), '--project', dir).stdout;
  assert.match(out, /old rules retired: Edit\(\/old\/thing\)/);
});
