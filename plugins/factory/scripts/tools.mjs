import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPrereqs } from './prereq.mjs';
import { copyScanned, gitEntries, scanTargets, treeOf } from './scantree.mjs';

export { scanTargets, treeOf };

const HERE = dirname(fileURLToPath(import.meta.url));
export const MANIFEST = JSON.parse(readFileSync(join(HERE, '..', 'references', 'tools.json'), 'utf8'));
export const SCOPES = ['user', 'project', 'local'];
const claudeHome = () => process.env.FACTORY_CLAUDE_HOME || join(homedir(), '.claude');

export function which(name) {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    for (const ext of exts) {
      const path = join(dir, name + ext);
      if (existsSync(path) && !statSync(path).isDirectory()) return path;
    }
  }
  return null;
}

const sh = (program, args, opts = {}) => {
  const path = which(program);
  if (!path) return { ok: false, out: `${program} not found on PATH`, missing: true };
  const r = spawnSync(path, args, { encoding: 'utf8', ...opts });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(), missing: false, timedOut: r.error?.code === 'ETIMEDOUT' };
};
const tool = (name) => MANIFEST.tools.find((t) => t.name === name) ?? fail(`unknown tool "${name}". Known: ${MANIFEST.tools.map((t) => t.name).join(', ')}`);
const isCommit = (pin) => /^[0-9a-f]{7,40}$/.test(pin);
const fail = (message) => {
  throw new Error(`factory tools: ${message}`);
};
const headOf = (dir) => sh('git', ['-C', dir, 'rev-parse', 'HEAD']).out;

export const sourceDir = (t) => join(claudeHome(), 'plugin-sources', `${t.repo.split('/')[1]}-${t.pin}`);
export const scanRecord = (t, tree) => join(claudeHome(), 'plugin-sources', '.scans', `${t.name}-${tree}.json`);
export const skillTarget = (scope, project) => join(scope === 'user' ? claudeHome() : join(project, '.claude'), 'skills');

function pluginList(project) {
  const r = sh('claude', ['plugin', 'list', '--json'], { cwd: project });
  try {
    return r.ok ? JSON.parse(r.out.slice(r.out.indexOf('['))) : null;
  } catch {
    return null;
  }
}

const UI_FILES = /\.(html|tsx|jsx|vue|svelte|xaml|razor|cshtml|storyboard|swiftui|kv)$|(^|\/)(react|vue|svelte|@angular\/core|next|flutter)\b/i;

