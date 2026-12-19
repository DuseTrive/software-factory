import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { run, tail } from '../../.factory/guard/config.mjs';
import { block, branchOf, config, git, progressFile, readInput, state, topOf } from './lib.mjs';

const input = await readInput();
const top = topOf(input.cwd ?? process.cwd());
if (!top) process.exit(0);

const dirty = git(top, 'status', '--porcelain');
const fingerprint = createHash('sha256').update(git(top, 'rev-parse', 'HEAD') + dirty + git(top, 'diff')).digest('hex');
const green = state(input.session_id, 'verify-green');
const blocks = state(input.session_id, 'verify-blocks');
if (dirty === '' || green.get() === fingerprint) process.exit(0);

const result = run([process.execPath, '.factory/guard/verify.mjs', '--fast'], { cwd: top });
if (result.ok) {
  green.set(fingerprint);
  blocks.set(0);
  process.exit(0);
}
const count = Number(blocks.get() || 0) + 1;
blocks.set(count);
if (count >= config.limits.verifyBlocks) {
  const file = progressFile(top, branchOf(top));
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `\nSTATUS: FAILED (verify failed ${count} times in a row, ${new Date().toISOString()})\n`);
  blocks.set(0);
  process.exit(0);
}
block(`verify-gate: verify fails (${count} of ${config.limits.verifyBlocks}). Fix it before you stop.\n${tail(result.output, 55)}`);
