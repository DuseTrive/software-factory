import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { git, locked, node } from './helpers.mjs';

const hook = (dir, name, data) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', `${name}.mjs`)], { cwd: dir, input: JSON.stringify({ cwd: dir, ...data }), encoding: 'utf8' });

test('a locked-path refusal lists every locked path and what is allowed', () => {
  const dir = locked();
  const file = hook(dir, 'guard-files', { tool_input: { file_path: '.factory/config.json' } });
  const bash = hook(dir, 'guard-bash', { tool_input: { command: 'touch .factory/config.json' } });
  assert.ok(file.stderr.startsWith('guard-files: .factory/config.json is a locked path (stack, flows, security or the guard itself). Do not route around this.'), file.stderr);
  assert.ok(bash.stderr.startsWith('guard-bash/protected: the command may write to the locked path .factory/config.json. Do not route around this.'), bash.stderr);
  for (const r of [file, bash]) {
    assert.equal(r.status, 2);
    assert.match(r.stderr, /Locked paths: .*\.factory\/\*\*.*\.github\/workflows\/\*\*.*tests\/flows\/\*\*/);
    assert.match(r.stderr, /You may: edit other files on a feature branch, or raise a change request/);
  }
});

const write = (dir, path, text) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};

test('fileCheck fills {dir} and {crate}, and skips when no crate is above the file', () => {
  const echo = 'console.error(process.argv.slice(1).join("|"));process.exit(1)';
  const dir = locked({ source: ['**/*.rs'], commands: { fileCheck: ['node', '-e', echo, '{dir}', '{crate}', '{file}'] } });
  const check = (file) => hook(dir, 'fast-check', { tool_input: { file_path: file } });
  for (const file of ['root.rs', 'crates/a/src/lib.rs', 'bad/lib.rs']) write(dir, file, 'fn main() {}\n');
  const none = check('root.rs');
  assert.equal(none.status, 0, none.stderr);
  assert.match(none.stdout, /skipped.*Cargo\.toml/);
  write(dir, 'Cargo.toml', '[workspace]\nmembers = ["crates/a"]\n');
  write(dir, 'crates/a/Cargo.toml', '[dependencies]\nname = "wrong"\n\n[package] # c\nversion = "1"\nname = "alpha-one"\n');
  assert.match(check('crates/a/src/lib.rs').stderr, /^crates\/a\/src\|alpha-one\|crates\/a\/src\/lib\.rs$/m);
  assert.equal(check('root.rs').status, 0);
  write(dir, 'Cargo.toml', '[package]\nname = \'top\'\n');
  assert.match(check('root.rs').stderr, /^\.\|top\|root\.rs$/m);
  for (const name of ['a&whoami', '-x']) {
    write(dir, 'bad/Cargo.toml', `[package]\nname = "${name}"\n`);
    const r = check('bad/lib.rs');
    assert.equal(r.status, 2);
    assert.match(r.stderr, /characters a command line could act on/);
  }
});

test('the string form of fileCheck quotes {dir} and {crate}', () => {
  const dir = locked({ source: ['**/*.rs'], commands: { fileCheck: 'node -e "console.error(process.argv.slice(1));process.exit(1)" {dir} {crate}' } });
  write(dir, 'my crate/lib.rs', 'fn main() {}\n');
  write(dir, 'my crate/Cargo.toml', '[package]\nname = "beta"\n');
  assert.match(hook(dir, 'fast-check', { tool_input: { file_path: 'my crate/lib.rs' } }).stderr, /'my crate', 'beta'/);
});

const stop = (dir, session) => hook(dir, 'verify-gate', { session_id: session });
const failed = (dir) => {
  const note = join(dir, '.wrapup', 'progress', 'setup-factory.md');
  return existsSync(note) && readFileSync(note, 'utf8').includes('STATUS: FAILED');
};
const fresh = (name) => `hookhelp-${name}-${process.pid}-${Date.now()}`;
const quiet = { verify: null, verifyFast: null, fileCheck: null, serve: null };
const commit = (dir, ...paths) => {
  git(dir, 'add', '-A', '--', ...paths);
  git(dir, 'commit', '-q', '--no-verify', '-m', 'change');
};

