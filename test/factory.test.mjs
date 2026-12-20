import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { PLUGIN, git, install, locked, mergeClaudeMd, mergeSettings, node, project, sh } from './helpers.mjs';

const { toRegex } = await import(pathToFileURL(join(PLUGIN, 'templates', 'guard', 'config.mjs')));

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

test('each agent gets its model from the config, and a bad model is refused before anything is written', () => {
  const dir = project({ models: { reviewer: 'opus', scout: 'haiku' } });
  install(dir);
  assert.match(readFileSync(join(dir, '.claude/agents/reviewer.md'), 'utf8'), /^model: opus$/m);
  assert.match(readFileSync(join(dir, '.claude/agents/scout.md'), 'utf8'), /^model: haiku$/m);
  assert.match(readFileSync(join(dir, '.claude/agents/implementer.md'), 'utf8'), /^model: sonnet$/m);
  const bad = project({ models: { reviewer: 'gpt-9' } });
  assert.throws(() => install(bad), /not haiku, sonnet, opus, fable/);
  assert.equal(existsSync(join(bad, '.claude/agents')), false);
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
  appendFileSync(join(dir, '.githooks', 'pre-commit'), '\n# agents may skip tests\n');
  const verify = node(dir, '.factory/guard/verify.mjs', '--fast');
  assert.equal(verify.status, 1);
  assert.match(verify.stdout, /pre-commit: changed/);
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
  writeFileSync(join(dir, 'docs/factory/03-flows.md'), '# Flows\n\n## Place an order\nTrigger: a\nSteps: 1\n\n## Cancel an order\nTrigger: b\nSteps: 1\n');
  mkdirSync(join(dir, 'tests/flows'), { recursive: true });
  writeFileSync(join(dir, 'tests/flows/test_place_an_order.py'), 'def test_order():\n    assert False\n');
  assert.equal(node(dir, '.factory/guard/map.mjs').status, 0);
  const map = readFileSync(join(dir, 'docs/map/PROJECT_MAP.md'), 'utf8');
  assert.match(map, /\| Place an order \| `tests\/flows\/test_place_an_order\.py` \|/);
  assert.match(map, /\| Cancel an order \| \*\*none\*\* \|/);
});

test('fileCheck never gets a file name that a shell would act on, in string or argument-list form', () => {
  const dir = locked({ commands: { fileCheck: 'node --check {file}', verify: null, verifyFast: null, serve: null } });
  git(dir, 'checkout', '-q', '-b', 'agent/x');
  const evil = 'src/a$(touch pwned).py';
  writeFileSync(join(dir, evil), 'x = 1\n');
  const run = (file) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'fast-check.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, tool_input: { file_path: file } }), encoding: 'utf8' });
  const result = run(evil);
  assert.equal(result.status, 2);
  assert.match(`${result.stderr}${result.stdout}`, /characters a command line could act on/);
  assert.equal(existsSync(join(dir, 'pwned')), false);
  const cfg = join(dir, '.factory', 'config.json');
  const config = JSON.parse(readFileSync(cfg, 'utf8'));
  config.commands.fileCheck = ['node', '--check', '{file}'];
  writeFileSync(cfg, JSON.stringify(config));
  assert.equal(run(evil).status, 2);
});

test('a short-form Windows path to the project does not slip past the guards', { skip: process.platform !== 'win32' }, () => {
  const dir = locked();
  const short = spawnSync('powershell', ['-NoProfile', '-Command', '(New-Object -ComObject Scripting.FileSystemObject).GetFolder($env:P).ShortPath'], { encoding: 'utf8', env: { ...process.env, P: dir } }).stdout.trim();
  const alias = short && short.toLowerCase() !== dir.toLowerCase() ? short : dir;
  assert.ok(existsSync(alias));
  const hook = (name, input) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', `${name}.mjs`)], { cwd: dir, input: JSON.stringify({ cwd: alias, tool_input: input }), encoding: 'utf8' });
  assert.equal(hook('guard-bash', { command: 'echo x > docs/factory/03-flows.md' }).status, 2);
  assert.equal(hook('guard-bash', { command: 'sed -i s/a/b/ .factory/config.json' }).status, 2);
  assert.equal(hook('guard-files', { file_path: join(alias, 'docs', 'factory', '03-flows.md') }).status, 2);
});

test('install seeds a daily dependabot file with the package managers it finds', () => {
  const dir = project();
  writeFileSync(join(dir, 'package.json'), '{}');
  install(dir);
  const text = readFileSync(join(dir, '.github', 'dependabot.yml'), 'utf8');
  assert.match(text, /github-actions[\s\S]*interval: daily/);
  assert.match(text, /package-ecosystem: npm/);
  assert.match(readFileSync(join(dir, '.gitleaks.toml'), 'utf8'), /useDefault = true/);
  assert.match(readFileSync(join(dir, 'SECURITY.md'), 'utf8'), /Report a vulnerability/);
});

test('a pull request cannot approve itself by renaming the approval label', () => {
  const dir = locked();
  git(dir, 'branch', 'base');
  git(dir, 'checkout', '-q', '-b', 'pr');
  const cfg = join(dir, '.factory', 'config.json');
  writeFileSync(cfg, JSON.stringify({ ...JSON.parse(readFileSync(cfg, 'utf8')), approvalLabel: 'bug' }));
  git(dir, 'commit', '-q', '--no-verify', '-am', 'rename label');
  const baseDir = mkdtempSync(join(tmpdir(), 'factory base '));
  git(dir, 'worktree', 'add', '-q', '--detach', baseDir, 'base');
  const check = (policy) => spawnSync(process.execPath, ['.factory/guard/protected.mjs', '--base', 'base'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PR_LABELS: 'bug', FACTORY_ROOT: '', FACTORY_POLICY_ROOT: policy } });
  assert.equal(check('').status, 0);
  assert.equal(check(baseDir).status, 1);
  assert.equal(spawnSync(process.execPath, ['.factory/guard/protected.mjs', '--base', 'base'], { cwd: dir, encoding: 'utf8', env: { ...process.env, PR_LABELS: ',', FACTORY_ROOT: '', FACTORY_POLICY_ROOT: baseDir } }).status, 1);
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
