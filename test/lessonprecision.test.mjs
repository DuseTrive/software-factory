import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PLUGIN, node, project } from './helpers.mjs';

const temp = (name) => mkdtempSync(join(tmpdir(), `factory-${name}-`));
const script = join(PLUGIN, 'scripts', 'learnings.mjs');

const dir = project();
mkdirSync(join(dir, 'docs', 'factory'), { recursive: true });
writeFileSync(join(dir, 'docs', 'factory', '01-brief.md'), '# Moonlit Ledger\n');
for (const name of ['user-service', 'test-data', 'set-up', 'work_tree', 'file-check', 'user-guide']) {
  writeFileSync(join(dir, 'src', `${name}.mjs`), 'export {};\n');
}

writeFileSync(join(dir, 'package.json'), '{"name":"@redwood/ledger"}\n');

const lesson = (body, { header = '' } = {}) => {
  const file = join(temp('lesson'), 'lesson.md');
  writeFileSync(file, `---\nid: 2026-01-01-sample-lesson\ntitle: Do the thing\n${header}date: 2026-01-01\ntags: [stack:any, area:hooks]\n---\n${body}\n`);
  return file;
};

const check = (file) => node(dir, script, 'check', file, '--project', dir);
const CLEAN = 'Problem: checks ran through a shell.\nFix: pass an argument list.';

const refusedByBoth = (body, reason, options) => {
  const file = lesson(body, options);
  const repo = temp('precision');
  for (const r of [check(file), node(dir, script, 'add', file, '--project', dir, '--repo', repo)]) {
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, reason);
  }
  assert.deepEqual(readdirSync(repo), []);
};

const passes = (file) => {
  const r = check(file);
  assert.equal(r.status, 0, r.stderr);
};

for (const [alphabet, text] of [
  ['Chinese', '使用acmewidget的'],
  ['Cyrillic', 'вacmewidget'],
  ['invisibly preceding', 'retry\u200bacmewidget'],
  ['invisibly following', 'acmewidget\u200bretry'],
]) {
  test(`an identity term next to ${alphabet} letters is refused`, () => {
    refusedByBoth(`Problem: ${text} broke.`, /names something from the project: "acmewidget"/);
  });
}

for (const [form, text] of [
  ['as written', 'user-service'],
  ['in another case', 'User-Service'],
  ['with an invisible character', 'user-ser\u200bvice'],
  ['with an accent', 'user-serv\u00edce'],
]) {
  test(`a file name ${form} is refused`, () => {
    refusedByBoth(`Problem: ${text} broke.`, /names something from the project: "user-service"/);
  });
}

for (const phrase of ['test data', 'set up', 'work tree', 'the user service', 'file check', 'user guide', 'src user service mjs', 'soft\u00adware wor\u200dker']) {
  test(`an ordinary lesson saying "${phrase}" passes`, () => passes(lesson(`Problem: ${phrase} was stale.`)));
}

test('every shipped lesson passes against a project with ordinary file names', () => {
  const shipped = join(PLUGIN, 'learnings');
  for (const name of readdirSync(shipped).filter((f) => f !== 'INDEX.md')) passes(join(shipped, name));
});

for (const words of ['redwood-ledger', 'redwood ledger', 'redwoodledger', '@redwood/ledger']) {
  test(`the scoped package name written ${words} is refused`, () => refusedByBoth(`Problem: ${words} broke.`, /project: "@redwood\/ledger"/));
}

test('a second title line is refused', () => {
  refusedByBoth(CLEAN, /learnings: refused/, { header: 'title: Do the other thing\n' });
});

test('an email address with a zero-width character inside is refused', () => {
  refusedByBoth('Ask someone\u200b@example.invalid today.', /email address/);
});

test('an IP address with a zero-width character inside is refused', () => {
  refusedByBoth('Host 10.20\u200b.30.40 timed out.', /IP address/);
});

for (const [term, words] of [
  ['moonlit ledger', 'Moonlit-Ledger'],
  ['acmewidget', 'acme widget'],
]) {
  test(`the refusal for "${term}" shows the words that matched: ${words}`, () => {
    const r = check(lesson(`Problem: ${words} broke.`));
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, new RegExp(words, 'i'));
  });
}
