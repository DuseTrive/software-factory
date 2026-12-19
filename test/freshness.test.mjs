import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { latestLts, floorsIn, pinsIn } = await import(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'freshness.mjs')));

test('latest LTS is the newest line already in LTS and not past its end', () => {
  const schedule = {
    v24: { lts: '2025-10-28', end: '2028-04-30' },
    v26: { lts: '2026-10-28', end: '2029-04-30' },
    v27: { end: '2027-06-01' },
    v28: { lts: '2027-10-26', end: '2030-04-30' },
  };
  assert.equal(latestLts(schedule, '2026-12-19'), 26);
  assert.equal(latestLts(schedule, '2026-10-01'), 24);
});

test('floors and pins are read from the docs', () => {
  assert.deepEqual(floorsIn('Needs Node 26 or newer and git. Node 24 or newer'), [26, 24]);
  const text = 'Anthropic skills (`anthropics/skills`, no tagged releases: pin a commit; checked at `c82f95b` on 2026-12-19), draw.io skill (`Agents365-ai/drawio-skill`, tag `v3.5.1` on 2026-12-19), Mermaid CLI (`@mermaid-js/mermaid-cli`).';
  assert.deepEqual(pinsIn(text), [{ repo: 'anthropics/skills', pinned: 'c82f95b' }, { repo: 'Agents365-ai/drawio-skill', pinned: 'v3.5.1' }]);
});
