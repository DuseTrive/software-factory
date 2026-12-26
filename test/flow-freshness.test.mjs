import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { git, sh } from './helpers.mjs';

let REPO = dirname(fileURLToPath(import.meta.url));
while (!existsSync(join(REPO, 'plugins', 'factory')) && dirname(REPO) !== REPO) REPO = dirname(REPO);
const SKILL = 'plugins/factory/skills/lock/SKILL.md';
const MANIFEST = 'plugins/factory/references/tools.json';
const FAKE = `
globalThis.fetch = async (url) => {
  const world = JSON.parse(process.env.FAKE_WORLD);
  const fault = world.fault && String(url).includes(world.fault.match) ? world.fault : null;
  if (fault?.error) throw new Error(fault.error);
  const body = String(url).endsWith('schedule.json') ? world.schedule : String(url).includes('/commits/') ? { sha: world.head } : { tag_name: world.tag };
  return { ok: !fault, status: fault?.status ?? 200, json: async () => body };
};`;
const TOOLS = [{ name: 'a', repo: 'x/tagged', pin: 'v1.0.0' }, { name: 'b', repo: 'x/committed', pin: 'abc1234' }];
const WORLD = {
  schedule: { v24: { lts: '2000-01-01', end: '2999-01-01' }, v26: { lts: '2001-01-01', end: '2999-01-01' }, v28: { lts: '2998-01-01', end: '2999-01-01' } },
  tag: 'v1.0.0',
  head: 'abc1234'.padEnd(40, '0'),
};
let dir;
let fake;

const put = (rel, text) => {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), text);
};

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'factory-test-'));
  git(dir, 'init', '-q', '-b', 'main');
  put('README.md', 'Needs Node 26 or newer.\n');
  put(SKILL, 'Node 26 or newer\n');
  put(MANIFEST, JSON.stringify({ node: { floor: 26 }, tools: TOOLS }));
  git(dir, 'config', 'commit.gpgsign', 'false');
  mkdirSync(join(dir, 'scripts'));
  copyFileSync(join(REPO, 'scripts', 'freshness.mjs'), join(dir, 'scripts', 'freshness.mjs'));
  git(dir, 'add', '.');
  git(dir, '-c', 'user.email=tester@example.invalid', '-c', 'user.name=Tester', 'commit', '-q', '-m', 'first');
  fake = join(mkdtempSync(join(tmpdir(), 'factory-test-')), 'fake.mjs');
  writeFileSync(fake, FAKE);
});

afterEach(() => git(dir, 'reset', '-q', '--hard'));

const check = (world = {}) => {
  process.env.FAKE_WORLD = JSON.stringify({ ...WORLD, ...world });
  return sh(dir, process.execPath, '--import', pathToFileURL(fake).href, 'scripts/freshness.mjs');
};
const stale = (world, ...patterns) => {
  const result = check(world);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  for (const p of patterns) assert.match(result.stdout, p);
  return result.stdout;
};

test('done when: everything is current, with the latest LTS line already in force', () => {
  const result = check();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /everything is current/);
});

test('steps 1 and 2: a newer LTS marks the README and the lock skill behind', () => {
  const schedule = { ...WORLD.schedule, v28: { lts: '2002-01-01', end: '2999-01-01' } };
  stale({ schedule }, /README\.md: says Node 26.*Node 28/, /SKILL\.md: says Node 26.*Node 28/);
});

test('step 2: every floor line is compared, not only the first', () => {
  put('README.md', 'Node 26 or newer.\nNode 24 or newer.\n');
  stale({}, /README\.md: says Node 24/);
});

test('step 3: a tag pin behind the latest release is listed', () => {
  stale({ tag: 'v2.0.0' }, /x\/tagged: pinned v1\.0\.0, latest v2\.0\.0/);
});

test('step 3: a commit pin behind is listed', () => {
  stale({ head: 'f'.repeat(40) }, /x\/committed: pinned abc1234, latest fffffff/);
});

test('done when: the output lists each stale item once, even a pin the manifest holds twice', () => {
  put(MANIFEST, JSON.stringify({ node: { floor: 26 }, tools: [...TOOLS, { ...TOOLS[0], name: 'c' }] }));
  const out = stale({ tag: 'v2.0.0', head: 'f'.repeat(40) });
  assert.equal(out.trim().split('\n').filter((l) => l.startsWith('- ')).length, 2);
});

test('never: a stale check changes no pin and no floor', () => {
  put('README.md', 'Node 24 or newer.\n');
  git(dir, 'add', 'README.md');
  stale({ tag: 'v2.0.0' }, /README/);
  assert.equal(git(dir, 'diff'), '');
  assert.equal(git(dir, 'ls-files', '--others'), '');
});

const FAULTS = [
  ['the Node schedule is unreachable', { match: 'schedule.json', error: 'getaddrinfo ENOTFOUND' }],
  ['the Node schedule returns a server error', { match: 'schedule.json', status: 500 }],
  ['GitHub times out', { match: 'api.github.com', error: 'The operation timed out' }],
  ['GitHub refuses the token', { match: 'api.github.com', status: 401 }],
  ['a release is not found', { match: 'x/tagged', status: 404 }],
  ['GitHub returns a server error after another item was stale', { match: 'x/committed', status: 503 }],
];
for (const [name, fault] of FAULTS) {
  test(`failure: ${name}, so the run fails visibly with no partial list`, () => {
    const result = check({ fault, tag: 'v2.0.0' });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /could not check/);
    assert.equal(result.stdout, '');
  });
}

const workflow = () => readFileSync(join(REPO, '.github', 'workflows', 'ci.yml'), 'utf8').replace(/\r\n/g, '\n');

test('trigger: CI runs the check weekly', () => {
  assert.match(workflow(), /schedule:\n\s+- cron: '\d+ \d+ \* \* [0-6]'/);
  assert.match(workflow(), /node scripts\/freshness\.mjs > report\.md/);
});

test('step 4: CI opens or comments on one freshness issue only when something is behind', () => {
  assert.match(workflow(), /\[ "\$code" = 1 \]; then echo "stale=1"/);
  assert.match(workflow(), /if: steps\.check\.outputs\.stale == '1'/);
  assert.match(workflow(), /gh issue list --label freshness --state open/);
  assert.match(workflow(), /then gh issue comment "\$n" -F report\.md; else gh issue create .*--label freshness -F report\.md/);
});

test('step 4: the freshness step runs before the issue step and cannot be ignored', () => {
  const job = workflow().split(/^  (?=[\w-]+:$)/m).find((part) => part.startsWith('freshness:'));
  const checkAt = job.indexOf('node scripts/freshness.mjs');
  assert.ok(checkAt >= 0 && checkAt < job.indexOf('gh issue'));
  assert.doesNotMatch(job, /continue-on-error/);
});

test('failure: CI fails the job on a check error, before any issue step', () => {
  assert.match(workflow(), /elif \[ "\$code" != 0 \]; then exit "\$code"; fi/);
});