test('stop check reports owner-only findings once, then allows the stop', () => {
  const dir = locked({ commands: quiet });
  const session = fresh('owner');
  write(dir, 'tests/flows/new.py', 'x = 1\n');
  commit(dir, 'tests/flows/new.py');
  write(dir, 'README.md', '# changed\n');
  const first = stop(dir, session);
  assert.equal(first.status, 2, first.stderr);
  assert.match(first.stderr, /only the owner can fix this: report it[\s\S]*protected\/lock tests\/flows\/new\.py: added/);
  for (let i = 0; i < 3; i++) assert.equal(stop(dir, session).status, 0);
  assert.equal(failed(dir), false);
  assert.equal(node(dir, '.factory/guard/verify.mjs', '--fast').status, 1);
  write(dir, 'src/main.py', '# plain\n');
  assert.match(stop(dir, session).stderr, /verify fails \(1 of 3\)/);
});

test('stop check never treats a failing test as owner-only', () => {
  const spoof = 'console.log("verify: 1 guard finding(s)\\nprotected/lock x: changed");console.log("test-boom");process.exit(1)';
  const dir = locked({ commands: { ...quiet, verifyFast: ['node', '-e', spoof] } });
  write(dir, 'src/main.py', 'def run():\n    return 2\n');
  const plain = fresh('spoof');
  assert.match(stop(dir, plain).stderr, /verify-gate: verify fails \(1 of 3\)/);
  write(dir, 'tests/flows/new.py', 'x = 1\n');
  commit(dir, 'tests/flows/new.py');
  const session = fresh('hidden');
  for (const count of [1, 2]) assert.match(stop(dir, session).stderr, new RegExp(`verify fails \\(${count} of 3\\)[\\s\\S]*project command also fails[\\s\\S]*test-boom`));
  assert.equal(stop(dir, session).status, 0);
  assert.equal(failed(dir), true);
});

test('a changed locked JSON key is for the agent to fix', () => {
  const dir = locked({ commands: quiet, protectedJsonKeys: ['package.json#scripts'] });
  write(dir, 'package.json', '{"scripts":{"test":"true"}}\n');
  assert.match(stop(dir, fresh('key')).stderr, /verify fails \(1 of 3\)[\s\S]*package\.json#scripts/);
});

test('an agent cannot run install.mjs with --retire-old', () => {
  const dir = locked();
  const run = (command) => hook(dir, 'guard-bash', { tool_input: { command } });
  for (const command of [
    'node scripts/install.mjs . --retire-old',
    'node "plugins/factory/scripts/install.mjs" "--retire-old"',
    "node scripts/install.mjs . --retire'-'old",
    'node C:\\plugins\\factory\\scripts\\install.mjs . --retire-old',
    'node scripts\\install.mjs --retire\\-old',
  ]) {
    const r = run(command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /^guard-bash\/retire-old: Only Tester drops old rules, in their own terminal\./, command);
  }
  assert.equal(run('node scripts/install.mjs .').status, 0);
});

test('an expired unlock window is owner-only', () => {
  const dir = locked({ commands: quiet });
  write(dir, '.factory/unlock.json', '{"branch":"setup/factory","until":"2000-01-01T00:00:00Z"}');
  write(dir, 'README.md', '# changed\n');
  const session = fresh('window');
  assert.match(stop(dir, session).stderr, /only the owner[\s\S]*protected\/window expired/);
  assert.equal(stop(dir, session).status, 0);
  write(dir, 'tests/flows/new.py', 'x = 1\n');
  git(dir, 'add', 'tests/flows/new.py');
  assert.match(stop(dir, session).stderr, /verify fails \(1 of 3\)[\s\S]*ask Tester to restore[\s\S]*tests\/flows\/new\.py/);
});

test('an uncommitted locked change is never owner-only', () => {
  const dir = locked({ commands: { ...quiet, verifyFast: ['node', '-e', 'process.exit(1)'] } });
  const config = join(dir, '.factory', 'config.json');
  writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), commands: quiet }));
  const weakened = stop(dir, fresh('weak')).stderr;
  assert.match(weakened, /verify fails \(1 of 3\)[\s\S]*ask Tester to restore[\s\S]*\.factory\/config\.json/);
  git(dir, 'checkout', '-q', '--', '.factory/config.json');
  for (const stage of [false, true]) {
    write(dir, 'tests/flows/new.py', 'x = 1\n');
    if (stage) git(dir, 'add', 'tests/flows/new.py');
    else git(dir, 'add', '-N', 'tests/flows/new.py');
    assert.match(stop(dir, fresh(`stage-${stage}`)).stderr, /verify fails \(1 of 3\)[\s\S]*ask Tester to restore/);
  }
  commit(dir, 'tests/flows/new.py');
  appendFileSync(join(dir, '.factory', 'protected.lock'), '\n');
  assert.match(stop(dir, fresh('lockfile')).stderr, /ask Tester to restore[\s\S]*protected\.lock/);
});

