import { resolve } from 'node:path';
import { isProtected } from '../../.factory/guard/protected.mjs';
import { CHANGE, block, branchOf, config, isMain, readInput, topOf } from './lib.mjs';

const input = await readInput();
const command = String(input.tool_input?.command ?? '');
if (!command) process.exit(0);
const cwd = input.cwd ?? process.cwd();
const agent = Boolean(input.agent_id);
const mains = config.mainBranches.map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

const RULES = [
  ['force-push', /\bgit\b[^\n;|&]*\bpush\b[^\n;|&]*(--force|\s-f\b|\s\+\S)/, 'No force push of any kind.'],
  ['push-main', new RegExp(`\\bgit\\b[^\\n;|&]*\\bpush\\b[^\\n;|&]*\\b(${mains})\\b`), 'Never push to the main branch.'],
  ['no-verify', /--no-verify\b|\bHUSKY=0\b|\bLEFTHOOK=0\b|core\.hooksPath/, 'Hooks must run: no --no-verify, no hook bypass.'],
  ['branch-delete', /\bgit\b[^\n;|&]*\bbranch\b[^\n;|&]*(\s-D\b|--delete\s+--force|--force\s+--delete)/, 'No git branch -D. Use -d on a merged branch.'],
  ['worktree-force', /\bgit\b[^\n;|&]*\bworktree\s+remove\b[^\n;|&]*(--force|\s-f\b)/, 'No forced worktree removal.'],
  ['clean', /\bgit\b[^\n;|&]*\bclean\b[^\n;|&]*\s-[a-z]*[fx]/, 'No git clean -f or -x.'],
  ['pr-merge', /\bgh\s+pr\s+merge\b|\baz\s+repos\s+pr\s+update\b[^\n]*auto-complete|\bgh\s+api\b[^\n]*\/merge\b|\bglab\s+mr\s+merge\b/, `Never merge a pull request: ${config.owner} merges.`],
  ['relock', /protected\.mjs[^\n]*--relock|checks\.mjs[^\n]*--baseline|factory[:-]relock/, `Only ${config.owner} relocks or rewrites the baseline, in their own terminal.`],
];
for (const [id, re, why] of RULES) if (re.test(command)) block(`guard-bash/${id}: ${why}`);

if (agent && /\bgit\b[^\n;|&]*\bpush\b|\b(gh\s+pr|glab\s+mr)\s+create\b/.test(command)) {
  block('guard-bash/agent-push: agents never push or open pull requests. Commit on your branch and report back.');
}

const gitDir = command.match(/\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/)?.[1]?.replace(/^["']|["']$/g, '');
const where = gitDir ? resolve(cwd, gitDir) : cwd;
if (/\bgit\b[^\n;|&]*\b(commit|merge|rebase|reset|cherry-pick|revert|am)\b/.test(command) && isMain(branchOf(where))) {
  block(`guard-bash/main: this checkout is on ${branchOf(where)}. No commit, merge, rebase or reset there: use a feature branch in a worktree.`);
}

const WRITERS = /(^|[\s;|&(])(sed\s+-i|perl\s+-[a-z]*i|tee|mv|cp|rm|rmdir|truncate|touch|ln|dd|install|Set-Content|Add-Content|Out-File|Remove-Item|Move-Item|Copy-Item|New-Item|Rename-Item|Clear-Content|git\s+(checkout|restore|rm|mv|apply)|writeFileSync|appendFileSync|rmSync|unlinkSync|renameSync|copyFileSync|open\()\b|>>?\s*\S/;
if (WRITERS.test(command)) {
  const root = topOf(cwd) || cwd;
  const tokens = command.split(/[\s"'`;|&()<>=,]+/).filter((t) => /[\w.]/.test(t) && !t.startsWith('-'));
  const hit = tokens.find((t) => isProtected(resolve(cwd, t), root));
  if (hit) block(`guard-bash/protected: the command may write to the locked path ${hit}. ${CHANGE}`);
}
