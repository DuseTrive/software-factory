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
