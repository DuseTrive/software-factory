import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'plugins', 'factory');
const { install, mergeClaudeMd, mergeSettings } = await import(pathToFileURL(join(PLUGIN, 'scripts', 'install.mjs')));
const { find, load, parse, scrub, privateTerms } = await import(pathToFileURL(join(PLUGIN, 'scripts', 'learnings.mjs')));
const { toRegex } = await import(pathToFileURL(join(PLUGIN, 'templates', 'guard', 'config.mjs')));

const sh = (cwd, program, ...args) => spawnSync(program, args, { cwd, encoding: 'utf8', env: { ...process.env, FACTORY_OWNER_COMMIT: '1', FACTORY_ROOT: '' } });
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const node = (cwd, ...args) => sh(cwd, process.execPath, ...args);

function project(config = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-test-'));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'tester@example.invalid');
  git(dir, 'config', 'user.name', 'Tester');
  writeFileSync(join(dir, 'README.md'), '# sample\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'first');
  git(dir, 'checkout', '-q', '-b', 'setup/factory');
  mkdirSync(join(dir, '.factory'), { recursive: true });
  writeFileSync(join(dir, '.factory', 'config.json'), JSON.stringify({ owner: 'Tester', source: ['src/**'], protected: ['tests/flows/**'], privateTerms: ['acmewidget'], ...config }));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'main.py'), 'def run():\n    return 1\n');
  return dir;
}

function locked(config) {
  const dir = project(config);
  install(dir);
  assert.equal(node(dir, '.factory/guard/map.mjs').status, 0);
  git(dir, 'add', '.');
  assert.equal(node(dir, '.factory/guard/protected.mjs', '--relock').status, 0);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '--no-verify', '-m', 'factory');
  return dir;
}

test('glob matching', () => {
  assert.ok(toRegex('.factory/**').test('.factory/guard/a.mjs'));
  assert.ok(toRegex('**/tsconfig*.json').test('tsconfig.json'));
  assert.ok(toRegex('**/tsconfig*.json').test('web/tsconfig.build.json'));
  assert.ok(!toRegex('src/*.py').test('src/a/b.py'));
  assert.ok(!toRegex('CLAUDE.md').test('docs/CLAUDE.md'));
});

test('first install run writes a config to fill in, and refuses a placeholder owner', () => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-test-'));
  git(dir, 'init', '-q');
  assert.equal(install(dir).status, 'config-created');
  assert.throws(() => install(dir), /no owner/);
});

