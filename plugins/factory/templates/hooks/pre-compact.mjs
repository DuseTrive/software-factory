import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKPOINT, git, readInput, topOf } from './lib.mjs';

const input = await readInput();
const top = topOf(input.cwd ?? process.cwd());
if (!top) process.exit(0);

const worktrees = git(top, 'worktree', 'list', '--porcelain').split(/\r?\n/).filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9));
const parts = ['# Snapshot before the conversation was compressed', '', `Written ${new Date().toISOString()}. Facts only: read STATE.md for what they mean.`, ''];
for (const dir of worktrees.slice(0, 20)) {
  const status = git(dir, 'status', '--short');
  parts.push(`## ${dir}`, `Branch: ${git(dir, 'branch', '--show-current')}`, 'Last commits:', '```', git(dir, 'log', '--oneline', '-5'), '```', `Uncommitted: ${status ? '' : 'none'}`, ...(status ? ['```', status.split('\n').slice(0, 40).join('\n'), '```'] : []), '');
}
mkdirSync(join(top, '.wrapup'), { recursive: true });
writeFileSync(join(top, '.wrapup', 'SNAPSHOT.md'), parts.join('\n'));
console.log(`${CHECKPOINT} Then run /factory:wrap-up notes (STATE, DECISIONS, ISSUES) before the context is compressed.`);
