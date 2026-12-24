import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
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
