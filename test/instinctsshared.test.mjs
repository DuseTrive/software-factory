import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { PLUGIN, git } from './helpers.mjs';
import { SCRIPT, SLUG, TAGS, TEXT, confidence, fresh, home, marks, note, ok, parse, refused, scrub, temp, twice } from './instinctshelpers.mjs';

test('instincts: promote prints a clean draft lesson once two projects reach 2', () => {
  home();
  const [one, two] = [fresh(), fresh()];
  twice(one);
  twice(two);
  const lessons = join(PLUGIN, 'learnings');
  const shipped = () => (existsSync(lessons) ? readdirSync(lessons).map((f) => f + readFileSync(join(lessons, f), 'utf8')) : []);
  const before = shipped();
  const out = ok(two, 'promote', SLUG);
  const lesson = parse(out);
  assert.deepEqual(scrub(out, []), []);
  assert.ok(lesson.id.endsWith(`-${SLUG}`));
  assert.deepEqual(lesson.tags, TAGS.split(','));
  assert.ok(lesson.body.includes(TEXT));
  assert.deepEqual(shipped(), before);
});

test('instincts: promote refuses a habit seen in one project and says the count', () => {
  home();
  const dir = fresh();
  twice(dir);
  refused(dir, /\b1\b/);
});

test('instincts: a second project at confidence 1 does not count', () => {
  home();
  const [one, two] = [fresh(), fresh()];
  twice(one);
  note(two);
  refused(one, /\b1\b/);
});

test('instincts: a worktree counts as the same project', () => {
  const store = home();
  const dir = fresh();
  const tree = join(temp(), 'tree');
  git(dir, 'worktree', 'add', '-q', '-b', 'agent/x', tree);
  twice(dir);
  twice(tree);
  assert.equal(marks(store).length, 1);
});

test('instincts: clones with ssh and https remotes are one project', () => {
  const store = home();
  const one = fresh();
  const two = join(temp(), 'copy');
  git(one, 'clone', '-q', one, two);
  git(one, 'remote', 'add', 'origin', 'https://example.invalid/someorg/gizmo.git');
  git(two, 'remote', 'set-url', 'origin', 'git@other.invalid:elsewhere/fork.git');
  twice(one);
  twice(two);
  assert.equal(marks(store).length, 1);
});

test('instincts: adding a remote later does not make a second project', () => {
  const store = home();
  const dir = fresh();
  twice(dir);
  git(dir, 'remote', 'add', 'origin', 'https://example.invalid/someorg/gizmo.git');
  ok(dir, 'note', SLUG);
  assert.equal(marks(store).length, 1);
});

const UNCOUNTED = {
  'without git': () => temp(),
  'without a commit': () => {
    const dir = temp();
    git(dir, 'init', '-q');
    return dir;
  },
};
for (const [name, make] of Object.entries(UNCOUNTED)) {
  test(`instincts: a project ${name} keeps the habit but counts for nothing`, () => {
    const store = home();
    const dir = make();
    twice(dir);
    assert.equal(confidence(dir), 2);
    assert.deepEqual(marks(store), []);
  });
}

test('instincts: the shared store is empty files under hashed names only', () => {
  const store = home();
  const dir = fresh();
  twice(dir);
  assert.deepEqual(readdirSync(join(store, '..')), ['instincts']);
  assert.equal(marks(store).length, 1);
  assert.match(marks(store)[0], /^[0-9a-f]{32,}\/[0-9a-f]{32,}$/);
  assert.equal(readFileSync(join(store, marks(store)[0]), 'utf8'), '');
});

test('instincts: eight projects noting at once leave eight entries', async () => {
  const store = home();
  const dirs = Array.from({ length: 8 }, fresh);
  for (const dir of dirs) note(dir);
  await Promise.all(dirs.map((dir) => promisify(execFile)(process.execPath, [SCRIPT, 'note', SLUG, '--project', dir])));
  assert.equal(marks(store).length, 8);
});

test('instincts: against removes the entry only once confidence is below 2', () => {
  const store = home();
  const dir = fresh();
  twice(dir);
  ok(dir, 'note', SLUG);
  ok(dir, 'against', SLUG);
  assert.equal(marks(store).length, 1);
  ok(dir, 'against', SLUG);
  assert.deepEqual(marks(store), []);
});

test('instincts: reaching 2 again adds the entry back', () => {
  const store = home();
  const dir = fresh();
  twice(dir);
  ok(dir, 'against', SLUG);
  ok(dir, 'note', SLUG);
  assert.equal(marks(store).length, 1);
});

test('instincts: a private slug is counted but never promoted', () => {
  const store = home();
  const [one, two] = [fresh(), fresh()];
  const slug = basename(one).toLowerCase();
  twice(one, slug);
  twice(two, slug);
  assert.equal(marks(store).length, 2);
  refused(one, /names something from the project/, slug);
});

test('instincts: promote refuses a draft the lesson scrubber refuses and says why', () => {
  home();
  const [one, two] = [fresh(), fresh()];
  for (const dir of [one, two]) twice(dir, SLUG, 'See https://example.invalid/fix first');
  refused(one, /URL/i);
});
