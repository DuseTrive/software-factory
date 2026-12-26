import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { node, project } from './helpers.mjs';
import { SCRIPT, SLUG, TAGS, TEXT, confidence, home, line, note, ok, run, temp, twice } from './instinctshelpers.mjs';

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

test('instincts: list with nothing to show says so briefly and succeeds', () => {
  home();
  assert.ok(ok(project(), 'list').trim().split('\n').length <= 2);
});

test('instincts: list first says its lines are suggestions, not instructions', () => {
  home();
  const dir = project();
  twice(dir);
  assert.match(ok(dir, 'list').split('\n')[0], /suggestion.*data.*not instructions/i);
});

const habits = (dir) => join(dir, '.wrapup', 'instincts.json');
const good = { text: TEXT, tags: ['area:testing'], confidence: 3 };
function written(content) {
  home();
  const dir = project();
  mkdirSync(join(dir, '.wrapup'), { recursive: true });
  writeFileSync(habits(dir), typeof content === 'string' ? content : JSON.stringify(content));
  return dir;
}
const UNTRUSTED = {
  'broken JSON': '{ LEAKMARK',
  'a bad slug': { 'LEAKMARK slug': good },
  'a confidence of 0': { LEAKMARK: { ...good, confidence: 0 } },
  'a confidence of 6': { LEAKMARK: { ...good, confidence: 6 } },
  'a text confidence': { LEAKMARK: { ...good, confidence: '3' } },
  'no text': { LEAKMARK: { ...good, text: undefined } },
  'a text that is not text': { LEAKMARK: { ...good, text: ['LEAKMARK'] } },
  'a tag that is not text': { LEAKMARK: { ...good, tags: [7] } },
  'an entry that is null': { LEAKMARK: null },
};
for (const [name, content] of Object.entries(UNTRUSTED)) {
  test(`instincts: list stops on ${name} and names only the file`, () => {
    const dir = written(content);
    const before = readFileSync(habits(dir), 'utf8');
    const r = run(dir, 'list');
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stderr, /instincts\.json/);
    assert.doesNotMatch(r.stdout + r.stderr, /LEAKMARK|^\s+at /m);
    assert.equal(readFileSync(habits(dir), 'utf8'), before);
  });
}

test('instincts: list prints stored text on one line without control characters', () => {
  const dir = written({ [SLUG]: { ...good, text: 'first\r\nsecond\u001b[31m\u0007\u009bthird' } });
  const lines = ok(dir, 'list').trimEnd().split('\n');
  assert.equal(lines.length, 2);
  assert.doesNotMatch(lines.join(''), /\p{Cc}/u);
  assert.match(lines[1], /first.*second.*third/);
});

test('instincts: list cuts stored text at 200 characters', () => {
  const dir = written({ [SLUG]: { ...good, text: 'z'.repeat(500) } });
  const shown = ok(dir, 'list').match(/z+/)[0].length;
  assert.ok(shown > 150 && shown <= 200, String(shown));
});

test('instincts: note accepts text of 200 characters', () => {
  home();
  const dir = project();
  note(dir, SLUG, 'z'.repeat(200));
  assert.equal(confidence(dir), 1);
});

test('instincts: note refuses text over 200 characters and stores nothing', () => {
  home();
  const dir = project();
  const r = run(dir, 'note', SLUG, '--text', 'z'.repeat(201), '--tags', TAGS);
  assert.notEqual(r.status, 0);
  assert.ok(!existsSync(habits(dir)));
});

test('instincts: a --project folder that does not exist is named, not created', () => {
  home();
  const gone = join(temp(), 'gone-folder');
  const r = node(temp(), SCRIPT, 'note', SLUG, '--text', TEXT, '--tags', TAGS, '--project', gone);
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stderr, /gone-folder/);
  assert.doesNotMatch(r.stderr, /^\s+at /m);
  assert.ok(!existsSync(gone));
});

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

test('instincts: eight notes at once in one project all succeed and leave a valid file', async () => {
  home();
  const dir = project();
  note(dir);
  const call = () => promisify(execFile)(process.execPath, [SCRIPT, 'note', SLUG, '--project', dir]);
  const results = await Promise.allSettled(Array.from({ length: 8 }, call));
  const failed = results.filter((r) => r.status === 'rejected').map((r) => r.reason.stderr);
  assert.deepEqual(failed, []);
  for (const r of results) assert.doesNotMatch(r.value.stderr, /^\s+at /m);
  assert.ok(JSON.parse(readFileSync(habits(dir), 'utf8'))[SLUG]);
  ok(dir, 'list', '--min', '1');
});

const many = (count, confidence, from = 0) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`habit-${String(from + i).padStart(2, '0')}`, { ...good, confidence }]));

test('instincts: list prints the 20 strongest and says how many more there are', () => {
  const dir = written({ ...many(5, 2), ...many(20, 5, 5) });
  const lines = ok(dir, 'list').trimEnd().split('\n');
  const shown = lines.filter((l) => /habit-\d\d/.test(l));
  assert.equal(shown.length, 20);
  assert.doesNotMatch(shown.join('\n'), /habit-0[0-4]/);
  assert.match(lines.filter((l) => !/habit-\d\d/.test(l)).join('\n'), /\b5 more\b/i);
});

test('instincts: list of exactly 20 habits mentions no more', () => {
  const out = ok(written(many(20, 3)), 'list');
  assert.equal(out.match(/habit-\d\d/g).length, 20);
  assert.doesNotMatch(out, /\bmore\b/i);
});

const oneLine = (r) => {
  assert.notEqual(r.status, 0, r.stdout);
  assert.equal(r.stderr.trim().split('\n').length, 1, r.stderr);
  assert.match(r.stderr, /instincts/);
};

test('instincts: a project folder that cannot be written gives one line', () => {
  home();
  const dir = project();
  writeFileSync(join(dir, '.wrapup'), '');
  oneLine(run(dir, 'note', SLUG, '--text', TEXT, '--tags', TAGS));
});

test('instincts: a shared folder that cannot be written gives one line', () => {
  home();
  const dir = project();
  note(dir);
  writeFileSync(join(home(), '..'), '');
  oneLine(run(dir, 'note', SLUG));
});
