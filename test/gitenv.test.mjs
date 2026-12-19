import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const { run } = await import(pathToFileURL(join(import.meta.dirname, '..', 'plugins', 'factory', 'templates', 'guard', 'config.mjs')));

test('a project command does not inherit the git hook environment', () => {
  const decoy = mkdtempSync(join(tmpdir(), 'factory decoy '));
  const probe = [process.execPath, '-e', 'process.stdout.write(String(process.env.GIT_DIR) + "|" + process.env.KEEP)'];
  process.env.GIT_DIR = decoy;
  try {
    assert.equal(run(probe, { env: { KEEP: 'yes' } }).output, 'undefined|yes');
  } finally {
    delete process.env.GIT_DIR;
  }
});

const { locked } = await import(pathToFileURL(join(import.meta.dirname, 'helpers.mjs')));

test('guard-bash only lets a lone gh pr merge by number through, and never the main branch base', async () => {
  const { spawnSync } = await import('node:child_process');
  const dir = locked();
  const bash = (command, agent_id) => spawnSync(process.execPath, [join(dir, '.claude', 'hooks', 'guard-bash.mjs')], { cwd: dir, input: JSON.stringify({ cwd: dir, agent_id, tool_input: { command } }), encoding: 'utf8' }).status;
  for (const c of ['gh pr merge 5 && gh pr merge 6', 'echo hi; gh pr merge 5', 'gh pr merge 5 --admin', 'gh pr merge 5 -R other/repo', 'GH_REPO=a/b gh pr merge 5', 'gh pr merge my-branch', 'gh pr edit 5 --base main', 'gh api repos/a/b/pulls/5 -X PATCH -f base=main', '"gh" pr merge 5; true', 'g\\h pr merge 5; true', 'G=gh; $G pr merge 5', 'gh pr edit 5 -Bmain', 'gh api graphql -f query=x', 'gh${IFS}pr${IFS}merge 5', 'gh pr -R a/b merge 5', 'X=pr; gh $X merge 5']) assert.equal(bash(c), 2, c);
  assert.equal(bash('gh pr merge 5', 'sub-agent'), 2);
});
