import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { MANIFEST, check, installTool, scanRecord, sourceDir, which } = await import(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory', 'scripts', 'tools.mjs')));

const home = mkdtempSync(join(tmpdir(), 'factory home '));
process.env.FACTORY_CLAUDE_HOME = home;

function project() {
  const dir = mkdtempSync(join(tmpdir(), 'factory tools '));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  return dir;
}

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function fetched(name) {
  const t = MANIFEST.tools.find((x) => x.name === name);
  const dir = sourceDir(t);
  mkdirSync(join(dir, t.path), { recursive: true });
  writeFileSync(join(dir, t.path, 'SKILL.md'), '---\nname: x\n---\n');
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-m', 'pinned');
  t.commit = git(dir, 'rev-parse', 'HEAD');
  return t;
}

function scanned(t, clean = true, extra = {}) {
  mkdirSync(dirname(scanRecord(t)), { recursive: true });
  writeFileSync(scanRecord(t), JSON.stringify({ name: t.name, pin: t.pin, commit: t.commit, path: t.path, clean, ...extra }));
}

test('every tool in the manifest is well formed', () => {
  assert.ok(MANIFEST.node.floor >= 26);
  for (const t of MANIFEST.tools) {
    assert.ok(['cli', 'plugin', 'skill'].includes(t.kind), t.name);
    if (t.kind !== 'cli') assert.match(`${t.repo} ${t.pin}`, /^[\w.-]+\/[\w.-]+ \S+$/, t.name);
    if (t.kind === 'plugin') assert.ok(t.marketplace && t.plugin, t.name);
    if (t.kind === 'skill') assert.ok(t.path, t.name);
  }
});

test('check reports node and every tool', () => {
  const rows = check(project());
  assert.equal(rows[0].name, 'node');
  assert.equal(rows[0].ok, Number(process.versions.node.split('.')[0]) >= MANIFEST.node.floor);
  assert.deepEqual(rows.slice(1).map((r) => r.name), MANIFEST.tools.map((t) => t.name));
});

test('install refuses an unfetched, unscanned, moved or unclean tool and a bad scope', () => {
  const dir = project();
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /not fetched/);
  const t = fetched('drawio-skill');
  writeFileSync(join(sourceDir(t), '.factory-scan.txt'), 'exit: 0\n');
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /no scan on record/);
  scanned(t, true, { name: 'other-skill' });
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /no scan on record/);
  scanned(t, false);
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /reported findings/);
  assert.match(installTool('drawio-skill', { scope: 'local', project: dir, acceptFindings: true }), /copied/);
  writeFileSync(join(sourceDir(t), t.path, 'SKILL.md'), 'changed');
  git(sourceDir(t), '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-am', 'moved');
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /not the pinned commit/);
  assert.throws(() => installTool('drawio-skill', { scope: 'device', project: dir }), /scope must be/);
});

test('a plugin scanned in part installs only if its marketplace entry is inside the scanned folder', () => {
  const t = MANIFEST.tools.find((x) => x.name === 'pstack');
  const dir = sourceDir(t);
  mkdirSync(join(dir, '.claude-plugin'), { recursive: true });
  mkdirSync(join(dir, t.path), { recursive: true });
  writeFileSync(join(dir, '.claude-plugin', 'marketplace.json'), JSON.stringify({ plugins: [{ name: 'pstack', source: './elsewhere' }] }));
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-m', 'pinned');
  t.commit = git(dir, 'rev-parse', 'HEAD');
  scanned(t);
  assert.throws(() => installTool('pstack', { scope: 'local', project: project() }), /outside the scanned folder/);
});

test('programs are found on PATH, never in the current folder', () => {
  const dir = project();
  writeFileSync(join(dir, process.platform === 'win32' ? 'git.exe' : 'git'), 'planted');
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    assert.ok(which('git'));
    assert.notEqual(dirname(which('git')), dir);
  } finally {
    process.chdir(cwd);
  }
});

test('a scanned skill installs per worktree, per project or per device', () => {
  scanned(fetched('doc-coauthoring'));
  const local = project();
  installTool('doc-coauthoring', { scope: 'local', project: local });
  assert.ok(existsSync(join(local, '.claude/skills/doc-coauthoring/SKILL.md')));
  assert.match(readFileSync(join(local, '.git/info/exclude'), 'utf8'), /\.claude\/skills\/doc-coauthoring\//);
  const shared = project();
  installTool('doc-coauthoring', { scope: 'project', project: shared });
  assert.ok(existsSync(join(shared, '.claude/skills/doc-coauthoring/SKILL.md')));
  assert.doesNotMatch(readFileSync(join(shared, '.git/info/exclude'), 'utf8'), /doc-coauthoring/);
  installTool('doc-coauthoring', { scope: 'user', project: shared });
  assert.ok(existsSync(join(home, 'skills/doc-coauthoring/SKILL.md')));
});
