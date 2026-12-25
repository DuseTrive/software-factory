import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { PLUGIN, git, node, project } from './helpers.mjs';

const SCRIPT = join(PLUGIN, 'scripts', 'instincts.mjs');
const { parse, scrub } = await import(pathToFileURL(join(PLUGIN, 'scripts', 'learnings.mjs')));
const SLUG = 'check-before-retry';
const TEXT = 'Read the failure output before retrying a command';
const TAGS = 'stack:any,area:testing';

const temp = () => mkdtempSync(join(tmpdir(), 'factory-home-'));
function home() {
  const dir = temp();
  Object.assign(process.env, { FACTORY_CLAUDE_HOME: dir, HOME: dir, USERPROFILE: dir });
  return join(dir, 'factory', 'instincts.json');
}
const run = (dir, ...args) => {
  const r = node(dir, SCRIPT, ...args, '--project', dir);
  assert.doesNotMatch(r.stderr, /Cannot find module/);
  return r;
};
const ok = (dir, ...args) => {
  const r = run(dir, ...args);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const note = (dir, slug = SLUG, text = TEXT, tags = TAGS) => ok(dir, 'note', slug, '--text', text, '--tags', tags);
const twice = (dir, slug = SLUG, text = TEXT) => {
  note(dir, slug, text);
  ok(dir, 'note', slug);
};
const line = (dir, slug = SLUG) => ok(dir, 'list', '--min', '1').split('\n').find((l) => l.includes(slug)) ?? '';
const confidence = (dir, slug = SLUG) => Number(line(dir, slug).replace(slug, '').match(/\b\d\b/)?.[0] ?? 0);
const refused = (dir, pattern) => {
  const r = run(dir, 'promote', SLUG);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, pattern);
  assert.equal(parse(r.stdout), null);
};

test('instincts: a first sighting is stored in the project at confidence 1', () => {
  home();
  const dir = project();
  note(dir);
  assert.equal(confidence(dir), 1);
  assert.match(line(dir), new RegExp(TEXT));
  assert.ok(existsSync(join(dir, '.wrapup', 'instincts.json')));
});

test('instincts: each later note adds 1, up to 5', () => {
  home();
  const dir = project();
  note(dir);
  const seen = [2, 3, 4, 5, 6].map(() => {
    ok(dir, 'note', SLUG);
    return confidence(dir);
  });
  assert.deepEqual(seen, [2, 3, 4, 5, 5]);
});

test('instincts: against lowers confidence by 1', () => {
  home();
  const dir = project();
  twice(dir);
  ok(dir, 'against', SLUG);
  assert.equal(confidence(dir), 1);
});

test('instincts: against at confidence 1 removes the habit', () => {
  home();
  const dir = project();
  note(dir);
  ok(dir, 'against', SLUG);
  assert.equal(line(dir), '');
});

test('instincts: list shows confidence 2 and up, strongest first', () => {
  home();
  const dir = project();
  twice(dir, 'habit-middle');
  note(dir, 'habit-weak');
  twice(dir, 'habit-strong');
  ok(dir, 'note', 'habit-strong');
  const out = ok(dir, 'list');
  assert.doesNotMatch(out, /habit-weak/);
  assert.match(out, /habit-strong[\s\S]*habit-middle/);
});

test('instincts: list with nothing to show prints one line and succeeds', () => {
  home();
  assert.equal(ok(project(), 'list').trim().split('\n').length, 1);
});

test('instincts: promote prints a clean draft lesson once two projects reach 2', () => {
  home();
  const [one, two] = [project(), project()];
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
  const dir = project();
  twice(dir);
  refused(dir, /\b1\b/);
});

test('instincts: a second project at confidence 1 does not count', () => {
  home();
  const [one, two] = [project(), project()];
  twice(one);
  note(two);
  refused(one, /\b1\b/);
});

test('instincts: a worktree counts as the same project', () => {
  home();
  const dir = project();
  const tree = join(temp(), 'tree');
  git(dir, 'worktree', 'add', '-q', '-b', 'agent/x', tree);
  twice(dir);
  twice(tree);
  refused(dir, /\b1\b/);
});

test('instincts: two clones of one remote count as one project', () => {
  home();
  const [one, two] = [project(), project()];
  for (const dir of [one, two]) git(dir, 'remote', 'add', 'origin', 'https://example.invalid/someorg/gizmo.git');
  twice(one);
  twice(two);
  refused(one, /\b1\b/);
});

test('instincts: the shared file holds the slug and nothing from the project', () => {
  const shared = home();
  const dir = project();
  git(dir, 'remote', 'add', 'origin', 'https://example.invalid/someorg/gizmo.git');
  twice(dir);
  const stored = readFileSync(shared, 'utf8').toLowerCase();
  assert.ok(stored.includes(SLUG));
  for (const secret of [TEXT, ...TAGS.split(','), basename(dir), 'someorg', 'gizmo', 'example.invalid']) {
    assert.ok(!stored.includes(secret.toLowerCase()), secret);
  }
});

test('instincts: a slug naming something private stays in the project', () => {
  const shared = home();
  const slug = 'acmewidget-retry';
  const [one, two] = [project(), project()];
  twice(one, slug);
  twice(two, slug);
  assert.equal(confidence(one, slug), 2);
  assert.ok(!existsSync(shared) || !readFileSync(shared, 'utf8').includes('acmewidget'));
  assert.equal(run(one, 'promote', slug).status, 1);
});

test('instincts: promote refuses a draft the lesson scrubber refuses and says why', () => {
  home();
  const [one, two] = [project(), project()];
  for (const dir of [one, two]) twice(dir, SLUG, 'See https://example.invalid/fix first');
  refused(one, /URL/i);
});

for (const where of ['project', 'shared']) {
  test(`instincts: a damaged ${where} file stops the run and is left as it was`, () => {
    const shared = home();
    const dir = project();
    note(dir);
    const file = where === 'shared' ? shared : join(dir, '.wrapup', 'instincts.json');
    writeFileSync(file, '{ broken');
    const r = run(dir, 'note', SLUG);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /instincts\.json/);
    assert.doesNotMatch(r.stderr, /^\s+at /m);
    assert.equal(readFileSync(file, 'utf8'), '{ broken');
  });
}

const usage = (r) => {
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /usage:/i);
};
const habit = ['--text', TEXT, '--tags', TAGS];
const BAD = {
  'an unknown command': [['forget', SLUG]],
  'a malformed slug': ['ab', 'a'.repeat(61), 'Has-Capital', 'under_score', '../escape'].map((s) => ['note', s, ...habit]),
  'a first sighting without text': [['note', SLUG, '--tags', TAGS]],
  'a first sighting without tags': [['note', SLUG, '--text', TEXT]],
  'a minimum that is not a number': [['list', '--min', 'lots']],
};
for (const [name, calls] of Object.entries(BAD)) {
  test(`instincts: ${name} exits 2 with usage`, () => {
    home();
    const dir = project();
    for (const args of calls) usage(run(dir, ...args));
  });
}

test('instincts: a missing --project exits 2 with usage', () => {
  home();
  const r = node(temp(), SCRIPT, 'list');
  assert.doesNotMatch(r.stderr, /Cannot find module/);
  usage(r);
});
