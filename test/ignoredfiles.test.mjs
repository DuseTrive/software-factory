import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { PLUGIN, git, install, node, project, sh } from './helpers.mjs';

function sample(config) {
  const dir = project(config);
  git(dir, 'config', 'core.excludesFile', join(dir, '.git', 'no-global-ignore'));
  return dir;
}

const ignore = (dir, ...rules) => writeFileSync(join(dir, '.gitignore'), `${rules.join('\n')}\n`);
const run = (dir, ...flags) => {
  const r = node(dir, join(PLUGIN, 'scripts', 'install.mjs'), '--project', dir, ...flags);
  return { status: r.status, out: `${r.stdout}${r.stderr}`.replaceAll('\\', '/') };
};

function tree(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter((path) => !/[\\/]\.git[\\/]/.test(path));
  return Object.fromEntries(files.sort().map((path) => [path, readFileSync(path, 'utf8')]));
}

const hooksPath = (dir) => sh(dir, 'git', 'config', '--local', '--get', 'core.hooksPath').stdout;

function assertStops(dir, ...flags) {
  const before = tree(dir);
  const hooksBefore = hooksPath(dir);
  const result = run(dir, ...flags);
  assert.notEqual(result.status, 0, result.out);
  assert.deepEqual(tree(dir), before);
  assert.equal(hooksPath(dir), hooksBefore);
  return result.out;
}

function installedAndTracked() {
  const dir = sample();
  install(dir);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '--no-verify', '-m', 'factory');
  return dir;
}

for (const [rule, named] of [['.claude/', /\.claude\b/], ['.factory/guard/', /\.factory\/guard/], ['.githooks/', /\.githooks/], ['.github/', /\.github/]]) {
  test(`install stops before writing when ${rule} is ignored`, () => {
    const dir = sample();
    ignore(dir, 'node_modules/', rule);
    const out = assertStops(dir);
    assert.match(out, named);
    assert.match(out, /\.gitignore:2\b/);
  });
}

test('the message says how to fix the ignore rule', () => {
  const dir = sample();
  ignore(dir, '.claude/');
  assert.match(assertStops(dir), /remove|delete|change|edit|un-?ignore|add -f|add --force/i);
});

test('an ignored whole folder says to narrow it before "!" rules can work', () => {
  const dir = sample();
  ignore(dir, '.claude/');
  assert.match(assertStops(dir), /\.claude\/\*|\/\*/);
});

test('an existing workflow that git ignores stops the install', () => {
  const dir = sample();
  mkdirSync(join(dir, '.github', 'workflows'), { recursive: true });
  writeFileSync(join(dir, '.github', 'workflows', 'factory.yml'), 'name: factory\n');
  ignore(dir, '.github/workflows/factory.yml');
  assert.match(assertStops(dir), /\.github\/workflows\/factory\.yml/);
});

test('a rule outside .gitignore is named with its own source', () => {
  const dir = sample();
  writeFileSync(join(dir, '.git', 'info', 'exclude'), '.claude/\n');
  assert.match(assertStops(dir), /info\/exclude:1\b/);
});

test('install stops before writing the first config into an ignored folder', () => {
  const dir = sample();
  rmSync(join(dir, '.factory'), { recursive: true });
  ignore(dir, '.factory/');
  assert.match(assertStops(dir), /\.gitignore:1\b/);
});

test('a dry run reports ignored factory files and fails', () => {
  const dir = sample();
  ignore(dir, '.claude/');
  const out = assertStops(dir, '--dry-run');
  assert.match(out, /\.claude\b/);
  assert.match(out, /\.gitignore:1\b/);
});

test('tracked factory files under an ignored folder are fine', () => {
  const dir = installedAndTracked();
  ignore(dir, '.claude/', '.factory/guard/');
  const result = run(dir);
  assert.equal(result.status, 0, result.out);
});

test('only the untracked files under an ignored folder are named', () => {
  const dir = installedAndTracked();
  git(dir, 'rm', '-q', '.claude/hooks/guard-bash.mjs');
  ignore(dir, '.claude/');
  const out = assertStops(dir);
  assert.match(out, /guard-bash\.mjs/);
  assert.doesNotMatch(out, /guard-files\.mjs/);
});