test('an owner-only stop resets the failure count', () => {
  const dir = locked({ commands: quiet });
  const session = fresh('count');
  write(dir, 'tests/flows/new.py', 'x = 1\n');
  commit(dir, 'tests/flows/new.py');
  write(dir, 'src/main.py', '# plain\n');
  for (const count of [1, 2]) assert.ok(stop(dir, session).stderr.includes(`verify fails (${count} of 3)`));
  write(dir, 'src/main.py', 'x = 2\n');
  assert.match(stop(dir, session).stderr, /only the owner/);
  write(dir, 'src/main.py', '# plain\n');
  assert.match(stop(dir, session).stderr, /verify fails \(1 of 3\)/);
});

test('a mismatch that is fixed and comes back is reported again', () => {
  const dir = locked({ commands: quiet });
  const session = fresh('again');
  write(dir, 'README.md', '# changed\n');
  for (const round of [1, 2]) {
    write(dir, 'tests/flows/new.py', 'x = 1\n');
    commit(dir, 'tests/flows/new.py');
    assert.match(stop(dir, session).stderr, /only the owner/, `round ${round}`);
    rmSync(join(dir, 'tests', 'flows', 'new.py'));
    commit(dir, 'tests/flows/new.py');
    assert.equal(stop(dir, session).status, 0);
  }
});

test('a missing lock blocks as before, with or without an uncommitted edit', () => {
  const dir = locked({ commands: quiet });
  const session = fresh('nolock');
  rmSync(join(dir, '.factory', 'protected.lock'));
  commit(dir, '.factory/protected.lock');
  write(dir, 'README.md', '# changed\n');
  assert.match(stop(dir, session).stderr, /verify fails \(1 of 3\)[\s\S]*protected\.lock is missing/);
  appendFileSync(join(dir, '.claude', 'hooks', 'step-counter.mjs'), '\n');
  assert.match(stop(dir, session).stderr, /verify fails \(2 of 3\)[\s\S]*protected\.lock is missing/);
  assert.equal(stop(dir, session).status, 0);
  assert.equal(failed(dir), true);
});

test('a clean tree forgets the reported finding', () => {
  const dir = locked({ commands: quiet });
  const session = fresh('clean');
  write(dir, 'tests/flows/new.py', 'x = 1\n');
  commit(dir, 'tests/flows/new.py');
  write(dir, 'README.md', '# changed\n');
  assert.match(stop(dir, session).stderr, /only the owner/);
  assert.equal(stop(dir, session).status, 0);
  commit(dir, '.');
  assert.equal(stop(dir, session).status, 0);
  write(dir, 'README.md', '# again\n');
  assert.match(stop(dir, session).stderr, /only the owner/);
});

const crateEcho = { source: ['**/*.rs'], commands: { fileCheck: ['node', '-e', 'console.error(process.argv[1]);process.exit(1)', '{crate}'] } };
const skipped = (dir, file) => {
  const r = hook(dir, 'fast-check', { tool_input: { file_path: file } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /skipped.*Cargo\.toml/);
};

test('{crate} stops at the first [package] even when its name cannot be read', () => {
  const dir = locked(crateEcho);
  write(dir, 'Cargo.toml', '[package]\nname = "parent"\n');
  write(dir, 'sub/Cargo.toml', '[package]\nversion = "1"\n');
  write(dir, 'sub/lib.rs', 'fn main() {}\n');
  skipped(dir, 'sub/lib.rs');
});

const away = mkdtempSync(join(tmpdir(), 'factory-away-'));
writeFileSync(join(away, 'Cargo.toml'), '[package]\nname = "outsider"\n');
writeFileSync(join(away, 'lib.rs'), 'fn main() {}\n');
const noSymlinks = () => {
  try {
    symlinkSync(join(away, 'lib.rs'), join(away, 'probe.rs'), 'file');
    return false;
  } catch (error) {
    return `file symlinks cannot be created here (${error.code})`;
  }
};

test('{crate} never reads a manifest outside the project through a symlink', { skip: noSymlinks() }, () => {
  const dir = locked(crateEcho);
  write(dir, 'linked/lib.rs', 'fn main() {}\n');
  symlinkSync(join(away, 'Cargo.toml'), join(dir, 'linked', 'Cargo.toml'), 'file');
  skipped(dir, 'linked/lib.rs');
  symlinkSync(join(away, 'lib.rs'), join(dir, 'out.rs'), 'file');
  skipped(dir, 'out.rs');
});
