import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { install, project } from './helpers.mjs';

const settingsOf = (dir) => JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'));

test('install --retire-old removes only the retired merge deny and stays repeatable', () => {
  const dir = project();
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'settings.json'), JSON.stringify({ permissions: { deny: ['Bash(gh pr merge:*)', 'Bash(curl:*)'] } }));
  install(dir, { retireOld: true });
  const first = readFileSync(join(dir, '.claude', 'settings.json'), 'utf8');
  const { deny, ask } = settingsOf(dir).permissions;
  assert.ok(!deny.includes('Bash(gh pr merge:*)'));
  assert.ok(deny.includes('Bash(curl:*)'));
  assert.ok(ask.includes('Bash(gh pr merge:*)'));
  install(dir);
  assert.equal(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'), first);
});

test('install creates .gitattributes when missing and leaves an existing one alone', () => {
  const dir = project();
  install(dir);
  assert.equal(readFileSync(join(dir, '.gitattributes'), 'utf8'), '* text=auto eol=lf\n');
  const other = project();
  writeFileSync(join(other, '.gitattributes'), '*.png binary\n');
  install(other);
  assert.equal(readFileSync(join(other, '.gitattributes'), 'utf8'), '*.png binary\n');
});