test('an ignored untracked factory file already on disk stops the install', () => {
  const dir = installedAndTracked();
  git(dir, 'rm', '-q', '--cached', '.claude/hooks/guard-bash.mjs');
  ignore(dir, '.claude/');
  assert.match(assertStops(dir), /guard-bash\.mjs/);
});

test('ignored files that are not locked do not stop an install', () => {
  const dir = sample();
  ignore(dir, '.wrapup/', 'CLAUDE.md', 'CORRECTIONS.md');
  const result = run(dir);
  assert.equal(result.status, 0, result.out);
  assert.ok(existsSync(join(dir, '.wrapup', 'STATE.md')));
});

test('negated rules that keep the factory files visible are fine', () => {
  const dir = sample();
  ignore(dir, '.claude/*', '!.claude/settings.json', '!.claude/hooks/', '!.claude/agents/');
  const result = run(dir);
  assert.equal(result.status, 0, result.out);
});

test('a negation that misses some factory files still stops the install', () => {
  const dir = sample();
  ignore(dir, '.claude/*', '!.claude/hooks/');
  const out = assertStops(dir);
  assert.match(out, /\.claude\/(agents|settings\.json)/);
  assert.doesNotMatch(out, /\.claude\/hooks\/[\w-]+\.mjs/);
});

test('the list of ignored files stays short', () => {
  const dir = sample();
  ignore(dir, '.claude/', '.factory/', '.githooks/', '.github/');
  const out = assertStops(dir);
  assert.ok(out.trim().split('\n').length <= 15, out);
});

const OWN_LIST = ['config/**', '**/package.json'];

function write(dir, file, text = `${file}\n`) {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), text);
}

for (const [name, file, rule] of [
  ['a system file among the hooks', '.claude/hooks/.DS_Store', '.DS_Store'],
  ['a personal agent', '.claude/agents/mine.md', '.claude/agents/mine.md'],
  ['a file in a folder the project locks', 'config/local.txt', 'config/local.txt'],
  ['a dependency matched by the project list', 'node_modules/x/package.json', 'node_modules/'],
]) {
  test(`ignoring ${name} does not stop an install`, () => {
    const dir = sample({ protected: OWN_LIST });
    write(dir, file);
    ignore(dir, rule);
    const result = run(dir);
    assert.equal(result.status, 0, result.out);
    assert.doesNotMatch(result.out, /\.DS_Store|mine\.md|local\.txt|package\.json/);
  });
}

test('a stopped install never names a file only the project locks', () => {
  const dir = sample({ protected: OWN_LIST });
  write(dir, 'config/local.txt');
  ignore(dir, 'config/local.txt', '.claude/');
  assert.doesNotMatch(assertStops(dir), /local\.txt/);
});

test('an ignore rule that hides the lock file stops a first install', () => {
  const dir = sample();
  ignore(dir, '*.lock');
  const out = assertStops(dir);
  assert.match(out, /\.factory\/protected\.lock/);
  assert.match(out, /\.gitignore:1\b/);
});

test('an ignored folder of locked pages stops the install', () => {
  const dir = sample();
  ignore(dir, 'docs/factory/');
  const out = assertStops(dir);
  assert.match(out, /docs\/factory/);
  assert.match(out, /\.gitignore:1\b/);
});

test('a linked .claude folder never ends in a raw git error', () => {
  const dir = sample();
  symlinkSync(mkdtempSync(join(tmpdir(), 'factory-linked-')), join(dir, '.claude'), 'junction');
  const result = run(dir);
  assert.doesNotMatch(result.out, /fatal:|check-ignore failed|ls-files failed/);
  if (result.status !== 0) assert.match(result.out, /\.claude\b.*(link|junction)|(link|junction).*\.claude\b/i);
});

test('a folder that is not a git repository is refused as before', () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-nogit-'));
  const result = run(dir);
  assert.notEqual(result.status, 0, result.out);
  assert.match(result.out, /not a git repository/);
  assert.deepEqual(readdirSync(dir), []);
});