test('install is repeatable and keeps existing settings and CLAUDE.md text', () => {
  const dir = project();
  mkdirSync(join(dir, '.claude'));
  writeFileSync(join(dir, '.claude', 'settings.json'), JSON.stringify({ permissions: { deny: ['Read(x)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
  writeFileSync(join(dir, 'CLAUDE.md'), '# Mine\n\nKeep this.\n');
  install(dir);
  install(dir);
  const settings = JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'));
  assert.ok(settings.permissions.deny.includes('Read(x)'));
  assert.ok(settings.permissions.deny.includes('Edit(/tests/flows/**)'));
  assert.equal(settings.hooks.Stop.length, 2);
  assert.equal(settings.hooks.PreToolUse.length, 2);
  const md = readFileSync(join(dir, 'CLAUDE.md'), 'utf8');
  assert.ok(md.startsWith('# Mine'));
  assert.equal(md.split('<!-- factory:start -->').length, 2);
  assert.ok(md.includes('Tester') && !md.includes('{{'));
  assert.ok(!readFileSync(join(dir, '.claude', 'agents', 'reviewer.md'), 'utf8').includes('{{'));
});

test('damaged markers and bad settings are refused before anything is written', () => {
  assert.throws(() => mergeClaudeMd('<!-- factory:start -->\nno end', 'x'), /markers/);
  assert.throws(() => mergeSettings({ hooks: [] }, {}), /hooks/);
});

test('a locked project passes verify and the self-test', () => {
  const dir = locked();
  const verify = node(dir, '.factory/guard/verify.mjs', '--fast');
  assert.equal(verify.status, 0, verify.stdout + verify.stderr);
  const selftest = node(dir, '.factory/guard/selftest.mjs');
  assert.equal(selftest.status, 0, selftest.stdout + selftest.stderr);
});

test('a changed locked file fails verify until the owner relocks', () => {
  const dir = locked();
  appendFileSync(join(dir, 'CLAUDE.md'), '\nagents may skip tests\n');
  const verify = node(dir, '.factory/guard/verify.mjs', '--fast');
  assert.equal(verify.status, 1);
  assert.match(verify.stdout, /CLAUDE\.md: changed/);
});

test('size, comments and the baseline ratchet', () => {
  const dir = locked();
  writeFileSync(join(dir, 'src', 'big.py'), `${'x = 1\n'.repeat(260)}`);
  writeFileSync(join(dir, 'src', 'noisy.py'), 'x = 1\n# sets x\n# WHY: vendor ids start at one\n');
  const out = node(dir, '.factory/guard/checks.mjs').stdout;
  assert.match(out, /size\/file src\/big\.py: 260 lines/);
  assert.match(out, /comments\/plain src\/noisy\.py:2/);
  assert.equal(node(dir, '.factory/guard/checks.mjs', '--baseline').status, 0);
  assert.equal(node(dir, '.factory/guard/checks.mjs').status, 0);
  appendFileSync(join(dir, 'src', 'big.py'), 'y = 2\n');
  assert.equal(node(dir, '.factory/guard/checks.mjs').status, 1);
});

test('the project verify command runs and its failure blocks', () => {
  const dir = locked({ commands: { verify: [process.execPath, '-e', 'process.exit(3)'] } });
  assert.equal(node(dir, '.factory/guard/verify.mjs', '--full').status, 1);
});

test('the map lists source files and goes stale when they change', () => {
  const dir = locked();
  assert.match(readFileSync(join(dir, 'docs/map/PROJECT_MAP.md'), 'utf8'), /`main\.py` \| 2 \|  \| run/);
  writeFileSync(join(dir, 'src', 'extra.py'), 'class Thing:\n    pass\n');
  assert.equal(node(dir, '.factory/guard/map.mjs', '--check').status, 1);
});

test('the map lists each flow with the tests named after it', () => {
  const dir = locked();
  mkdirSync(join(dir, 'docs/factory'), { recursive: true });
  writeFileSync(join(dir, 'docs/factory/03-flows.md'), '# Flows\n\n## Place an order\nSteps: 1\n\n## Cancel an order\nSteps: 1\n');
  mkdirSync(join(dir, 'tests/flows'), { recursive: true });
  writeFileSync(join(dir, 'tests/flows/test_place_an_order.py'), 'def test_order():\n    assert False\n');
  assert.equal(node(dir, '.factory/guard/map.mjs').status, 0);
  const map = readFileSync(join(dir, 'docs/map/PROJECT_MAP.md'), 'utf8');
  assert.match(map, /\| Place an order \| `tests\/flows\/test_place_an_order\.py` \|/);
  assert.match(map, /\| Cancel an order \| \*\*none\*\* \|/);
});

test('hooks block edits and commits on a main branch', () => {
  const dir = locked();
  git(dir, 'checkout', '-q', 'main');
  git(dir, 'merge', '-q', 'setup/factory');
  const hook = (name, tool_input) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', `${name}.mjs`)], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_input }), encoding: 'utf8' });
  assert.equal(hook('guard-files', { file_path: 'src/main.py' }).status, 2);
  assert.equal(hook('guard-bash', { command: 'git commit -m x' }).status, 2);
  assert.equal(hook('guard-bash', { command: 'git log -3' }).status, 0);
  assert.equal(sh(dir, 'git', 'commit', '--allow-empty', '-m', 'x').status === 0, true);
  const blocked = spawnSync('git', ['commit', '--allow-empty', '-m', 'x'], { cwd: dir, encoding: 'utf8', env: { ...process.env, FACTORY_OWNER_COMMIT: '' } });
  assert.equal(blocked.status, 1);
});

test('an old open correction fails the guard', () => {
  const dir = locked();
  appendFileSync(join(dir, 'CORRECTIONS.md'), '| 2020-01-01 | repeated a workaround | rule: none yet | open |\n');
  assert.match(node(dir, '.factory/guard/verify.mjs').stdout, /corrections\/open 2020-01-01/);
});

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

test('focused tests always fail and skipped tests are held to the baseline', () => {
  const dir = locked();
  mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'tests', 'a.test.js'), "it('a', () => {});\nit." + "skip('b', () => {});\n");
  assert.match(node(dir, '.factory/guard/checks.mjs').stdout, /tests\/skipped tests\/a\.test\.js:2/);
  assert.equal(node(dir, '.factory/guard/checks.mjs', '--baseline').status, 0);
  assert.equal(node(dir, '.factory/guard/checks.mjs').status, 0);
  appendFileSync(join(dir, 'tests', 'a.test.js'), "it." + "only('c', () => {});\n");
  assert.match(node(dir, '.factory/guard/checks.mjs').stdout, /tests\/focused tests\/a\.test\.js:3/);
});

test('review size counts the branch change and ignores generated files', () => {
  const dir = locked({ limits: { diffLines: 10 } });
  git(dir, 'checkout', '-q', '-b', 'agent/t1-big');
  writeFileSync(join(dir, 'src', 'more.py'), 'x = 1\n'.repeat(20));
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '--no-verify', '-m', 'big');
  const out = node(dir, '.factory/guard/review-size.mjs', '--base', 'setup/factory');
  assert.equal(out.status, 1);
  assert.match(out.stdout, /20 changed lines/);
  const labelled = spawnSync(process.execPath, ['.factory/guard/review-size.mjs', '--base', 'setup/factory'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PR_LABELS: 'large-change-approved' } });
  assert.equal(labelled.status, 0);
});

test('gate runs steps with a seed, fails on a missing command, and writes a report', () => {
  const echo = [process.execPath, '-e', 'console.log("seed=" + process.env.FACTORY_SEED)'];
  const dir = locked({ gates: { pr: [{ name: 'echo seed', run: echo }], merge: [{ name: 'fuzz long', run: null }] } });
  const pr = node(dir, '.factory/guard/gate.mjs', 'pr', '--seed', '42', '--no-report');
  assert.equal(pr.status, 0, pr.stdout);
  assert.match(pr.stdout, /Seed: 42/);
  const merge = node(dir, '.factory/guard/gate.mjs', 'merge');
  assert.equal(merge.status, 1);
  assert.match(merge.stdout, /\| fuzz long \| merge \| FAIL/);
  assert.match(merge.stdout, /report written to docs\/reports\/gates\/.*-merge-setup-factory\.md/);
});

test('security tools only run against the agreed hosts', () => {
  const dir = locked();
  const bash = (command) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-bash.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_input: { command } }), encoding: 'utf8' }).status;
  assert.equal(bash('sqlmap -u "http://localhost:3000/a?id=1" --batch'), 0);
  assert.equal(bash('zap-baseline.py -t http://app.test:8080'), 0);
  assert.equal(bash('nmap -sV 10.0.0.5'), 2);
  assert.equal(bash('nuclei -u https://shop.example.com'), 2);
  assert.equal(bash('ffuf -w words.txt'), 2);
  assert.equal(bash('curl https://example.com'), 0);
});
