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
const SETTINGS = { model: 'mine', permissions: { deny: ['Read(x)'], allow: ['Bash(ls:*)'], ask: ['Bash(deploy:*)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } };
const WIRED = { PreToolUse: ['guard-files', 'guard-bash'], PostToolUse: ['fast-check', 'step-counter'], PreCompact: ['pre-compact'], SessionStart: ['session-start'], Stop: ['verify-gate'], SubagentStop: ['verify-gate'] };
const unsigned = (dir) => {
  git(dir, 'config', 'commit.gpgsign', 'false');
  return dir;
};
const bare = (dir) => {
  git(dir, 'init', '-q');
  return unsigned(dir);
};
// WHY: the helper commits before the new repository can be configured, so the environment covers that commit.
const repo = () => {
  Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'commit.gpgsign', GIT_CONFIG_VALUE_0: 'false' });
  return unsigned(project());
};
let dir;
let first;
let bad;

before(() => {
  dir = repo();
  for (const [rel, text] of Object.entries(OWN)) write(dir, rel, text);
  write(dir, '.claude/settings.json', JSON.stringify(SETTINGS));
  write(dir, 'CLAUDE.md', '# Mine\n\nKeep this.\n');
  first = run(dir);
  bad = repo();
  git(bad, 'add', '.');
  git(bad, 'commit', '-q', '-m', 'clean state');
});

test('step 1: a missing config is written from the example and the installer stops', () => {
  const fresh = bare(mkdtempSync(join(tmpdir(), 'factory-test-')));
  const result = run(fresh);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Fill it in/);
  assert.equal(read(fresh, '.factory/config.json'), readFileSync(join(PLUGIN, 'templates', 'config.example.json'), 'utf8'));
  assert.equal(tree(fresh).length, 1);
  assert.equal(hooksPath(fresh), '');
});

const refuses = (breakIt, message) => {
  git(bad, 'reset', '-q', '--hard');
  git(bad, 'clean', '-qfd');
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
  assert.ok(settings.permissions.ask.includes('Bash(deploy:*)'));
});

test('step 3: every hook event is wired to its factory hook', () => {
  const { hooks } = JSON.parse(read(dir, '.claude/settings.json'));
  for (const [event, names] of Object.entries(WIRED)) {
    const commands = (hooks[event] ?? []).flatMap((e) => e.hooks.map((h) => h.command)).join('\n');
    for (const name of names) assert.ok(commands.includes(`/.claude/hooks/${name}.mjs`), `${event} ${name}`);
  }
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
  const empty = repo();
  assert.equal(run(empty).status, 0);
  for (const rel of Object.keys(OWN)) assert.ok(existsSync(join(empty, rel)), rel);
});

test('step 4 and never: a reinstall leaves text after the end marker unchanged', () => {
  const after = () => read(dir, 'CLAUDE.md').split('<!-- factory:end -->')[1];
  write(dir, 'CLAUDE.md', `${read(dir, 'CLAUDE.md')}\n## Later\n\nMine too.\n`);
  const mine = after();
  assert.equal(run(dir).status, 0);
  assert.equal(after(), mine);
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
  bare(inner);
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
