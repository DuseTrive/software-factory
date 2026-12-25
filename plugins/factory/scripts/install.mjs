import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = join(HERE, '..', 'templates');
const START = '<!-- factory:start -->';
const END = '<!-- factory:end -->';
const BUILTIN = ['.claude/settings.json', '.claude/hooks/**', '.claude/agents/**', '.factory/**', 'docs/factory/03-flows.md', 'docs/factory/04-security.md', 'docs/factory/05-guardrails.md', 'docs/factory/SELFTEST.md', '.githooks/**', '.github/workflows/**'];
const ASK_CMD = ['gh pr merge:*', 'node .factory/guard/unlock.mjs:*', 'node .factory\\guard\\unlock.mjs:*'];
const DENY_BASH = ['git push --force:*', 'git push -f:*', 'git push --force-with-lease:*', 'git branch -D:*', 'git commit --no-verify:*', 'node .factory/guard/protected.mjs --relock:*', 'node .factory/guard/checks.mjs --baseline:*'];
const HISTORICAL = ['Bash(gh pr merge:*)', ...['CLAUDE.md', 'docs/factory/**', 'docs/factory/01-brief.md', 'docs/factory/02-stack.md', 'docs/factory/06-testing.md'].flatMap((g) => [`Edit(/${g})`, `Write(/${g})`])];
const NOTES = ['STATE.md', 'DECISIONS.md', 'ISSUES.md', 'LOG.md'];

const hookCommand = (name) => `node "$CLAUDE_PROJECT_DIR/.claude/hooks/${name}.mjs"`;
const entry = (name, extra = {}) => ({ hooks: [{ type: 'command', command: hookCommand(name), ...extra }] });
const HOOKS = {
  PreToolUse: [{ matcher: 'Edit|Write|MultiEdit|NotebookEdit', ...entry('guard-files') }, { matcher: 'Bash|PowerShell', ...entry('guard-bash') }],
  PostToolUse: [{ matcher: 'Edit|Write|MultiEdit', ...entry('fast-check', { timeout: 150 }) }, { matcher: '*', ...entry('step-counter') }],
  PreCompact: [entry('pre-compact')],
  SessionStart: [{ matcher: 'startup|resume|compact', ...entry('session-start') }],
  Stop: [entry('verify-gate', { timeout: 600 })],
  SubagentStop: [entry('verify-gate', { timeout: 600 })],
};

const MODEL = /^(haiku|sonnet|opus|fable|inherit|claude-[\w.-]+)$/;
const fail = (message) => {
  throw new Error(`factory install: ${message}`);
};
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function render(text, config, extra = {}) {
  const values = {
    owner: config.owner,
    baseBranch: config.baseBranch ?? 'main',
    agentPrefix: config.agentBranchPrefix ?? 'agent/',
    label: config.approvalLabel ?? 'factory-change-approved',
    mainBranches: (config.mainBranches ?? ['main', 'master']).join(', '),
    fileLines: config.limits?.fileLines ?? 250,
    fileWarn: config.limits?.fileWarn ?? 200,
    functionLines: config.limits?.functionLines ?? 50,
    checkpointEvery: config.limits?.checkpointEvery ?? 100,
    maxAgents: config.limits?.maxParallelAgents ?? 4,
    maxWhy: config.comments?.maxWhyPerFile ?? 3,
    diffLines: config.limits?.diffLines ?? 400,
    denyRead: (config.secrets?.denyRead ?? ['**/.env*']).map((g) => `\`${g}\``).join(', '),
  };
  Object.assign(values, extra);
  return text.replace(/\{\{(\w+)\}\}/g, (all, key) => (key in values ? String(values[key]) : all));
}

function lineCounts(before, after) {
  const split = (text) => text.split('\n').filter((line, i, all) => line || i < all.length - 1);
  const [a, b] = [split(before), split(after)];
  let row = new Array(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(next[j], row[j + 1])));
    row = next;
  }
  return { added: b.length - row[b.length], removed: a.length - row[b.length] };
}