export function detect(project) {
  const r = sh('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: project });
  const found = new Set();
  if (r.ok && r.out.split('\n').some((f) => UI_FILES.test(f))) found.add('ui');
  const pkg = join(project, 'package.json');
  if (!found.has('ui') && existsSync(pkg) && /"(react|vue|svelte|@angular\/core|next|solid-js|preact)"/.test(readFileSync(pkg, 'utf8'))) found.add('ui');
  return found;
}

export function check(project = process.cwd()) {
  const has = detect(project);
  const rows = [];
  const major = Number(process.versions.node.split('.')[0]);
  rows.push({ name: 'node', for: 'everything', ok: major >= MANIFEST.node.floor, status: `${process.versions.node} (need ${MANIFEST.node.floor} or newer)` });
  const plugins = MANIFEST.tools.some((t) => t.kind === 'plugin') ? pluginList(project) : [];
  for (const t of MANIFEST.tools) {
    let status = 'missing';
    let anyOn = false;
    if (t.kind === 'cli') {
      const r = sh(t.check[0], t.check.slice(1));
      if (r.ok) status = r.out.split('\n')[0];
      if (r.ok && t.pin && !status.includes(t.pin.replace(/^v/, ''))) status += ` (pinned ${t.pin} is newer or differs)`;
    } else if (t.kind === 'plugin') {
      if (plugins === null) status = 'unknown (claude CLI not found)';
      else {
        const mine = plugins.filter((p) => p.id.startsWith(`${t.plugin}@`));
        const hits = [...new Set(mine.map((p) => `${p.version}, ${p.scope}${p.enabled ? '' : ', disabled'}`))];
        if (hits.length) status = hits.join('; ');
        anyOn = mine.some((p) => p.enabled);
      }
      if (status === 'missing' && existsSync(join(skillTarget('user', project), t.name, 'SKILL.md'))) status = 'installed as a skills folder, user';
    } else {
      const where = SCOPES.filter((s) => s !== 'local').filter((s) => existsSync(join(skillTarget(s, project), t.name, 'SKILL.md')));
      if (where.length) status = `installed, ${where.join(' and ')}`;
    }
    const relevant = !t.when || has.has(t.when);
    rows.push({ name: t.name, for: t.for, tier: t.tier ?? 'optional', required: t.tier === 'required', relevant, when: t.when ?? null, ok: !/^(missing|unknown)/.test(status) && (t.kind !== 'plugin' || anyOn || !status.includes('disabled')), status, pin: t.pin ?? '' });
  }
  return rows;
}

export function fetchTool(name) {
  const t = tool(name);
  if (t.kind === 'cli') fail(`${name} is a program, not a skill: use "install"`);
  const dir = sourceDir(t);
  const url = `https://github.com/${t.repo}.git`;
  if (!existsSync(dir)) {
    mkdirSync(dirname(dir), { recursive: true });
    // WHY: the scan key hashes file bytes, so line endings must not follow the machine's git settings; clone -c also saves them for the checkout below.
    const clone = ['clone', '--quiet', '-c', 'core.autocrlf=false', '-c', 'core.eol=lf'];
    const r = isCommit(t.pin) ? sh('git', [...clone, '--filter=blob:none', url, dir]) : sh('git', [...clone, '--depth', '1', '--branch', t.pin, url, dir]);
    if (!r.ok) fail(`clone failed: ${r.out}`);
    if (isCommit(t.pin) && !sh('git', ['-C', dir, 'checkout', '--quiet', '--detach', t.commit]).ok) fail(`commit ${t.commit} not found in ${t.repo}`);
  }
  const head = headOf(dir);
  if (head !== t.commit) fail(`${dir} is at ${head.slice(0, 12)}, not the pinned commit ${t.commit.slice(0, 12)} (${t.pin}). The tag may have moved: do not install. Move the folder aside and tell the owner.`);
  return dir;
}

export function knownScan(t, tree) {
  if (t.scan?.tree === tree) return { ...t.scan, from: 'tools.json' };
  const file = scanRecord(t, tree);
  return existsSync(file) ? { ...JSON.parse(readFileSync(file, 'utf8')), from: file } : null;
}

export function scanTool(name, { force = false } = {}) {
  const t = tool(name);
  const dir = fetchTool(name);
  const tree = treeOf(t, dir);
  const known = force ? null : knownScan(t, tree);
  if (known?.tree === tree) return { ...known, cached: true };
  const runs = scanTargets(t, dir).map((target) => sh('skillspector', ['scan', target, '--no-llm']));
  const r = { ok: runs.every((x) => x.ok), missing: runs.some((x) => x.missing), out: runs.map((x) => x.out).join('\n\n') };
  if (r.missing) fail('skillspector is not installed. Install it first: tools.mjs install skillspector');
  const scanner = `skillspector ${sh('skillspector', ['--version']).out.replace(/^\D*/, '')} --no-llm`;
  const record = { name, pin: t.pin, commit: headOf(dir), path: t.path ?? '', tree, scanner, date: new Date().toISOString().slice(0, 10), clean: r.ok };
  const file = scanRecord(t, tree);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...record, report: r.out }, null, 2)}\n`);
  return { ...record, from: file, report: r.out, cached: false };
}

export function refuseLinks(folder, within = null, wholeClone = false) {
  if (within) {
    let at = within;
    for (const part of relative(within, folder).split(/[\\/]/).filter(Boolean)) {
      at = join(at, part);
      if (lstatSync(at).isSymbolicLink()) fail(`${at} is a link. The path to a scanned folder must not contain one; do not install.`);
    }
  }
  for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true })) {
    if (entry.isSymbolicLink()) fail(`${join(entry.parentPath, entry.name)} is a link. A scanned folder must not point outside itself; do not install.`);
    if (wholeClone && entry.name === '.git' && entry.parentPath !== folder) fail(`${join(entry.parentPath, entry.name)} is a .git folder the scan did not cover; do not install.`);
  }
}

export function narrowMarket(t, dir, tree) {
  const market = `${dir}-market-${tree.slice(0, 12)}`;
  const manifest = join(market, '.claude-plugin', 'marketplace.json');
  const listing = `${JSON.stringify({ name: t.marketplace, owner: { name: 'factory init' }, plugins: [{ name: t.plugin, source: `./${t.plugin}` }] }, null, 2)}\n`;
  const source = join(dir, t.path);
  const copy = join(market, t.plugin);
  refuseLinks(source, dir);
  // WHY: a cached copy may have changed since the scan, so it is used only if it still equals the scanned folder.
  if (existsSync(market)) {
    refuseLinks(market);
    const same = existsSync(manifest) && readFileSync(manifest, 'utf8') === listing && treeOf({}, copy) === treeOf({}, source) && !gitEntries(copy).length;
    if (!same) fail(`${market} does not match the scanned files. Ask the owner to delete it, then install again.`);
    return market;
  }
  copyScanned(source, copy);
  mkdirSync(dirname(manifest), { recursive: true });
  writeFileSync(manifest, listing);
  return market;
}

const run = (program, args, opts) => {
  const r = sh(program, args, opts);
  if (!r.ok) fail(`${[program, ...args].join(' ')} failed:\n${r.out}`);
  return r.out;
};

export function installTool(name, { scope = 'user', project = process.cwd(), noScan = false, acceptFindings = false } = {}) {
  const t = tool(name);
  if (!SCOPES.includes(scope)) fail(`scope must be one of ${SCOPES.join(', ')}`);
  if (t.kind === 'cli') {
    const cmd = t.install[process.platform] ?? t.install.any;
    if (!cmd) fail(`no install command for ${process.platform}. Install ${name} by hand${t.repo ? ` from https://github.com/${t.repo}` : ''}.`);
    return run(cmd[0], cmd.slice(1));
  }
  const dir = sourceDir(t);
  if (!existsSync(dir)) fail(`not fetched. Run: tools.mjs scan ${name}`);
  const head = headOf(dir);
  if (head !== t.commit) fail(`${dir} is at ${head.slice(0, 12)}, not the pinned commit ${t.commit.slice(0, 12)}. Do not install.`);
  const tree = treeOf(t, dir);
  if (!noScan) {
    const known = knownScan(t, tree);
    if (known?.tree !== tree) fail(`no scan on record for ${name} at ${t.pin}. Run: tools.mjs scan ${name}, and show the owner the findings.`);
    if (!known.clean && !acceptFindings) fail(`the scan of ${name} reported findings. Show them to the owner; install only with --accept-findings after their yes.`);
  }
  if (t.kind === 'plugin') {
    if (!t.path) refuseLinks(dir, null, true);
    run('claude', ['plugin', 'marketplace', 'add', t.path ? narrowMarket(t, dir, tree) : dir, '--scope', scope], { cwd: project });
    return run('claude', ['plugin', 'install', `${t.plugin}@${t.marketplace}`, '--scope', scope], { cwd: project });
  }
  const dest = join(skillTarget(scope, project), t.name);
  refuseLinks(join(dir, t.path), dir);
  copyScanned(join(dir, t.path), dest);
  if (scope === 'local') {
    const common = resolve(project, sh('git', ['-C', project, 'rev-parse', '--git-common-dir']).out);
    mkdirSync(join(common, 'info'), { recursive: true });
    appendFileSync(join(common, 'info', 'exclude'), `\n.claude/skills/${t.name}/\n`);
  }
  return `copied ${t.path} to ${dest}`;
}

const arg = (flag) => {
  const at = process.argv.indexOf(flag);
  return at === -1 ? undefined : process.argv[at + 1];
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, name] = process.argv.slice(2);
  const project = resolve(arg('--project') ?? process.cwd());
  try {
    if (command === 'check') {
      const rows = check(project);
      if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 2));
      else {
        const mark = (r) => (r.ok ? 'ok' : r.required || r.name === 'node' ? 'NEEDED' : r.relevant ? 'missing' : 'not needed');
        const part = (title, list) => (list.length ? [`\n${title}`, '| Tool | Used for | Status | Pin |', '| --- | --- | --- | --- |', ...list.map((r) => `| ${mark(r)} ${r.name} | ${r.for}${r.when && !r.relevant ? ` (only for projects with a ${r.when})` : ''} | ${r.status} | ${r.pin ?? ''} |`)] : []);
        console.log([...part('Required', rows.filter((r) => r.required || r.name === 'node')), ...part('Optional', rows.filter((r) => !r.required && r.name !== 'node'))].join('\n').trim());
      }
      process.exitCode = rows.some((r) => !r.ok && (r.required || r.name === 'node')) ? 1 : 0;
    } else if (command === 'prereq') {
      const at = process.argv.indexOf('--run');
      const given = at === -1 ? undefined : (process.argv[at + 1] ?? '');
      const { rows, hash } = runPrereqs(project, sh, { run: given });
      console.log(rows.length ? rows.map((r) => r.line).join('\n') : 'no prerequisites in .factory/config.json');
      if (rows.length && given === undefined) console.log(`list hash: ${hash}\nnothing was run. Show the owner this list and its hash; after their yes, run again with --run ${hash}.`);
      process.exitCode = rows.some((r) => !r.ok) ? 1 : 0;
    } else if (command === 'fetch') console.log(fetchTool(name));
    else if (command === 'scan') {
      const r = scanTool(name, { force: process.argv.includes('--force') });
      console.log(r.cached ? `scan reused: ${name} folder ${r.tree.slice(0, 12)} was scanned on ${r.date} (${r.scanner}), ${r.clean ? 'clean' : 'with findings'}; from ${r.from}. Nothing changed, so it is not scanned again.` : `${r.report}\n\nscan ${r.clean ? 'passed' : 'reported findings'}; recorded in ${r.from}. Show the owner the findings before installing.`);
    } else if (command === 'install') console.log(installTool(name, { scope: arg('--scope') ?? 'user', project, noScan: process.argv.includes('--no-scan'), acceptFindings: process.argv.includes('--accept-findings') }));
    else {
      console.error('usage: tools.mjs check [--json] [--project dir] | fetch <tool> | scan <tool> | prereq [--run <hash>] [--project dir] | install <tool> --scope user|project|local [--project dir] [--no-scan] [--accept-findings]');
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
