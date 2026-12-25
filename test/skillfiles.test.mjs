import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

const { MANIFEST, installTool, scanRecord, sourceDir, treeOf } = await import(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory', 'scripts', 'tools.mjs')));

process.env.FACTORY_CLAUDE_HOME = mkdtempSync(join(tmpdir(), 'factory home '));

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function project() {
  const dir = mkdtempSync(join(tmpdir(), 'factory skill '));
  git(dir, 'init', '-q');
  return dir;
}

const put = (root, file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
};

function fetched(name) {
  const t = MANIFEST.tools.find((x) => x.name === name);
  const dir = sourceDir(t);
  put(join(dir, t.path), 'SKILL.md', 'first\n');
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'pinned');
  t.commit = git(dir, 'rev-parse', 'HEAD');
  return t;
}

function scanned(t) {
  const tree = treeOf(t, sourceDir(t));
  mkdirSync(dirname(scanRecord(t, tree)), { recursive: true });
  writeFileSync(scanRecord(t, tree), JSON.stringify({ name: t.name, tree, clean: true }));
}

const snapshot = (root) => Object.fromEntries(readdirSync(root, { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile())
  .map((e) => [relative(root, join(e.parentPath, e.name)), readFileSync(join(e.parentPath, e.name), 'utf8')]));

function occupied(name, leftovers) {
  const t = fetched(name);
  scanned(t);
  const local = project();
  const target = join(local, '.claude', 'skills', name);
  put(target, 'SKILL.md', 'old\n');
  for (const file of leftovers) put(target, file, 'mine\n');
  return { t, local, target, install: () => installTool(name, { scope: 'local', project: local }) };
}

test('installing over a folder with files the source does not have is refused, naming each', () => {
  const { install } = occupied('shadcn', ['old-version.mjs', 'my-notes.md']);
  assert.throws(install, (e) => e.message.includes('old-version.mjs') && e.message.includes('my-notes.md'));
});

test('a refused install copies, changes and deletes nothing', () => {
  const { t, local, target, install } = occupied('security-audit', ['old-version.mjs', 'my-notes.md']);
  put(join(sourceDir(t), t.path), 'added.mjs', 'new\n');
  scanned(t);
  const exclude = join(local, '.git', 'info', 'exclude');
  const before = [snapshot(target), readFileSync(exclude, 'utf8')];
  assert.throws(install);
  assert.deepEqual([snapshot(target), readFileSync(exclude, 'utf8')], before);
});

test('a source file that installs do not copy does not cover a leftover under a nested .git', () => {
  const payload = join('sub', '.git', 'payload.sh');
  const { t, install } = occupied('doc-coauthoring', [payload]);
  put(join(sourceDir(t), t.path), payload, 'unscanned\n');
  assert.throws(install, /sub[\\/]\.git[\\/]payload\.sh/);
});

test('a first install into a missing folder works', () => {
  scanned(fetched('drawio-skill'));
  const local = project();
  installTool('drawio-skill', { scope: 'local', project: local });
  assert.equal(readFileSync(join(local, '.claude/skills/drawio-skill/SKILL.md'), 'utf8'), 'first\n');
});

test('reinstalling over a folder holding only source files updates their content', () => {
  const t = fetched('drawio-skill');
  const source = join(sourceDir(t), t.path);
  const local = project();
  for (const text of ['one\n', 'two\n']) {
    put(source, join('lib', 'run.mjs'), text);
    scanned(t);
    installTool('drawio-skill', { scope: 'local', project: local });
  }
  assert.equal(readFileSync(join(local, '.claude/skills/drawio-skill/lib/run.mjs'), 'utf8'), 'two\n');
});

const noBackslash = process.platform === 'win32' && 'Windows cannot hold a backslash in a file name';
const folder = () => mkdtempSync(join(tmpdir(), 'factory tree '));

test('a file named with a backslash is hashed apart from the same path with a slash', { skip: noBackslash }, () => {
  const dir = folder();
  put(dir, 'a/b', 'slash\n');
  put(dir, 'a\\b', 'one\n');
  const before = treeOf({}, dir);
  put(dir, 'a\\b', 'two\n');
  assert.notEqual(treeOf({}, dir), before);
});

test('a lone file named with a backslash is hashed', { skip: noBackslash }, () => {
  const dir = folder();
  put(dir, 'a\\b', 'one\n');
  assert.match(treeOf({}, dir), /^[0-9a-f]{40}$/);
});
