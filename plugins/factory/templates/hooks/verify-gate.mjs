import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { canon, loadConfig, run, tail } from '../../.factory/guard/config.mjs';
import { isProtected } from '../../.factory/guard/protected.mjs';
import { WINDOW } from '../../.factory/guard/window.mjs';
import { block, branchOf, config, progressFile, readInput, state, topOf } from './lib.mjs';

const OWNER_ONLY = [
  /^protected\/window expired: run ship\.mjs to relock$/,
  /^protected\/lock [^#]+: (added|changed|removed)$/,
];

function uncommitted(lines, top) {
  const named = lines.flatMap((l) => l.match(/^protected\/lock (.+): (?:added|changed|removed)$/)?.[1] ?? []);
  const status = run(['git', '--literal-pathspecs', 'status', '--porcelain', '--untracked-files=all', '--', '.factory/protected.lock', ...named], { cwd: top });
  return status.ok ? status.output : status.output || 'git status failed';
}

function judge(output, top, { untracked, fingerprint }) {
  const [head, ...lines] = output.split(/\r?\n/);
  const count = Number(head.match(/^verify: (\d+) guard finding\(s\)$/)?.[1]);
  if (!count || count !== lines.length || !lines.every((l) => OWNER_ONLY.some((re) => re.test(l)))) return { extra: '' };
  const edited = uncommitted(lines, top);
  if (edited) return { extra: `Locked files differ from HEAD. You cannot restore them: ask ${config.owner} to restore them.\n${tail(edited, 10)}` };
  if (!fingerprint) return { extra: 'The working tree could not be read in full, so this may not be an owner-only failure.' };
  const strays = untracked.filter((path) => path !== WINDOW && isProtected(path, top));
  if (strays.length) return { extra: `Untracked files at locked paths:\n${tail(strays.join('\n'), 10)}` };
  // WHY: verify.mjs stops at guard findings, so the project command has not run yet and could be failing.
  const { commands } = loadConfig(process.env.FACTORY_POLICY_ROOT || top);
  const command = commands.verifyFast ?? commands.verify;
  const rerun = command ? run(command, { cwd: top }) : { ok: true };
  return rerun.ok ? { owned: lines.sort() } : { extra: `The project command also fails:\n${tail(rerun.output, 25)}` };
}

const hash = (data) => createHash('sha256').update(data).digest('hex');
// WHY: hashing very large untracked files on every stop is slow, so size and time stand in for them.
const LARGE = 5 * 1024 * 1024;

const CHECKOUT = /^\.claude\/worktrees\/[^/]+(?=\/)/i;
const skipped = (entry) => {
  const name = entry.name.toLowerCase();
  return name === '.git' || (name === 'node_modules' && entry.isDirectory());
};

// WHY: git lists a nested repository as one folder, so it is walked; agent checkouts change constantly, so they are not.
function stamps(top, path) {
  const checkout = path.match(CHECKOUT)?.[0];
  if (checkout) return [[checkout, 'checkout']];
  try {
    const file = join(top, path);
    const info = lstatSync(file);
    if (info.isSymbolicLink()) return [[path, readlinkSync(file)]];
    if (info.isDirectory()) {
      if (CHECKOUT.test(`${path}/`)) return [[path, 'checkout']];
      const names = readdirSync(file, { withFileTypes: true }).filter((entry) => !skipped(entry)).map((entry) => entry.name).sort();
      return names.flatMap((name) => stamps(top, `${path.replace(/\/$/, '')}/${name}`));
    }
    return [[path, info.isFile() && info.size <= LARGE ? hash(readFileSync(file)) : `${info.size}:${info.mtimeMs}`]];
  } catch (error) {
    return error.code === 'ENOENT' && !path.includes('\uFFFD') ? [] : [[path, null]];
  }
}

function treeState(top) {
  const read = (...args) => {
    const r = spawnSync('git', args, { cwd: top, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    return r.status === 0 ? r.stdout : null;
  };
  const status = read('status', '--porcelain', '--untracked-files=all');
  const parts = [status, read('rev-parse', 'HEAD'), read('diff', 'HEAD', '--no-ext-diff', '--no-textconv'), read('ls-files', '--others', '--exclude-standard', '-z')];
  const files = (parts[3] ?? '').split('\0').filter(Boolean).flatMap((path) => stamps(top, path));
  const known = !parts.includes(null) && files.every(([, value]) => value !== null);
  return { clean: status === '', untracked: files.map(([path]) => path), fingerprint: known ? hash(JSON.stringify([parts, files])) : '' };
}

const input = await readInput();
const top = topOf(input.cwd ?? process.cwd());
if (!top) process.exit(0);

const tree = treeState(top);
const { clean, fingerprint } = tree;
const scope = `${input.session_id ?? 'none'}-${hash(canon(top)).slice(0, 16)}`;
const green = state(scope, 'verify-green');
const blocks = state(scope, 'verify-blocks');
const reported = state(scope, 'verify-owner');
if (clean) reported.set('');
if (clean || (fingerprint && green.get() === fingerprint)) process.exit(0);

const result = run([process.execPath, '.factory/guard/verify.mjs', '--fast'], { cwd: top });
if (result.ok) {
  green.set(fingerprint);
  blocks.set(0);
  reported.set('');
  process.exit(0);
}
const { owned, extra } = judge(result.output, top, tree);
if (owned) {
  blocks.set(0);
  const key = hash(owned.join('\n'));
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
block(`verify-gate: verify fails (${count} of ${config.limits.verifyBlocks}). Fix it before you stop.\n${extra ? `${tail(result.output, 30)}\n${extra}` : tail(result.output, 55)}`);