function writer(root, dryRun) {
  const changes = [];
  const put = (rel, content, { executable = false } = {}) => {
    const path = join(root, rel);
    if (!dryRun) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
      if (executable) chmodSync(path, 0o755);
      return;
    }
    // WHY: the lock hashes ignore CRLF, so a CRLF checkout is not a change
    const lf = (text) => text.replace(/\r\n/g, '\n');
    const old = existsSync(path) ? lf(readFileSync(path, 'utf8')) : null;
    const mode = executable && old !== null && process.platform !== 'win32' && (statSync(path).mode & 0o111) !== 0o111;
    if (old !== lf(content) || mode) changes.push({ rel, mode, action: old === null ? 'create' : 'change', ...lineCounts(old ?? '', lf(content)) });
  };
  return { put, changes };
}

function copyDir(put, from, to, config, { renderMd = false, executable = false } = {}) {
  for (const name of readdirSync(from)) {
    const text = readFileSync(join(from, name), 'utf8');
    put(`${to}/${name}`, renderMd && name.endsWith('.md') ? render(text, config, { model: config.models?.[name.replace(/\.md$/, '')] ?? 'sonnet' }) : text, { executable });
  }
}

const OWN_HOOK = new RegExp(`\\$(?:CLAUDE_PROJECT_DIR|\\{CLAUDE_PROJECT_DIR\\})"?/\\.claude/hooks/(${readdirSync(join(TEMPLATES, 'hooks')).map((n) => n.replaceAll('.', '\\.')).join('|')})(?![\\w.-])`);

function replaceHooks(existing, event, entries, removed) {
  const back = new Set(entries.flatMap((e) => e.hooks.map((h) => `${e.matcher ?? ''} ${h.command}`)));
  const kept = existing.flatMap((e) => {
    const own = (e.hooks ?? []).filter((h) => OWN_HOOK.test(String(h.command)));
    removed.push(...own.filter((h) => !back.has(`${e.matcher ?? ''} ${h.command}`)).map((h) => `${event}${e.matcher ? ` [${e.matcher}]` : ''}: ${h.command}`));
    if (!own.length) return [e];
    const rest = e.hooks.filter((h) => !own.includes(h));
    return rest.length ? [{ ...e, hooks: rest }] : [];
  });
  return [...kept, ...entries];
}

export function mergeSettings(settings, config, { retireOld = false, report = {} } = {}) {
  if (!isObject(settings)) fail('.claude/settings.json is not a JSON object');
  if (settings.permissions !== undefined && !isObject(settings.permissions)) fail('"permissions" is not an object');
  if (settings.hooks !== undefined && !isObject(settings.hooks)) fail('"hooks" is not an object');
  const locked = [...BUILTIN, ...(config.protected ?? [])];
  const deny = [
    ...locked.flatMap((g) => [`Edit(/${g})`, `Write(/${g})`]),
    ...(config.secrets?.denyRead ?? ['**/.env*', '**/*.pem', '**/*.pfx', '**/*.key', '**/secrets/**']).map((g) => `Read(${g})`),
    ...DENY_BASH.map((c) => `Bash(${c})`),
  ];
  const out = { ...settings, permissions: { ...(settings.permissions ?? {}) }, hooks: { ...(settings.hooks ?? {}) } };
  if (settings.factoryManaged !== undefined && (!isObject(settings.factoryManaged) || (settings.factoryManaged.deny !== undefined && !Array.isArray(settings.factoryManaged.deny)))) fail('"factoryManaged" is not an object with a deny list');
  const managed = settings.factoryManaged?.deny ?? [];
  const present = HISTORICAL.filter((r) => (settings.permissions?.deny ?? []).includes(r));
  const retired = new Set([...managed.filter((r) => !deny.includes(r)), ...(retireOld ? HISTORICAL : [])]);
  report.kept = settings.factoryManaged === undefined && !retireOld ? present.filter((r) => !deny.includes(r)) : [];
  out.permissions.deny = [...new Set([...(settings.permissions?.deny ?? []).filter((r) => !retired.has(r)), ...deny])];
  report.retired = (settings.permissions?.deny ?? []).filter((r) => !out.permissions.deny.includes(r));
  out.factoryManaged = { ...(settings.factoryManaged ?? {}), deny };
  out.permissions.ask = [...new Set([...(settings.permissions?.ask ?? []), ...['Bash', 'PowerShell'].flatMap((t) => ASK_CMD.map((c) => `${t}(${c})`))])];
  report.hooks = [];
  for (const [event, entries] of Object.entries(HOOKS)) out.hooks[event] = replaceHooks(out.hooks[event] ?? [], event, entries, report.hooks);
  return out;
}

