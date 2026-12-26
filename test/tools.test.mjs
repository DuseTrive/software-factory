import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

const { MANIFEST, check, fetchTool, installTool, knownScan, narrowMarket, scanRecord, scanTool, sourceDir, treeOf, which } = await import(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory', 'scripts', 'tools.mjs')));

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
  git(dir, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'pinned');
  t.commit = git(dir, 'rev-parse', 'HEAD');
  return t;
}

function scanned(t, clean = true, extra = {}) {
  const tree = treeOf(t, sourceDir(t));
  mkdirSync(dirname(scanRecord(t, tree)), { recursive: true });
  writeFileSync(scanRecord(t, tree), JSON.stringify({ name: t.name, tree, clean, ...extra }));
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

test('every tool is required or optional, and only UI is detected', () => {
  for (const t of MANIFEST.tools) {
    assert.ok(['required', 'optional'].includes(t.tier), `${t.name} has no tier`);
    if (t.when) assert.equal(t.when, 'ui');
  }
  assert.ok(MANIFEST.tools.filter((t) => t.tier === 'required').map((t) => t.name).includes('pstack'));
  const dir = project();
  assert.equal(check(dir).find((r) => r.name === 'frontend-design').relevant, false);
  writeFileSync(join(dir, 'App.tsx'), 'export const A = () => null;\n');
  git(dir, 'add', '.');
  assert.equal(check(dir).find((r) => r.name === 'frontend-design').relevant, true);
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
  scanned(t, true, { tree: 'f'.repeat(40) });
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /no scan on record/);
  scanned(t, false);
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /reported findings/);
  assert.match(installTool('drawio-skill', { scope: 'local', project: dir, acceptFindings: true }), /copied/);
  writeFileSync(join(sourceDir(t), t.path, 'SKILL.md'), 'changed');
  git(sourceDir(t), '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-am', 'moved');
  assert.throws(() => installTool('drawio-skill', { scope: 'local', project: dir }), /not the pinned commit/);
  assert.throws(() => installTool('drawio-skill', { scope: 'device', project: dir }), /scope must be/);
});

test('a scan is keyed by the content hash: same content is not scanned again, changed content is', () => {
  const t = fetched('doc-coauthoring');
  const before = treeOf(t, sourceDir(t));
  assert.match(before, /^[0-9a-f]{40}$/);
  assert.equal(knownScan(t, before), null);
  scanned(t);
  assert.equal(knownScan(t, before).clean, true);
  writeFileSync(join(sourceDir(t), t.path, 'SKILL.md'), 'new words');
  git(sourceDir(t), '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-am', 'update');
  assert.notEqual(treeOf(t, sourceDir(t)), before);
  assert.equal(knownScan(t, treeOf(t, sourceDir(t))), null);
});

test('a scan recorded in tools.json counts when the folder hash matches', () => {
  const t = fetched('security-audit');
  const tree = treeOf(t, sourceDir(t));
  assert.equal(knownScan({ ...t, scan: { tree, clean: true } }, tree).from, 'tools.json');
  assert.equal(knownScan({ ...t, scan: { tree: 'a'.repeat(40), clean: true } }, tree), null);
});

test('a plugin scanned in part is installed from a marketplace of only the scanned folder, with no links', () => {
  const t = { name: 'p', plugin: 'p', marketplace: 'm', path: 'harness/p' };
  const dir = mkdtempSync(join(tmpdir(), 'factory market '));
  mkdirSync(join(dir, t.path, 'skills'), { recursive: true });
  writeFileSync(join(dir, t.path, 'plugin.json'), '{}');
  writeFileSync(join(dir, 'outside.txt'), 'not scanned');
  const market = narrowMarket(t, dir, 'a'.repeat(40));
  assert.deepEqual(JSON.parse(readFileSync(join(market, '.claude-plugin', 'marketplace.json'), 'utf8')).plugins, [{ name: 'p', source: './p' }]);
  assert.ok(existsSync(join(market, 'p', 'plugin.json')));
  assert.ok(!existsSync(join(market, 'outside.txt')));
  assert.equal(narrowMarket(t, dir, 'a'.repeat(40)), market);
  symlinkSync(dir, join(dir, t.path, 'skills', 'escape'), 'junction');
  assert.throws(() => narrowMarket(t, dir, 'b'.repeat(40)), /is a link/);
});

