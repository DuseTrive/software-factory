import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { install, project } from './helpers.mjs';

const plugin = join(import.meta.dirname, '..', 'plugins', 'factory');
const FLOWS = [
  '# Flows', '',
  '## Place an order', 'Trigger: customer clicks buy', 'Steps: 1', '',
  '## Shared steps', 'Steps used by more than one flow.', '',
  '## Cancel an order', 'Trigger: customer clicks cancel', 'Steps: 1', '',
  '## Flow tests', 'One per flow.', '',
].join('\n');

test('only a ## section with a Trigger line is a flow, in the plan seed and in the map', () => {
  const dir = project();
  mkdirSync(join(dir, 'docs', 'factory'), { recursive: true });
  writeFileSync(join(dir, 'docs', 'factory', '03-flows.md'), FLOWS);
  const seed = spawnSync(process.execPath, [join(plugin, 'scripts', 'progress.mjs'), 'seed', '--project', dir], { encoding: 'utf8' });
  assert.equal(seed.status, 0, seed.stderr);
  const plan = readFileSync(join(dir, 'docs', 'progress', 'PLAN.md'), 'utf8');
  assert.match(plan, /Build flow: Place an order/);
  assert.match(plan, /Flow test: Cancel an order/);
  assert.doesNotMatch(plan, /Shared steps|Flow tests/);
  install(dir);
  const map = spawnSync(process.execPath, [join(dir, '.factory', 'guard', 'map.mjs')], { cwd: dir, encoding: 'utf8' });
  assert.equal(map.status, 0, map.stderr);
  const text = readFileSync(join(dir, 'docs', 'map', 'PROJECT_MAP.md'), 'utf8');
  assert.match(text, /\| Place an order \|/);
  assert.match(text, /\| Cancel an order \|/);
  assert.doesNotMatch(text, /\| (Shared steps|Flow tests) \| (\*\*none|`)/);
});

test('a heading with extra spaces after ## is still a flow', () => {
  const dir = project();
  mkdirSync(join(dir, 'docs', 'factory'), { recursive: true });
  writeFileSync(join(dir, 'docs', 'factory', '03-flows.md'), '# Flows\n\n##  Place an order\nTrigger: buy\n');
  const seed = spawnSync(process.execPath, [join(plugin, 'scripts', 'progress.mjs'), 'seed', '--project', dir], { encoding: 'utf8' });
  assert.equal(seed.status, 0, seed.stderr);
  assert.match(readFileSync(join(dir, 'docs', 'progress', 'PLAN.md'), 'utf8'), /Build flow: Place an order/);
  install(dir);
  const map = spawnSync(process.execPath, [join(dir, '.factory', 'guard', 'map.mjs')], { cwd: dir, encoding: 'utf8' });
  assert.equal(map.status, 0, map.stderr);
  assert.match(readFileSync(join(dir, 'docs', 'map', 'PROJECT_MAP.md'), 'utf8'), /\| Place an order \|/);
});
