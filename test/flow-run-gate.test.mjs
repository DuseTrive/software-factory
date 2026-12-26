import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, before, test } from 'node:test';
import { git, locked, node } from './helpers.mjs';

const script = (name, extra = '') => [process.execPath, '-e', `const fs = require('fs'); fs.appendFileSync('ran.log', '${name} ' + process.env.FACTORY_SEED + '\\n'); ${extra}`];
const step = (name, extra, more = {}) => ({ name, run: script(name, extra), ...more });
const GATES = {
  task: [step('unit')],
  pr: [
    step('audit', "if (fs.existsSync('break')) { console.log('audit found a hole'); process.exit(1); }"),
    step('lint'),
  ],
  merge: [step('load', 'process.exit(1);', { optional: true })],
  release: [{ name: 'rollback', run: null }],
};
// WHY: the helper commits before the new repository can be configured, so the environment covers that commit.
const repo = (gates) => {
  Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'commit.gpgsign', GIT_CONFIG_VALUE_0: 'false' });
  const made = locked({ gates });
  git(made, 'config', 'commit.gpgsign', 'false');
  return made;
};
let dir;

before(() => {
  dir = repo(GATES);
});

afterEach(() => {
  for (const f of ['ran.log', 'break', 'src/big.py', 'docs/reports']) rmSync(join(dir, f), { recursive: true, force: true });
});

const gate = (name, ...args) => node(dir, '.factory/guard/gate.mjs', name, ...args);
const ran = () => (existsSync(join(dir, 'ran.log')) ? readFileSync(join(dir, 'ran.log'), 'utf8').trim().split('\n').map((l) => l.split(' ')) : []);
const report = (root = dir) => {
  const folder = join(root, 'docs/reports/gates');
  const files = readdirSync(folder);
  assert.equal(files.length, 1);
  return readFileSync(join(folder, files[0]), 'utf8');
};

test('step 1: the guard runs and its finding fails a gate whose steps all pass', () => {
  writeFileSync(join(dir, 'src', 'big.py'), 'x = 1\n'.repeat(260));
  const result = gate('task');
  assert.equal(result.status, 1);
  assert.match(report(), /Result: FAIL[\s\S]*size\/file src\/big\.py/);
});

test('done when: the report says PASS', () => {
  const result = gate('task');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(report(), /Result: PASS/);
});

let passed;
const passingPr = () => (passed ??= { result: gate('pr'), steps: ran(), text: report() });

test('step 2: a gate runs its own steps and those of the gates before it, not later ones', () => {
  const { result, steps } = passingPr();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(steps.map(([name]) => name), ['unit', 'audit', 'lint']);
});

test('step 2 and 3: every step gets the same seed and the report shows it for replay', () => {
  const { steps, text } = passingPr();
  const seeds = [...new Set(steps.map(([, seed]) => seed))];
  assert.equal(seeds.length, 1);
  assert.match(seeds[0], /^\d+$/);
  assert.match(text, new RegExp(`Seed: ${seeds[0]} \\(replay with --seed ${seeds[0]}\\)`));
});

test('step 3: a given seed replays', () => {
  gate('task', '--seed', '4242');
  assert.deepEqual(ran(), [['unit', '4242']]);
  assert.match(report(), /Seed: 4242/);
});

test('step 2: a step past its time limit fails the gate', () => {
  const stuck = repo({ pr: [step('slow', 'setTimeout(() => {}, 60000);', { timeoutMinutes: 0.05 })] });
  const result = node(stuck, '.factory/guard/gate.mjs', 'pr');
  assert.equal(result.status, 1, result.stdout);
  assert.match(report(stuck), /\| slow \| pr \| FAIL \|/);
});

test('never: a failed required step fails the gate and the report shows its output', () => {
  writeFileSync(join(dir, 'break'), '');
  const result = gate('pr');
  assert.equal(result.status, 1);
  assert.match(report(), /Result: FAIL[\s\S]*audit found a hole/);
});

test('branch: an optional step\'s failure does not fail the gate', () => {
  const result = gate('merge');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(report(), /\| load \| merge \| fail \(optional\) \|/);
});

test('branch and never: a required step with no command fails the gate', () => {
  const result = gate('release');
  assert.equal(result.status, 1);
  assert.match(report(), /Result: FAIL[\s\S]*## rollback[\s\S]*No command set/);
});

test('failure: an unknown gate name runs nothing', () => {
  const result = gate('nightly');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /usage/);
  assert.deepEqual(ran(), []);
});
