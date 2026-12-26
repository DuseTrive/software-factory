import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LEDGER = '.wrapup/agents.json';
const IDLE_MIN = 15;
const MAX_MIN = 60;
const MAX_RESTARTS = 2;

const now = () => Date.parse(process.env.FACTORY_NOW ?? new Date().toISOString());

// WHY: a worktree that is gone must read as no signal, so the idle clock falls back to the last beat.
export function worktreeSignal(dir) {
  if (!dir || !existsSync(dir)) return 0;
  const git = (...a) => { try { return execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=', ...a], { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
  const times = [Number(git('log', '-1', '--format=%ct')?.trim()) * 1000];
  const status = git('status', '--porcelain=v1', '-z', '--untracked-files=all');
  // WHY: null means activity could not be read, which must not pass for no activity.
  if (status === null) return null;
  const records = status.split('\0').filter(Boolean);
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    // WHY: a rename or copy is followed by a record holding its source path, which is not an edit.
    if (/[RC]/.test(rec.slice(0, 2))) i++;
    try { times.push(statSync(join(dir, rec.slice(3))).mtimeMs); } catch { /* WHY: a deleted file has no mtime */ }
  }
  return Math.max(0, ...times.filter(Number.isFinite));
}

export function verdict(a, t) {
  if (a.state !== 'running') return a.state;
  const signal = worktreeSignal(a.worktree);
  const stale = (t - Math.max(a.beat, signal ?? 0)) / 60000 > IDLE_MIN;
  const idle = stale && signal !== null;
  const over = (t - a.started) / 60000 > MAX_MIN;
  if ((idle || over) && a.restarts >= MAX_RESTARTS) return 'escalate';
  return over ? 'overrun' : idle ? 'idle' : stale ? 'unknown' : 'ok';
}

export function apply(ledger, command, name, extra, t) {
  const agents = ledger.agents;
  if (command === 'register') {
    if (!name || !extra.task) throw new Error('register needs a name and a task');
    agents[name] = { task: extra.task, worktree: extra.worktree ? resolve(extra.worktree) : '', started: t, beat: t, restarts: 0, state: 'running' };
    return;
  }
  const a = agents[name];
  if (!a) throw new Error(`no agent named "${name}"`);
  if (command === 'beat') a.beat = t;
  else if (command === 'done' || command === 'killed') a.state = command;
  else if (command === 'restarted') Object.assign(a, { restarts: a.restarts + 1, started: t, beat: t, state: 'running' });
  else throw new Error('unknown command');
}

const USAGE = 'usage: watch.mjs register <name> "<task>" [--worktree dir] | beat <name> | done <name> | killed <name> | restarted <name> | status   [--project dir]';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
  const root = resolve(flag('--project') ?? process.cwd());
  const file = join(root, LEDGER);
  const [command, name, task] = args.filter((x, i) => !x.startsWith('--') && !(i && args[i - 1].startsWith('--')));
  try {
    const ledger = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { agents: {} };
    const t = now();
    if (command === 'status') {
      const rows = Object.entries(ledger.agents).map(([n, a]) => `${n.padEnd(14)}${verdict(a, t).padEnd(10)}${a.restarts} restarts  ${a.task}`);
      console.log(rows.join('\n') || 'no agents registered');
    } else if (['register', 'beat', 'done', 'killed', 'restarted'].includes(command)) {
      apply(ledger, command, name, { task, worktree: flag('--worktree') && resolve(root, flag('--worktree')) }, t);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(ledger, null, 2) + '\n');
      console.log(`${name}: ${command}`);
    } else throw new Error(USAGE);
  } catch (e) {
    console.error(e.message.startsWith('usage') ? e.message : `watch: ${e.message}\n${USAGE}`);
    process.exitCode = 1;
  }
}