test('a cached market folder that differs from the scanned files is refused', () => {
  const t = { name: 'r', plugin: 'r', marketplace: 'm', path: 'harness/r' };
  const dir = mkdtempSync(join(tmpdir(), 'factory tamper '));
  mkdirSync(join(dir, t.path), { recursive: true });
  writeFileSync(join(dir, t.path, 'plugin.json'), '{}');
  const again = (tree) => () => narrowMarket(t, dir, tree.repeat(40));
  const changes = { d: ['r', 'plugin.json'], e: ['r', 'added.mjs'], f: ['.claude-plugin', 'marketplace.json'] };
  for (const [tree, file] of Object.entries(changes)) {
    writeFileSync(join(again(tree)(), ...file), 'tampered');
    assert.throws(again(tree), /does not match the scanned files/, file.join('/'));
  }
});

test('a fetched clone has the same bytes on a machine with core.autocrlf on, by commit and by tag', () => {
  const remote = mkdtempSync(join(tmpdir(), 'factory remote '));
  const upstream = join(remote, 'o', 'crlfdemo.git');
  mkdirSync(upstream, { recursive: true });
  const commit = (message) => {
    git(upstream, 'add', '.');
    git(upstream, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-m', message);
    return git(upstream, 'rev-parse', 'HEAD');
  };
  git(upstream, 'init', '-q');
  git(upstream, 'config', 'core.autocrlf', 'false');
  writeFileSync(join(upstream, '.gitattributes'), '* text=auto\n');
  writeFileSync(join(upstream, 'SKILL.md'), 'one\ntwo\n');
  const pinned = commit('pinned');
  git(upstream, 'tag', 'v1');
  writeFileSync(join(upstream, 'later.txt'), 'x\n');
  commit('later');
  const config = join(remote, 'gitconfig');
  writeFileSync(config, `[core]\n\tautocrlf = true\n\teol = crlf\n[url "${pathToFileURL(remote)}/"]\n\tinsteadOf = https://github.com/\n`);
  const t = MANIFEST.tools.find((x) => x.name === 'shadcn');
  const before = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = config;
  try {
    for (const pin of [pinned.slice(0, 8), 'v1']) {
      Object.assign(t, { repo: 'o/crlfdemo', pin, commit: pinned });
      assert.equal(readFileSync(join(fetchTool('shadcn'), 'SKILL.md'), 'utf8'), 'one\ntwo\n', pin);
    }
  } finally {
    if (before === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = before;
  }
});

test('a skill folder containing a link is never installed', () => {
  const t = fetched('security-audit');
  scanned(t);
  symlinkSync(sourceDir(t), join(sourceDir(t), t.path, 'escape'), 'junction');
  assert.throws(() => installTool('security-audit', { scope: 'local', project: project() }), /is a link/);
});

test('a link in the path to a scanned folder is refused too', () => {
  const t = { name: 'q', plugin: 'q', marketplace: 'm', path: 'real/q' };
  const dir = mkdtempSync(join(tmpdir(), 'factory path '));
  const elsewhere = mkdtempSync(join(tmpdir(), 'factory elsewhere '));
  mkdirSync(join(elsewhere, 'q'), { recursive: true });
  symlinkSync(elsewhere, join(dir, 'real'), 'junction');
  assert.throws(() => narrowMarket(t, dir, 'c'.repeat(40)), /is a link/);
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

const planted = (folder) => {
  mkdirSync(join(folder, 'sub', '.git'), { recursive: true });
  writeFileSync(join(folder, 'sub', '.git', 'payload.sh'), 'unscanned\n');
  return join('sub', '.git', 'payload.sh');
};

test('a .git folder left out of the scan hash is left out of an installed skill too', () => {
  const t = fetched('shadcn');
  const payload = planted(join(sourceDir(t), t.path));
  scanned(t);
  const local = project();
  installTool('shadcn', { scope: 'local', project: local });
  assert.ok(existsSync(join(local, '.claude/skills/shadcn/SKILL.md')));
  assert.ok(!existsSync(join(local, '.claude/skills/shadcn', payload)));
});

test('a plugin installed from its whole clone is refused when a nested .git folder was added', () => {
  const t = MANIFEST.tools.find((x) => x.name === 'tokeneconomizer');
  const dir = sourceDir(t);
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q');
  git(dir, '-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'pinned');
  t.commit = git(dir, 'rev-parse', 'HEAD');
  planted(dir);
  scanned(t);
  const path = process.env.PATH;
  // WHY: only git stays on PATH, so this test can never reach the real claude CLI
  process.env.PATH = dirname(which('git'));
  try {
    assert.throws(() => installTool('tokeneconomizer', { scope: 'local', project: dir }), /\.git folder/);
  } finally {
    process.env.PATH = path;
  }
});
