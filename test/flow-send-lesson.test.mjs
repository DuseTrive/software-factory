import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { PLUGIN, git, locked, node } from './helpers.mjs';

const temp = (name) => mkdtempSync(join(tmpdir(), `factory-${name}-`));
const script = join(PLUGIN, 'scripts', 'learnings.mjs');

const dir = locked({ owner: 'Quentin Vale', privateTerms: ['acmewidget'] });
git(dir, 'remote', 'add', 'origin', 'https://example.invalid/bluebarn/nightjar.git');
git(dir, 'config', 'user.name', 'Harriet Quill');
git(dir, 'config', 'user.email', 'hquill@example.invalid');
mkdirSync(join(dir, 'docs', 'factory'), { recursive: true });
writeFileSync(join(dir, 'docs', 'factory', '01-brief.md'), '# Moonlit Ledger\n');
mkdirSync(join(dir, 'src', 'vat'));
writeFileSync(join(dir, 'src', 'vat', 'invoice_totals.py'), 'x = 1\n');

const clone = temp('clone');
git(clone, 'init', '-q', '-b', 'learn/sample');
const shelf = join(clone, 'plugins', 'factory', 'learnings');

const lesson = (body, { id = '2026-01-01-sample-lesson', extra = '', date = '2026-01-01' } = {}) => {
  const file = join(temp('lesson'), 'lesson.md');
  writeFileSync(file, `---\nid: ${id}\ntitle: Do the thing\ndate: ${date}\ntags: [stack:any, area:hooks]\n${extra}---\n${body}\n`);
  return file;
};

const check = (file) => node(dir, script, 'check', file, '--project', dir);
const add = (file, repo = clone) => node(dir, script, 'add', file, '--project', dir, '--repo', repo);
const CLEAN = 'Problem: checks ran through a shell.\nFix: pass an argument list.';

const refused = (file, reason) => {
  const r = check(file);
  assert.equal(r.status, 1, r.stdout);
  assert.ok(r.stderr.includes(reason), r.stderr);
};

for (const [source, term] of [
  ['the project name', basename(dir).toLowerCase()],
  ['the remote owner', 'bluebarn'],
  ['the remote repository', 'nightjar'],
  ['the owner', 'quentin vale'],
  ['a config term', 'acmewidget'],
  ['the brief title', 'moonlit ledger'],
  ['the git user name', 'harriet quill'],
  ['the git email', 'hquill@example.invalid'],
  ['a file name', 'invoice_totals'],
  ['a file path', 'src/vat/invoice_totals.py'],
]) {
  test(`steps 1-2: a lesson naming ${source} is refused`, () => {
    refused(lesson(`Problem: ${term} broke.`), `names something from the project: "${term}"`);
  });
}

for (const [kind, body, reason] of [
  ['a code block', 'Fix:\n```\nx = 1\n```', 'code block'],
  ['long inline code', `Fix: \`${'a + '.repeat(20)}a\``, 'long inline code'],
  ['a URL', 'See https://example.invalid/page today.', 'URL'],
  ['an email', 'Ask someone@example.invalid today.', 'email address'],
  ['an IP', 'Host 10.20.30.40 timed out.', 'IP address'],
  ['a GUID', 'Id 123e4567-e89b-12d3-a456-426614174000 failed.', 'GUID'],
  ['a token-like string', `Key ${'Zq9'.repeat(10)} was used.`, 'token-like string'],
  ['a Windows path', 'Look in C:\\temp\\notes today.', 'absolute or home path'],
  ['a home path', 'Look in ~/notes today.', 'absolute or home path'],
  ['a Unix path', 'Look in /etc/hosts today.', 'absolute or home path'],
]) {
  test(`step 2: a lesson with ${kind} is refused`, () => refused(lesson(body), reason));
}

test('step 2: a refused lesson is not filed', () => {
  const repo = temp('refused');
  assert.equal(add(lesson('Problem: acmewidget broke.'), repo).status, 1);
  assert.deepEqual(readdirSync(repo), []);
});

test('step 2: a general lesson passes the check', () => {
  const r = check(lesson(CLEAN));
  assert.equal(r.status, 0, r.stderr);
});

test('step 3 and Done when: the lesson is filed in the clone and indexed', () => {
  const file = lesson(CLEAN);
  const r = add(file);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(shelf, '2026-01-01-sample-lesson.md'), 'utf8'), readFileSync(file, 'utf8'));
  assert.match(readFileSync(join(shelf, 'INDEX.md'), 'utf8'), /\| `area:hooks` \| 2026-01-01-sample-lesson \|/);
});

test('step 3: the same lesson cannot be filed twice', () => {
  const repo = temp('twice');
  assert.equal(add(lesson(CLEAN), repo).status, 0);
  const again = add(lesson('Problem: another.\nFix: another.'), repo);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already exists/);
});

test('step 4: the script commits nothing, leaving the pull request to the owner', () => {
  const repo = temp('owner');
  git(repo, 'init', '-q', '-b', 'learn/sample');
  assert.equal(add(lesson(CLEAN), repo).status, 0);
  assert.equal(git(repo, 'rev-list', '--all'), '');
  assert.equal(git(repo, 'diff', '--cached', '--name-only'), '');
});

test('Never: only the lesson and the index land in the clone', () => {
  const repo = temp('only');
  assert.equal(add(lesson(CLEAN), repo).status, 0);
  const written = readdirSync(repo, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
  assert.deepEqual(written.sort(), ['2026-01-01-sample-lesson.md', 'INDEX.md']);
});

for (const [where, options] of [
  ['an extra header line', { extra: 'source: acmewidget\n' }],
  ['the date header', { date: 'acmewidget' }],
]) {
  test(`Never: a project term in ${where} does not reach the clone`, () => {
    const repo = temp('header');
    add(lesson(CLEAN, options), repo);
    const filed = join(repo, 'plugins', 'factory', 'learnings', '2026-01-01-sample-lesson.md');
    assert.doesNotMatch(existsSync(filed) ? readFileSync(filed, 'utf8') : '', /acmewidget/);
  });
}
