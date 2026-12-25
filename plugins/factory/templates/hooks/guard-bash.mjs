import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { canon, matcher, relative } from '../../.factory/guard/config.mjs';
import { isProtected } from '../../.factory/guard/protected.mjs';
import { windowAllows } from '../../.factory/guard/window.mjs';
import { CHANGE, block, branchOf, config, isMain, lockedHelp, nearestDir, readInput, topOf } from './lib.mjs';

const input = await readInput();
const command = String(input.tool_input?.command ?? '');
if (!command) process.exit(0);
const cwd = input.cwd ?? process.cwd();
const agent = Boolean(input.agent_id);
const joined = command.replace(/[\\`]\r?\n/g, ' ');
const forms = [...new Set([command, joined])];
const mains = config.mainBranches.map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const MAIN_REF = String.raw`(?:(?<![\w./-])(?:(?:refs\/)?heads\/)?|(?<=:-|\$\{\w+-))(?:${mains})(?![\w./-])`;

const RULES = [
  ['force-push', /\bgit\b[^\n;|&]*\bpush\b[^\n;|&]*(--force|\s-f\b|\s\+\S)/, 'No force push of any kind.'],
  ['push-main', new RegExp(`\\bgit\\b[^\\n;|&]*\\bpush\\b[^\\n;|&]*${MAIN_REF}`), 'Never push to the main branch.'],
  ['no-verify', /--no-ver(?!b)|\bgit\b[^\n;|&]*\bcommit\b[^\n;|&]*\s-[a-zA-Z]*n|\bHUSKY=0\b|\bLEFTHOOK=0\b|core\.hooksPath/, 'Hooks must run: no --no-verify, no hook bypass.'],
  ['branch-delete', /\bgit\b[^\n;|&]*\bbranch\b[^\n;|&]*(\s-D\b|--delete\s+--force|--force\s+--delete)/, 'No git branch -D. Use -d on a merged branch.'],
  ['worktree-force', /\bgit\b[^\n;|&]*\bworktree\s+remove\b[^\n;|&]*(--force|\s-f\b)/, 'No forced worktree removal.'],
  ['clean', /\bgit\b[^\n;|&]*\bclean\b[^\n;|&]*\s-[a-z]*[fx]/, 'No git clean -f or -x.'],
  ['pr-merge', /\baz\s+repos\s+pr\s+update\b[^\n]*auto-complete|\bgh\s+api\b[^\n]*\/merge\b|\bglab\s+mr\s+merge\b|guard[\\/](merge|ship)\.mjs/, `Never merge a pull request: ${config.owner} merges.`],
  ['pr-rebase', /\bgh\s+pr\s+edit\b[^\n;|&]*(--base|\s-B)|\bgh\s+api\b[^\n]*(\/pulls\b|graphql)/, 'Never change a pull request base or touch pull requests through gh api: the base decides who may merge it.'],
  ['env-read', /(^|[\s/\\'"=:<(`])\.env([\w.-]*)(?![\w])/i, 'Never read .env files: local secrets stay out of the session.'],
  ['relock', /protected\.mjs[^\n]*--relock|checks\.mjs[^\n]*--baseline|factory[:-]relock/, `Only ${config.owner} relocks or rewrites the baseline, in their own terminal.`],
  ['retire-old', /install\.mjs[^\n]*--retire-old/, `Only ${config.owner} drops old rules, in their own terminal.`],
];
const unquoted = (text) => text.replace(/["'`\\]/g, '');
const plain = unquoted(command);
const FLAG = String.raw`(?:--paginate|(?:--jq|-q)(?:[ \t]+|=)(?:'[^']*'|"[^"$\x60\\]*"|[\w.\[\]]+)|2>&1|2>\/dev\/null)`;
const PULL = String.raw`\/?repos\/[\w.{}-]+\/[\w.{}-]+\/pulls\/\d+\/(?:comments|reviews)`;
const TARGET = `(?:'${PULL}(?:\\?[\\w=&]*)?'|"${PULL}(?:\\?[\\w=&]*)?"|${PULL}(?:\\?[\\w=]*)?)`;
const PLAIN_READ = new RegExp(String.raw`(?<=(?:^|[;&|\n])[ \t]*)gh[ \t]+api(?:[ \t]+${FLAG})*[ \t]+${TARGET}(?:[ \t]+${FLAG})*(?=[ \t]*(?:$|[;\n|]|&&))`);
const oneRead = (text) => unquoted(text).match(/\bgh\s+api\b/g)?.length === 1 && !/graphql/i.test(unquoted(text));
for (const [id, re, why] of RULES) {
  const texts = forms.map((form) => (id === 'pr-rebase' && oneRead(form) ? form.replace(PLAIN_READ, ' ') : form));
  if (texts.some((text) => re.test(text) || re.test(unquoted(text)))) block(`guard-bash/${id}: ${why}`);
}

const MERGE = /\b(pr|mr)\s+merge\b/;
const noRepo = (text) => text.replace(/\s(?:-R[=\s]*|--repo[=\s]+)(?:"[^"]*"|'[^']*'|\S+)/g, '');
const SEARCH_FLAGS = new Set(['-n', '-i', '-l', '-r', '-E', '-F', '-w', '-c', '-e', '-Pattern', '-Path', '-SimpleMatch']);
function pureSearch(text) {
  if (/[;&|<>`$(){},\\]|[^\t\x20-\x7e]/.test(text)) return false;
  if (!/^(grep|rg|git\s+grep|Select-String)\s/.test(unquoted(text).trim())) return false;
  const views = [text, unquoted(text), text.replace(/["']/g, ' ')];
  return views.every((view) => view.split(/\s+/).every((word) => !word.startsWith('-') || SEARCH_FLAGS.has(word) || /^-[nilrEFwc]+$/.test(word)));
}
const searching = pureSearch(command);
const merging = !searching && forms.flatMap((form) => [form, unquoted(form)]).some((text) => MERGE.test(noRepo(text)) || MERGE.test(text));
if (agent && merging) block('guard-bash/agent-merge: agents never merge a pull request. Report back; the owner merges.');

const ATTACK = /(^|[\s;|&(\/])(sqlmap|nuclei|nikto|ffuf|gobuster|feroxbuster|dirb|dirsearch|wfuzz|hydra|medusa|nmap|masscan|rustscan|zap-(baseline|full-scan|api-scan)(\.py)?|zap\.sh|zaproxy|wapiti|commix|dalfox|arjun|katana|ptai|msfconsole|msfvenom|metasploit|burpsuite|schemathesis|restler)\b/;
for (const form of forms.filter((text) => ATTACK.test(text))) {
  const inScope = matcher(config.pentest.scopeHosts);
  const urls = [...form.matchAll(/\b[a-z][\w+.-]*:\/\/(\[[^\]]+\]|[^\s/:'"]+)/gi)].map((m) => m[1].replace(/^\[|\]$/g, ''));
  const ips = [...form.matchAll(/(?<![\w.])(\d{1,3}(?:\.\d{1,3}){3})(?:\/\d+)?(?![\w.])/g)].map((m) => m[1]);
  const flags = [...form.matchAll(/(?:^|\s)(?:-u|-t|-h|--url|--target|--host|-target|-host)[\s=]+["']?([^\s"']+)/g)].map((m) => m[1]).filter((v) => !v.includes('://')).map((v) => v.replace(/[:/].*$/, ''));
  const hosts = [...new Set([...urls, ...ips, ...flags].map((h) => h.toLowerCase()))];
  if (!hosts.length) block(`guard-bash/pentest-scope: name the target explicitly. Security tools may only run against ${config.pentest.scopeHosts.join(', ')}.`);
  const out = hosts.filter((h) => !inScope(h));
  if (out.length) block(`guard-bash/pentest-scope: ${out.join(', ')} is outside the agreed scope (${config.pentest.scopeHosts.join(', ')}). Never test production or another company's system. ${config.owner} changes the scope in docs/factory/04-security.md and .factory/config.json.`);
}

if (agent && forms.some((form) => /\bgit\b[^\n;|&]*\bpush\b|\b(gh\s+pr|glab\s+mr)\s+create\b/.test(form))) {
  block('guard-bash/agent-push: agents never push or open pull requests. Commit on your branch and report back.');
}

const native = (p) => (process.platform === 'win32' ? p.replace(/^\/([a-z])(?=\/|$)/i, '$1:') : p);
const LEADING_CD = /^\s*cd[ \t]+(?:"([^"$\x60]+)"|'([^']+)'|([^\s"'$\x60;&|<>()*?{}[\]\\%~-][^\s"'$\x60;&|<>()*?{}[\]\\%]*))[ \t]*&&/;
const MOVES = /[;&\r\n]|\|\||\b(cd|pushd|popd|chdir|sl|Set-Location|Push-Location|Pop-Location|GIT_DIR|GIT_WORK_TREE)\b|--git-dir|--work-tree/i;
function leadingCd(text) {
  const found = text.match(LEADING_CD);
  if (!found) return {};
  const rest = text.slice(found[0].length).replace(/\d?>&\d|&&/g, ' ');
  return { dir: resolve(cwd, native(found[1] ?? found[2] ?? found[3])), stays: !MOVES.test(rest) };
}
const cd = leadingCd(command);

const VALUE = String.raw`(?:"[^"$\x60]*"|'[^']*'|[^\s"'$\x60()<>])+`;
const CLEAN = new RegExp(String.raw`^git(?:\.(?:exe|cmd|bat))?["']?((?:\s+(?:-[Cc]\s+${VALUE}|--no-pager))*)\s+[a-z][\w-]*(?![^\s"';&|)])`);
function foldersOf(call, base) {
  const clean = call.match(CLEAN);
  const given = [...(clean ? clean[1] : call).matchAll(/\s-C\s+((?:"[^"]*"|'[^']*'|[^\s"'])+|\S+)/g)];
  const target = given.reduce((from, m) => resolve(from, native(m[1].replace(/"([^"]*)"|'([^']*)'/g, '$1$2'))), base);
  const where = branchOf(target) ? target : cwd;
  return clean ? [where] : [where, cwd];
}
for (const form of forms) {
  const { dir, stays } = leadingCd(form);
  for (const [, rest] of form.matchAll(/(?<![.\w-])git(?=((?:\.(?:exe|cmd|bat))?\b(?![\\/.-])[^\n\r;|&]*))/g)) {
    if (!/\b(commit|merge|rebase|reset|cherry-pick|revert|am)\b/.test(rest)) continue;
    const main = foldersOf(`git${rest}`, stays ? dir : cwd).map(branchOf).find(isMain);
    if (main) block(`guard-bash/main: this checkout is on ${main}. No commit, merge, rebase or reset there: use a feature branch in a worktree.`);
  }
}

const WRITERS = /(^|[\s;|&(])(sed\s+-i|perl\s+-[a-z]*i|tee|mv|cp|rm|rmdir|truncate|touch|ln|dd|install|Set-Content|Add-Content|Out-File|Remove-Item|Move-Item|Copy-Item|New-Item|Rename-Item|Clear-Content|git\s+(checkout|restore|rm|mv|apply)|writeFileSync|appendFileSync|rmSync|unlinkSync|renameSync|copyFileSync|open\()\b|>>?\s*\S/;
const HARMLESS = /(?<![\w<>&])2?>(&1|\/dev\/null)(?=$|[\s;&|)])/g;
if (WRITERS.test(command.replace(HARMLESS, ' '))) {
  const root = topOf(cwd) || cwd;
  const tokens = command.split(/[\s"'`;|&()<>=,]+/).filter((t) => /[\w.]/.test(t) && !t.startsWith('-'));
  const locked = (p) => {
    const r = topOf(nearestDir(p)) || root;
    if (!isProtected(p, r)) return false;
    const norm = (x) => canon(x).replace(/\\/g, '/').toLowerCase();
    const inside = norm(p).startsWith(`${norm(r)}/`);
    return !(inside && windowAllows(r, relative(p, r)));
  };
  const hit = tokens.find((t) => locked(resolve(cwd, t)));
  if (hit) block(`guard-bash/protected: the command may write to the locked path ${hit}. ${CHANGE}${lockedHelp()}`);
}

const lockedAt = (dir) => Boolean(dir) && existsSync(join(dir, '.factory', 'protected.lock'));

const DIRECT = /^\s*node[ \t]+(?:"(?:[^"]*[\\/])?install\.mjs"|'(?:[^']*[\\/])?install\.mjs'|(?:[^\s"']*[\\/])?install\.mjs)(?=\s)/i;
function rewritesLocked(segment) {
  const words = segment.replace(/["'`]/g, '');
  const named = /(^|[\s/\\=])install\.mjs(?![\w.-])/i;
  if (!named.test(words) && !named.test(words.replace(/\\/g, ''))) return false;
  if (pureSearch(segment)) return false;
  if (!/[$`(){}<>]/.test(segment) && /^\s*(cat|head|tail|wc|ls|diff|Get-Content|git\s+(add|blame|commit|diff|log|show|status))\s/.test(words)) return false;
  const bare = segment.replace(/'[^']*'|"[^"]*"/g, '_');
  if (DIRECT.test(segment) && !/[#<>\x60]|\$\(|\\[\s"']/.test(segment) &&/\s--dry-run(\s|$)/.test(bare)) return false;
  const given = segment.match(/--project[ \t]+("[^"]*"|'[^']*'|\S+)/)?.[1].replace(/^["']|["']$/g, '');
  if (given && /^~|[$`%]/.test(given)) return true;
  const projects = given ? [cwd, cd.dir ?? cwd].map((from) => resolve(from, native(given))) : [];
  return [cwd, topOf(cwd), cd.dir, cd.dir && topOf(cd.dir), ...projects].some(lockedAt);
}

const syntaxCheck = /^node --check (?!-)[\w./:-]+$/.test(command);
const installing = !syntaxCheck && forms.some((text) => text.replace(/\s2>(&1|\/dev\/null)(?=\s|$)/g, ' ').split(/[;&|\r\n]/).some(rewritesLocked));
const unlocking = !searching && (/unlock\.mjs/.test(plain) || /unlock\.mjs/.test(command));
const asks = [
  merging && `Merging a pull request is ${config.owner}'s call.`,
  unlocking && `Opening an unlock window is ${config.owner}'s call.`,
  installing && `Running the installer rewrites the guard, hooks and settings: ${config.owner}'s call.`,
].filter(Boolean);
if (asks.length) {
  const permissionDecisionReason = asks.join(' ');
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason } }));
}
