import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { install, project } from './helpers.mjs';

const scripts = join(import.meta.dirname, '..', 'plugins', 'factory', 'scripts');
const tools = join(scripts, 'tools.mjs');
const { worktreeSignal } = await import(pathToFileURL(join(scripts, 'watch.mjs')));
const { narrowMarket, scanTargets, treeOf } = await import(pathToFileURL(tools));
const { prereqHash, runPrereqs } = await import(pathToFileURL(join(scripts, 'prereq.mjs')));
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...a], { cwd, encoding: 'utf8' }).trim();
const INTRO = '# Flows\n\nTrigger: describe when each flow starts.\n\n## Place an order\nTrigger: buy\n\n## Notes\nplain\n';

test('a Trigger line in the introduction is ignored by seed and by the map', () => {
  const dir = project();
  mkdirSync(join(dir, 'docs', 'factory'), { recursive: true });
  writeFileSync(join(dir, 'docs', 'factory', '03-flows.md'), INTRO);
  const seed = spawnSync(process.execPath, [join(scripts, 'progress.mjs'), 'seed', '--project', dir], { encoding: 'utf8' });
  assert.equal(seed.status, 0, seed.stderr);
  const plan = readFileSync(join(dir, 'docs', 'progress', 'PLAN.md'), 'utf8');
  assert.match(plan, /Build flow: Place an order/);
  assert.equal(plan.match(/Build flow:/g).length, 1);
  install(dir);
  const map = spawnSync(process.execPath, [join(dir, '.factory', 'guard', 'map.mjs')], { cwd: dir, encoding: 'utf8' });
  assert.equal(map.status, 0, map.stderr);
  const text = readFileSync(join(dir, 'docs', 'map', 'PROJECT_MAP.md'), 'utf8');
  assert.match(text, /\| Place an order \|/);
  assert.equal(text.match(/^\| [^|]+ \| (\*\*none\*\*|`)/gm).length, 1);
});

function prereqDir(list) {
  const dir = mkdtempSync(join(tmpdir(), 'factory prereq '));
  mkdirSync(join(dir, '.factory'));
  writeFileSync(join(dir, '.factory', 'config.json'), JSON.stringify({ prerequisites: list }));
  return dir;
}

test('a prerequisite that hangs is stopped and reported as timed out', () => {
  const list = [{ name: 'slow', check: ['node', '-e', 'setTimeout(()=>{},60000)'], install: 'x' }, { name: 'ghost', check: ['no-such-program-xyz'], install: 'get ghost' }];
  const r = spawnSync(process.execPath, [tools, 'prereq', '--project', prereqDir(list), '--run', prereqHash(list)], { encoding: 'utf8', env: { ...process.env, FACTORY_PREREQ_TIMEOUT_MS: '2000' } });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /TIMED OUT slow/);
  assert.match(r.stdout, /NEEDED ghost/);
  assert.doesNotMatch(r.stdout, /NEEDED slow/);
});

test('after a timed out check a quick one still passes, and every check is killed outright on timeout', () => {
  const list = [{ name: 'slow', check: ['slow'], install: 'x' }, { name: 'fine', check: ['fine'], install: 'x' }];
  const seen = [];
  const sh = (program, args, opts) => (seen.push(opts.killSignal), program === 'slow' ? { ok: false, timedOut: true } : { ok: true });
  const { rows } = runPrereqs(prereqDir(list), sh, { run: prereqHash(list) });
  assert.match(rows[0].line, /^TIMED OUT slow/);
  assert.equal(rows[1].line, 'OK fine');
  assert.deepEqual(seen, ['SIGKILL', 'SIGKILL']);
});

function repo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'factory scan '));
  git(dir, 'init', '-q');
  for (const [f, c] of Object.entries(files)) {
    mkdirSync(join(dir, f, '..'), { recursive: true });
    writeFileSync(join(dir, f), c);
  }
  return dir;
}

test('the scan covers every installed file and its key changes with the pin or any such file', () => {
  const dir = repo({ 'p/a/one.txt': '1', 'p/b/two.txt': '2' });
  const t = { name: 'x', pin: 'v1', commit: 'a'.repeat(40), path: 'p', scanPaths: ['p/a'] };
  assert.deepEqual(scanTargets(t, dir), [join(dir, 'p')]);
  assert.deepEqual(scanTargets({ ...t, scanPaths: ['p/a', 'p/b'] }, dir), [join(dir, 'p/a'), join(dir, 'p/b')]);
  const key = treeOf(t, dir);
  assert.notEqual(treeOf({ ...t, commit: 'b'.repeat(40) }, dir), key);
  assert.notEqual(treeOf({ ...t, pin: 'v2' }, dir), key);
  writeFileSync(join(dir, 'p/b/two.txt'), 'changed');
  assert.notEqual(treeOf(t, dir), key);
});

const later = (f, year) => utimesSync(f, new Date(`${year}-01-01`), new Date(`${year}-01-01`));
const at = (year) => Date.parse(`${year}-01-01`);

test('watch reads edited files from NUL-delimited status: rename, spaces, new directory', () => {
  const dir = repo({ 'old.txt': 'x', 'aaaold.txt': 'y', 'keep it.txt': 'z' });
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'one');
  later(join(dir, 'old.txt'), 2095);
  renameSync(join(dir, 'aaaold.txt'), join(dir, 'new name.txt'));
  git(dir, 'add', '-A');
  later(join(dir, 'new name.txt'), 2090);
  assert.equal(worktreeSignal(dir), at(2090));
  mkdirSync(join(dir, 'fresh dir', 'deep'), { recursive: true });
  writeFileSync(join(dir, 'fresh dir', 'deep', 'é file.txt'), 'n');
  later(join(dir, 'fresh dir', 'deep', 'é file.txt'), 2100);
  assert.equal(worktreeSignal(dir), at(2100));
});

test('watch saves the worktree as an absolute path and finds it from another cwd', () => {
  const proj = mkdtempSync(join(tmpdir(), 'factory watch '));
  const wt = repo({ 'f.txt': 'x' });
  git(wt, 'add', '.');
  git(wt, 'commit', '-q', '-m', 'one');
  const rel = join(proj, 'wt');
  mkdirSync(rel);
  const inner = join(proj, 'wt', 'sub');
  mkdirSync(inner);
  const env = { ...process.env, FACTORY_NOW: '2026-12-20T10:00:00Z' };
  const run = (cwd, ...a) => spawnSync(process.execPath, [join(scripts, 'watch.mjs'), ...a], { cwd, encoding: 'utf8', env });
  assert.equal(run(proj, 'register', 'a1', 'task', '--worktree', 'wt', '--project', proj).status, 0);
  const saved = JSON.parse(readFileSync(join(proj, '.wrapup', 'agents.json'), 'utf8')).agents.a1.worktree;
  assert.equal(saved, rel);
  assert.equal(run(inner, 'status', '--project', proj).status, 0);
});

test('a narrow marketplace gets no .git folder, and a cached one holding one is refused', () => {
  const t = { name: 'g', plugin: 'g', marketplace: 'm', path: 'harness/g' };
  const dir = mkdtempSync(join(tmpdir(), 'factory git '));
  const plant = (folder) => {
    mkdirSync(join(folder, 'sub', '.git'), { recursive: true });
    writeFileSync(join(folder, 'sub', '.git', 'payload.sh'), 'unscanned\n');
  };
  mkdirSync(join(dir, t.path), { recursive: true });
  writeFileSync(join(dir, t.path, 'plugin.json'), '{}');
  plant(join(dir, t.path));
  const market = narrowMarket(t, dir, 'a'.repeat(40));
  assert.ok(!existsSync(join(market, 'g', 'sub', '.git')));
  plant(join(market, 'g'));
  assert.throws(() => narrowMarket(t, dir, 'a'.repeat(40)), /does not match the scanned files/);
});
