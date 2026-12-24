import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { locked } from './helpers.mjs';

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
