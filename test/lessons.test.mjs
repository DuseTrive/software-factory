import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { PLUGIN, git, locked, node, project } from './helpers.mjs';

const { find, load, parse, scrub, privateTerms } = await import(pathToFileURL(join(PLUGIN, 'scripts', 'learnings.mjs')));

const lesson = (body, tags = 'stack:any, area:hooks') => `---\nid: 2026-01-01-sample-lesson\ntitle: Do the thing\ndate: 2026-01-01\ntags: [${tags}]\n---\n${body}\n`;

test('lessons: shipped ones are clean and can be pulled by tag', () => {
  const all = load();
  assert.ok(all.length >= 4);
  for (const l of all) assert.deepEqual(scrub(readFileSync(join(PLUGIN, 'learnings', `${l.id}.md`), 'utf8'), []), []);
  assert.ok(find(all, ['stack:rust', 'area:hooks']).length >= 1);
  assert.equal(find(all, ['area:nothing']).length, 0);
});

test('lessons: anything from the project is refused', () => {
  const dir = locked();
  mkdirSync(join(dir, 'src', 'billing'), { recursive: true });
  writeFileSync(join(dir, 'src', 'billing', 'invoice_totals.py'), 'x = 1\n');
  git(dir, 'add', '.');
  const terms = privateTerms(dir);
  const refused = (text) => scrub(text, terms).length > 0;
  assert.deepEqual(scrub(lesson('Problem: checks ran through a shell.\nFix: pass an argument list.'), terms), []);
  assert.ok(refused(lesson('Problem: the AcmeWidget sync failed.')));
  assert.ok(refused(lesson('Problem: see invoice_totals for the bug.')));
  assert.ok(refused(lesson('Problem: src/billing/invoice_totals.py is too long.')));
  assert.ok(refused(lesson('Fix:\n```\nx = 1\n```')));
  assert.ok(refused(lesson('See https://example.invalid/page for more.')));
  assert.ok(refused(lesson('Ask tester@example.invalid.')));
  assert.ok(refused(lesson(`Key ${'Zq9'.repeat(10)} was used.`)));
  assert.ok(refused(lesson('Host 10.20.30.40 timed out.')));
  assert.ok(refused(lesson('Fine body.', 'colour:blue')));
  assert.ok(refused('no frontmatter'));
  assert.equal(parse(lesson('x')).tags.length, 2);
});

test('lessons: add refuses a dirty lesson and files a clean one with an index', () => {
  const dir = locked();
  const repo = mkdtempSync(join(tmpdir(), 'factory-repo-'));
  const script = join(PLUGIN, 'scripts', 'learnings.mjs');
  const dirty = join(tmpdir(), `dirty-${process.pid}.md`);
  const clean = join(tmpdir(), `clean-${process.pid}.md`);
  writeFileSync(dirty, lesson('Problem: AcmeWidget broke.'));
  writeFileSync(clean, lesson('Problem: a general one.\nFix: a general fix.'));
  assert.equal(node(dir, script, 'add', dirty, '--project', dir, '--repo', repo).status, 1);
  assert.equal(existsSync(join(repo, 'plugins')), false);
  assert.equal(node(dir, script, 'add', clean, '--project', dir, '--repo', repo).status, 0);
  assert.match(readFileSync(join(repo, 'plugins/factory/learnings/INDEX.md'), 'utf8'), /area:hooks/);
});
