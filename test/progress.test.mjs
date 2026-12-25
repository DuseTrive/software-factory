import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const script = join(import.meta.dirname, '..', 'plugins', 'factory', 'scripts', 'progress.mjs');
const proj = () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory progress '));
  mkdirSync(join(dir, 'docs', 'factory'), { recursive: true });
  writeFileSync(join(dir, 'docs', 'factory', '03-flows.md'), '# Flows\n\n## Place an order\nTrigger: a\n\n## Cancel an order\nTrigger: b\n');
  return dir;
};
const run = (dir, ...args) => spawnSync(process.execPath, [script, ...args, '--project', dir], { encoding: 'utf8', env: { ...process.env, FACTORY_TODAY: '2026-12-19' } });
const plan = (dir) => readFileSync(join(dir, 'docs', 'progress', 'PLAN.md'), 'utf8');
const pct = (out) => Number(out.match(/ (\d+)%/)[1]);

test('the plan is seeded from the flows and the percent follows the items', () => {
  const dir = proj();
  const seeded = run(dir, 'seed').stdout;
  assert.match(seeded, /0 of 16 pts/);
  assert.equal(pct(seeded), 0);
  assert.match(plan(dir), /Build flow: Place an order/);
  assert.equal(pct(run(dir, 'set', 'Brief approved', 'done').stdout), 6);
  assert.equal(pct(run(dir, 'set', 'Build flow: Place an order', 'doing').stdout), 16);
  assert.equal(pct(run(dir, 'set', 'Build flow: Place an order', 'done').stdout), 25);
});

test('the output is one bar for the whole job and one bar per part, not a list of items', () => {
  const dir = proj();
  const lines = run(dir, 'seed').stdout.trim().split('\n');
  assert.match(lines[0], /^Progress {2}[█░]{20} {2}\s+0%/);
  assert.match(lines[1], /^ {2}Stages and gates {2}[█░]{10} {2}\s+0%$/);
  assert.match(lines[2], /^ {2}Flows\s+[█░]{10} {2}\s+0%$/);
  assert.equal(lines.length, 4);
  assert.doesNotMatch(lines.join('\n'), /^- /m);
});

test('an item can be moved into another part; a part with no points is not shown', () => {
  const dir = proj();
  run(dir, 'seed');
  run(dir, 'move', 'Flow test: Place an order', '--section', 'Guard and merge');
  assert.match(plan(dir), /## Guard and merge\n\n- \[ \] \(1\) Flow test: Place an order/);
  assert.match(run(dir, 'show').stdout, /Guard and merge\s+[█░]{10}\s+0%/);
  run(dir, 'set', 'Flow test: Place an order', 'dropped');
  assert.doesNotMatch(run(dir, 'show').stdout, /Guard and merge/);
  assert.equal(run(dir, 'move', 'Brief approved').status, 1);
});

test('adding scope lowers the percent and says so; dropping scope raises it and keeps the item', () => {
  const dir = proj();
  run(dir, 'seed');
  run(dir, 'set', '1', 'done');
  run(dir, 'set', '2', 'done');
  const before = pct(run(dir, 'show').stdout);
  const added = pct(run(dir, 'add', 'Daily report email', '--weight', '4', '--section', 'Reports').stdout);
  assert.ok(added < before);
  assert.match(plan(dir), /scope: added "Daily report email"/);
  assert.match(plan(dir), /## Reports\n\n- \[ \] \(4\) Daily report email/);
  assert.equal(pct(run(dir, 'set', 'Daily report email', 'dropped').stdout), before);
  assert.match(plan(dir), /- \[-\] \(4\) Daily report email/);
});

test('a name that matches two items must be given by number; a bad state is refused; hostile text stays on one line', () => {
  const dir = proj();
  run(dir, 'seed');
  assert.match(run(dir, 'set', 'Build flow', 'done').stderr, /matches 2 items/);
  assert.match(run(dir, 'set', 'Brief approved').stderr, /state must be one of/);
  assert.doesNotMatch(plan(dir), /\[undefined\]/);
  run(dir, 'add', 'x\n## History\n- [x] (9) fake', '--weight', '2');
  assert.doesNotMatch(plan(dir), /\n- \[x\] \(9\) fake/);
  assert.equal(run(dir, 'bogus').status, 1);
});