export function mergeClaudeMd(existing, block) {
  const count = (t) => existing.split(t).length - 1;
  const a = existing.indexOf(START);
  const b = existing.indexOf(END);
  if (count(START) > 1 || count(END) > 1 || (a === -1) !== (b === -1) || (a !== -1 && b < a)) fail('CLAUDE.md has orphan, duplicate or misordered factory markers; fix by hand');
  if (a !== -1) return existing.slice(0, a) + block + existing.slice(b + END.length);
  const head = existing.trim() ? `${existing.replace(/\s*$/, '')}\n\n` : '# CLAUDE.md\n\nProject commands, architecture in brief and hard rules go above this line, written from `docs/factory/`.\n\n';
  return `${head}${block}\n`;
}

const ECOSYSTEMS = { 'package.json': 'npm', 'requirements.txt': 'pip', 'pyproject.toml': 'pip', 'go.mod': 'gomod', 'Cargo.toml': 'cargo', 'pom.xml': 'maven', Gemfile: 'bundler', 'composer.json': 'composer' };

export function dependabotConfig(root) {
  const found = [...new Set(['github-actions', ...Object.entries(ECOSYSTEMS).filter(([file]) => existsSync(join(root, file))).map(([, name]) => name)])];
  const blocks = found.map((name) => `  - package-ecosystem: ${name}\n    directory: /\n    schedule:\n      interval: daily\n    open-pull-requests-limit: 5\n`);
  return `version: 2\nupdates:\n${blocks.join('')}`;
}

function readProject(root) {
  let config;
  try {
    config = JSON.parse(readFileSync(join(root, '.factory', 'config.json'), 'utf8'));
  } catch (e) {
    fail(`.factory/config.json is not valid JSON (${e.message})`);
  }
  if (!config.owner || config.owner === 'OWNER NAME') fail('.factory/config.json has no owner yet');
  for (const [agent, model] of Object.entries(config.models ?? {})) if (!MODEL.test(model)) fail(`models.${agent} is "${model}", not haiku, sonnet, opus, fable, inherit or a claude-* id`);
  const settingsPath = join(root, '.claude', 'settings.json');
  let settings = {};
  if (existsSync(settingsPath)) {
    try {
      settings = JSON.parse(readFileSync(settingsPath, 'utf8'));
    } catch (e) {
      fail(`.claude/settings.json is not valid JSON (${e.message})`);
    }
  }
  return { config, settings };
}

function seedProject(put, root) {
  const created = [];
  const seed = (rel, content) => {
    if (existsSync(join(root, rel))) return;
    put(rel, content);
    created.push(rel);
  };
  seed('.github/workflows/factory.yml', readFileSync(join(TEMPLATES, 'ci', 'factory.yml'), 'utf8'));
  seed('.github/dependabot.yml', dependabotConfig(root));
  seed('.gitleaks.toml', readFileSync(join(TEMPLATES, 'gitleaks.toml'), 'utf8'));
  seed('SECURITY.md', readFileSync(join(TEMPLATES, 'SECURITY.md'), 'utf8'));
  seed('.github/pull_request_template.md', readFileSync(join(TEMPLATES, 'pull_request_template.md'), 'utf8'));
  seed('.gitattributes', readFileSync(join(TEMPLATES, 'gitattributes'), 'utf8').replace(/\r\n/g, '\n'));
  seed('CORRECTIONS.md', readFileSync(join(TEMPLATES, 'CORRECTIONS.md'), 'utf8'));
  seed('docs/map/purposes.json', '{}\n');
  for (const note of NOTES) seed(`.wrapup/${note}`, `# ${note.replace('.md', '')}\n`);
  return created;
}

function ruleChanges(before, after) {
  const added = (key) => after.permissions[key].filter((r) => !(before.permissions?.[key] ?? []).includes(r));
  return { denyAdded: added('deny'), askAdded: added('ask') };
}

