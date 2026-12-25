import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { before, test } from 'node:test';
import { PLUGIN, git, node, project, sh } from './helpers.mjs';

const run = (dir) => node(dir, join(PLUGIN, 'scripts', 'install.mjs'), '--project', '.');
const read = (dir, rel) => readFileSync(join(dir, rel), 'utf8');
const write = (dir, rel, text) => {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
};
const tree = (dir, rel = '') => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
  const path = rel ? `${rel}/${e.name}` : e.name;
  if (e.name === '.git') return [];
  return e.isDirectory() ? tree(dir, path) : [`${path}\n${read(dir, path)}`];
}).sort();
const hooksPath = (dir) => sh(dir, 'git', 'config', '--local', '--get', 'core.hooksPath').stdout.trim();

const OWN = {
  '.github/workflows/factory.yml': 'name: mine\n',
  '.github/pull_request_template.md': 'my template\n',
  'CORRECTIONS.md': 'my corrections\n',
  'docs/map/purposes.json': '{"src/main.py":"mine"}\n',
  '.wrapup/STATE.md': 'my state\n',
};
const SETTINGS = { model: 'mine', permissions: { deny: ['Read(x)'], allow: ['Bash(ls:*)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } };
let dir;
let first;

before(() => {
  dir = project();
  for (const [rel, text] of Object.entries(OWN)) write(dir, rel, text);
  write(dir, '.claude/settings.json', JSON.stringify(SETTINGS));
  write(dir, 'CLAUDE.md', '# Mine\n\nKeep this.\n');
  first = run(dir);
});

test('step 1: a missing config is written from the example and the installer stops', () => {
  const fresh = mkdtempSync(join(tmpdir(), 'factory-test-'));
  git(fresh, 'init', '-q');
  const result = run(fresh);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Fill it in/);
  assert.equal(read(fresh, '.factory/config.json'), readFileSync(join(PLUGIN, 'templates', 'config.example.json'), 'utf8'));
  assert.equal(tree(fresh).length, 1);
  assert.equal(hooksPath(fresh), '');
});

const refuses = (breakIt, message) => {
  const bad = project();
  breakIt(bad);
  const snapshot = tree(bad);
  const result = run(bad);
  assert.equal(result.status, 1);
  assert.match(result.stderr, message);
  assert.deepEqual(tree(bad), snapshot);
  assert.equal(hooksPath(bad), '');
};

test('step 2: a placeholder owner is refused before anything is written', () => {
  refuses((d) => write(d, '.factory/config.json', '{"owner":"OWNER NAME"}'), /no owner/);
});

test('step 2: damaged CLAUDE.md markers are refused before anything is written', () => {
  refuses((d) => write(d, 'CLAUDE.md', '<!-- factory:start -->\nno end\n'), /markers/);
});

test('step 2: a settings file that is not a JSON object is refused before anything is written', () => {
  refuses((d) => write(d, '.claude/settings.json', '[1]'), /not a JSON object/);
});

test('failure: unreadable settings stop with a message and nothing written', () => {
  refuses((d) => write(d, '.claude/settings.json', '{oops'), /settings\.json is not valid JSON/);
});

test('failure: an unreadable config stops with a message and nothing written', () => {
  refuses((d) => write(d, '.factory/config.json', '{oops'), /config\.json is not valid JSON/);
});

test('failure: a folder that is not a git repository is refused', () => {
  const plain = mkdtempSync(join(tmpdir(), 'factory-test-'));
  const result = run(plain);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /not a git repository/);
  assert.deepEqual(readdirSync(plain), []);
});

test('step 3: guard, hooks, agents and git hooks are copied', () => {
  assert.equal(first.status, 0, first.stderr);
  for (const rel of ['.factory/guard/verify.mjs', '.claude/hooks/guard-bash.mjs', '.claude/agents/reviewer.md', '.githooks/pre-commit', '.githooks/pre-push']) assert.ok(existsSync(join(dir, rel)), rel);
  assert.equal(hooksPath(dir), '.githooks');
});

test('step 3 and never: settings gain deny rules and hooks and keep the project\'s own', () => {
  const settings = JSON.parse(read(dir, '.claude/settings.json'));
  assert.equal(settings.model, 'mine');
  assert.deepEqual(settings.permissions.allow, ['Bash(ls:*)']);
  assert.ok(settings.permissions.deny.includes('Read(x)'));
  assert.ok(settings.permissions.deny.includes('Edit(/.factory/**)'));
  assert.ok(settings.hooks.Stop.some((e) => e.hooks[0].command === 'echo mine'));
  assert.equal(settings.hooks.Stop.length, 2);
  assert.ok(settings.hooks.PreToolUse.length >= 2);
});

test('step 4 and never: the factory section goes between markers and keeps other text', () => {
  const md = read(dir, 'CLAUDE.md');
  assert.ok(md.startsWith('# Mine\n\nKeep this.\n'));
  assert.equal(md.split('<!-- factory:start -->').length, 2);
  assert.equal(md.split('<!-- factory:end -->').length, 2);
  assert.ok(!md.includes('{{'));
});

test('step 5 and never: existing CI, template, corrections, purposes and notes are kept', () => {
  for (const [rel, text] of Object.entries(OWN)) assert.equal(read(dir, rel), text, rel);
});

test('step 5: the missing ones are created', () => {
  for (const rel of ['.wrapup/DECISIONS.md', '.wrapup/ISSUES.md', '.wrapup/LOG.md']) assert.ok(existsSync(join(dir, rel)), rel);
  const empty = project();
  assert.equal(run(empty).status, 0);
  for (const rel of Object.keys(OWN)) assert.ok(existsSync(join(empty, rel)), rel);
});

test('branch: running again gives the same result', () => {
  const once = tree(dir);
  const again = run(dir);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(tree(dir), once);
});

test('writes and never: nothing is written outside the project folder', () => {
  const parent = mkdtempSync(join(tmpdir(), 'factory-test-'));
  const inner = join(parent, 'app');
  mkdirSync(inner);
  git(inner, 'init', '-q');
  write(inner, '.factory/config.json', '{"owner":"Tester"}');
  write(parent, 'neighbour.txt', 'x');
  assert.equal(run(inner).status, 0);
  assert.deepEqual(readdirSync(parent).sort(), ['app', 'neighbour.txt']);
  rmSync(parent, { recursive: true, force: true });
});

test('done when: selftest.mjs passes in the installed project', () => {
  const result = node(dir, '.factory/guard/selftest.mjs');
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
