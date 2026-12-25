import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../plugins/factory/references/tools.json', import.meta.url), 'utf8'));

function problems(tools) {
  const out = [];
  const first = new Map();
  for (const t of tools.filter((x) => x.repo && x.commit)) {
    if (/^[0-9a-f]{7,40}$/.test(t.pin) && !(/^[0-9a-f]{40}$/.test(t.commit) && t.commit.startsWith(t.pin))) out.push(`${t.name}: pin does not start its commit`);
    const seen = first.get(t.repo) ?? first.set(t.repo, t).get(t.repo);
    if (seen.pin !== t.pin || seen.commit !== t.commit) out.push(`${t.name}: differs from ${seen.name} in the same repo`);
  }
  return out;
}

test('commit pins match their commit, and one repo has one pin and commit', () => {
  assert.deepEqual(problems(manifest.tools), []);
  const good = { name: 'a', repo: 'o/r', pin: '1234567', commit: '1234567'.padEnd(40, '0') };
  assert.deepEqual(problems([good]), []);
  assert.equal(problems([{ ...good, pin: '7654321' }]).length, 1);
  assert.equal(problems([{ ...good, commit: '1234567' }]).length, 1);
  assert.equal(problems([good, { ...good, name: 'b', commit: '1234567'.padEnd(40, '1') }]).length, 1);
});
