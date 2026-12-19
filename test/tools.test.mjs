import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { MANIFEST, check, installTool, sourceDir } = await import(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory', 'scripts', 'tools.mjs')));

const home = mkdtempSync(join(tmpdir(), 'factory home '));
process.env.FACTORY_CLAUDE_HOME = home;

function project() {
  const dir = mkdtempSync(join(tmpdir(), 'factory tools '));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  return dir;
}

function fetched(name) {
  const t = MANIFEST.tools.find((x) => x.name === name);
  const dir = sourceDir(t);
  mkdirSync(join(dir, t.path), { recursive: true });
  writeFileSync(join(dir, t.path, 'SKILL.md'), '---\nname: x\n---\n');
  return dir;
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

test('install refuses an unfetched or unscanned tool and a bad scope', () => {
  const dir = project();
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /not fetched/);
  fetched('drawio-skill');
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /no scan on record/);
  assert.throws(() => installTool('drawio-skill', { scope: 'device', project: dir }), /scope must be/);
});

test('a scanned skill installs per worktree, per project or per device', () => {
  const src = fetched('doc-coauthoring');
  writeFileSync(join(src, '.factory-scan.txt'), 'exit: 0\n');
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
