import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { git, locked } from './helpers.mjs';

const slash = (path) => path.replace(/\\/g, '/');
const temp = (name) => mkdtempSync(join(tmpdir(), `factory-${name}-`));

const dir = locked();
const bare = temp('bare');
const onMain = join(temp('main'), 'wt');
git(dir, 'worktree', 'add', '-q', onMain, 'main');
const feature = join(temp('feature'), 'wt');
git(dir, 'worktree', 'add', '-q', '-b', 'agent/feature', feature);

const bash = (command, cwd = dir) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-bash.mjs')], { cwd: dir, input: JSON.stringify({ cwd, tool_input: { command } }), encoding: 'utf8' });

const asks = (command, cwd) => {
  const r = bash(command, cwd);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision === 'ask' : false;
};

const allowed = (command, cwd) => {
  const r = bash(command, cwd);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
};

const blocked = (command, rule, cwd) => {
  const r = bash(command, cwd);
  assert.equal(r.status, 2, r.stdout);
  assert.ok(r.stderr.startsWith(`guard-bash/${rule}:`), r.stderr);
};

const each = (title, commands, check) => {
  for (const command of commands) test(`${title}: ${JSON.stringify(command)}`, () => check(command));
};

each('asks before the installer', [
  'sh -c "node scripts/install.mjs" --dry-run',
  'git commit -m x -- docs\\\nnode scripts/install.mjs --project .',
  'git commit -m x\rnode scripts/install.mjs --project .',
], (command) => assert.equal(asks(command), true));

test('asks before the installer after cd into a locked project from an unlocked folder', () => {
  const command = `cd "${slash(dir)}" && node ${slash(bare)}/plugin/scripts/install.mjs`;
  assert.equal(asks(command, bare), true);
});

each('regression, a direct dry run stays exempt', [
  'node scripts/install.mjs --project . --dry-run',
  'node scripts/install.mjs --dry-run 2>&1',
  `node "${slash(bare)}/scripts/install.mjs" --dry-run`,
], (command) => assert.equal(asks(command), false));

test('allows a commit after cd from main into a feature worktree', () => {
  allowed(`cd "${slash(feature)}" && git commit -m x`, onMain);
});

test('blocks a commit after cd from a feature branch into a main checkout', () => {
  blocked(`cd "${slash(onMain)}" && git commit -m x`, 'main', feature);
});

for (const [title, command] of [
  ['a variable', 'cd "$WT" && git commit -m x'],
  ['a second cd', `cd "${slash(dir)}" && cd "${slash(feature)}" && git commit -m x`],
  ['a semicolon', `cd "${slash(feature)}"; git commit -m x`],
]) {
  test(`regression, still blocked on main with ${title} in the cd`, () => blocked(command, 'main', onMain));
}

const commitIn = (path) => `git -C "${slash(path)}" commit -m x`;
const statusIn = (path) => `git -C "${slash(path)}" status`;

each('blocks a commit on main reached after the first folder', [
  `cd "${slash(feature)}" && Push-Location "${slash(onMain)}" && git commit -m x`,
  `cd "${slash(feature)}" && Pop-Location && git commit -m x`,
  `cd "${slash(feature)}" && git -C . status && ${commitIn(onMain)}`,
  `${statusIn(feature)} && ${commitIn(onMain)}`,
], (command) => blocked(command, 'main', onMain));

test('regression, allows status then commit in a feature worktree with git -C', () => {
  allowed(`${statusIn(feature)} && ${commitIn(feature)}`, onMain);
});

const quotedMain = join(temp('quoted'), "Dan's main");
git(dir, 'init', '-q', '-b', 'main', quotedMain);
git(quotedMain, '-c', 'user.email=tester@example.invalid', '-c', 'user.name=Tester', 'commit', '-q', '--allow-empty', '-m', 'first');
const quotedFeature = join(temp('quoted'), "Dan's feature");
git(dir, 'worktree', 'add', '-q', '-b', 'agent/quoted', quotedFeature);

test('blocks a commit on main in a folder with an apostrophe', () => {
  blocked(commitIn(quotedMain), 'main', feature);
});

test('regression, allows a commit in a feature worktree with an apostrophe', () => {
  allowed(commitIn(quotedFeature), onMain);
});

test('blocks git.cmd commit on main', () => {
  blocked('git.cmd commit -m x', 'main', onMain);
});

test('regression, git.exe commit on main stays blocked', () => {
  blocked('git.exe commit -m x', 'main', onMain);
});

test('allows pushing a feature branch with main inside its name', () => {
  allowed('git push -u origin agent/main-into-p2');
});

each('regression, a push to main stays blocked', [
  'git push origin main',
  'git push origin HEAD:main',
  'git push origin HEAD:refs/heads/main',
  'git push origin :main',
  'git push origin "main"',
  'git push origin feature main',
], (command) => blocked(command, 'push-main'));

each('allows naming a locked path with a harmless redirect', [
  'node .factory/guard/verify.mjs --fast 2>&1',
  'node .factory/guard/verify.mjs --fast 2>/dev/null',
], (command) => allowed(command));

each('regression, a redirect into a locked path stays blocked', [
  'echo x > .factory/guard/verify.mjs',
  'echo x 2> .factory/guard/verify.mjs',
  'echo x >& .factory/guard/verify.mjs',
  'echo x > .factory/guard/verify.mjs 2>&1',
], (command) => blocked(command, 'protected'));