export function install(project, { retireOld = false, dryRun = false } = {}) {
  const root = resolve(project);
  const configPath = join(root, '.factory', 'config.json');
  if (!existsSync(join(root, '.git'))) fail(`${root} is not a git repository (run git init first)`);
  const { put, changes } = writer(root, dryRun);
  if (!existsSync(configPath)) {
    put('.factory/config.json', readFileSync(join(TEMPLATES, 'config.example.json'), 'utf8'));
    return dryRun ? { status: 'dry-run', changes } : { status: 'config-created', configPath };
  }
  const { config, settings } = readProject(root);
  const report = {};
  const merged = mergeSettings(settings, config, { retireOld, report });
  const mdPath = join(root, 'CLAUDE.md');
  const md = mergeClaudeMd(existsSync(mdPath) ? readFileSync(mdPath, 'utf8') : '', render(readFileSync(join(TEMPLATES, 'CLAUDE.factory.md'), 'utf8'), config).trim());

  copyDir(put, join(TEMPLATES, 'guard'), '.factory/guard', config);
  copyDir(put, join(TEMPLATES, 'hooks'), '.claude/hooks', config);
  copyDir(put, join(TEMPLATES, 'agents'), '.claude/agents', config, { renderMd: true });
  copyDir(put, join(TEMPLATES, 'githooks'), '.githooks', config, { executable: true });
  put('.claude/settings.json', `${JSON.stringify(merged, null, 2)}\n`);
  put('CLAUDE.md', md);
  const created = seedProject(put, root);
  if (!dryRun) execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root });
  const result = { status: 'installed', created, kept: report.kept, retired: report.retired, hooks: report.hooks };
  if (!dryRun) return result;
  const hooksPath = spawnSync('git', ['config', '--local', '--get', 'core.hooksPath'], { cwd: root, encoding: 'utf8' }).stdout.trim() !== '.githooks';
  return { ...result, status: 'dry-run', changes, hooksPath, ...ruleChanges(settings, merged) };
}

function dryRunText({ changes, hooksPath = false, denyAdded = [], retired = [], askAdded = [], hooks = [], kept = [] }) {
  const lines = [
    ...changes.map((c) => `${c.action} ${c.rel} (+${c.added} -${c.removed}${c.mode ? ', mode 755' : ''})`),
    ...(hooksPath ? ['git config core.hooksPath: would be set to .githooks'] : []),
    ...retired.map((r) => `deny rule removed: ${r}`),
    ...denyAdded.map((r) => `deny rule added: ${r}`),
    ...askAdded.map((r) => `ask rule added: ${r}`),
    ...hooks.map((h) => `hook entry removed: ${h}`),
  ];
  return [
    lines.length ? 'factory dry run: nothing was written. An install would do this:' : 'factory dry run: up to date.',
    ...lines,
    kept.length ? `old rules kept: ${kept.join(', ')}. --retire-old would drop the ones the old installer wrote.` : '',
  ].filter(Boolean).join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--project');
  try {
    const result = install(at === -1 ? process.cwd() : process.argv[at + 1], { retireOld: process.argv.includes('--retire-old'), dryRun: process.argv.includes('--dry-run') });
    if (result.status === 'dry-run') console.log(dryRunText(result));
    else if (result.status === 'config-created') console.log(`factory install: wrote ${result.configPath}. Fill it in from docs/factory/02-stack.md, then run this again.`);
    else console.log(['factory install: guard, hooks, agents, git hooks, settings and CLAUDE.md written.', result.created.length ? `Created: ${result.created.join(', ')}` : '', result.kept.length ? `old rules kept: ${result.kept.join(', ')}. Run again with --retire-old to drop the ones the old installer wrote.` : '', result.retired.length ? `old rules retired: ${result.retired.join(', ')}` : '', ...result.hooks.map((h) => `hook entry removed: ${h}`), "An unlock window lifts the hooks' blocks only; the settings deny rules on locked paths still apply to Edit and Write during the window.", 'Next: node .factory/guard/selftest.mjs --write, then the owner relocks.'].filter(Boolean).join('\n'));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
