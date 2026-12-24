import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadConfig, run, tail } from '../../.factory/guard/config.mjs';
import { block, branchOf, config, git, progressFile, readInput, state, topOf } from './lib.mjs';

const OWNER_ONLY = [
  /^protected\/window expired: run ship\.mjs to relock$/,
  /^protected\/lock \.factory\/protected\.lock is missing\. /,
  /^protected\/lock [^#]+: (added|changed|removed)$/,
];

function ownerFindings(output, top) {
  const [head, ...lines] = output.split(/\r?\n/);
  const count = Number(head.match(/^verify: (\d+) guard finding\(s\)$/)?.[1]);
  if (!count || count !== lines.length || !lines.every((l) => OWNER_ONLY.some((re) => re.test(l)))) return null;
  // WHY: verify.mjs stops at guard findings, so the project command has not run yet and could be failing.
  const { commands } = loadConfig(process.env.FACTORY_POLICY_ROOT || top);
  const command = commands.verifyFast ?? commands.verify;
  return !command || run(command, { cwd: top }).ok ? lines.sort() : null;
}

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
const owned = ownerFindings(result.output, top);
if (owned) {
  const reported = state(input.session_id, 'verify-owner');
  const key = createHash('sha256').update(owned.join('\n')).digest('hex');
  if (reported.get() === key) process.exit(0);
  reported.set(key);
  block(`verify-gate: only the owner can fix this: report it, then stop.\n${owned.join('\n')}`);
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
