import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLAN = 'docs/progress/PLAN.md';
const ITEM = /^- \[( |~|x|-)\] \((\d+)\) (.+)$/;
const START = '<!-- summary:start -->';
const END = '<!-- summary:end -->';
const RESERVED = ['Summary', 'History'];
const STATE = { todo: ' ', doing: '~', done: 'x', dropped: '-' };
const today = () => process.env.FACTORY_TODAY || new Date().toISOString().slice(0, 10);
const bar = (p, w) => {
  const f = Math.round((p / 100) * w);
  return `${'█'.repeat(f)}${'░'.repeat(w - f)}`;
};

export function parse(text) {
  const items = [];
  let section = 'General';
  text.split(/\r?\n/).forEach((line, i) => {
    const h = line.match(/^## (.+)$/);
    if (h) section = h[1].trim();
    const m = line.match(ITEM);
    if (m && !RESERVED.includes(section)) items.push({ line: i, mark: m[1], weight: Number(m[2]), name: m[3].trim(), section });
  });
  return items;
}

export function score(items) {
  const live = items.filter((i) => i.mark !== '-');
  const total = live.reduce((a, i) => a + i.weight, 0);
  const done = live.reduce((a, i) => a + (i.mark === 'x' ? i.weight : i.mark === '~' ? i.weight / 2 : 0), 0);
  return { total, done, percent: total ? Math.round((100 * done) / total) : 0, open: live.filter((i) => i.mark !== 'x').length };
}

export function summary(items) {
  const all = score(items);
  const parts = [...new Set(items.map((i) => i.section))]
    .map((s) => ({ s, ...score(items.filter((i) => i.section === s)) }))
    .filter((x) => x.total);
  const width = Math.max(0, ...parts.map((x) => x.s.length));
  const next = items.find((i) => i.mark === '~') ?? items.find((i) => i.mark === ' ');
  return [
    `Progress  ${bar(all.percent, 20)}  ${String(all.percent).padStart(3)}%  ${all.done} of ${all.total} pts`,
    ...parts.map((x) => `  ${x.s.padEnd(width)}  ${bar(x.percent, 10)}  ${String(x.percent).padStart(3)}%`),
    ...(next ? [`  next: ${next.name}`] : []),
  ].join('\n');
}

export function refresh(text, note = '') {
  const items = parse(text);
  const { percent } = score(items);
  let out = text.replace(new RegExp(`${START}[\\s\\S]*?${END}`), `${START}\n${summary(items)}\n${END}`);
  const last = [...out.matchAll(/^- \d{4}-\d{2}-\d{2} (\d+)%/gm)].pop();
  if (!last || Number(last[1]) !== percent || note) out = `${out.replace(/\s+$/, '')}\n- ${today()} ${percent}%${note ? `: ${note}` : ''}\n`;
  return out;
}

const clean = (t) => String(t).replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
const skeleton = () => `# Plan and progress\n\nThe percent is computed from the items below. Each \`##\` heading is one part of the work, with its own percent. Add items when scope grows; mark an item dropped, not deleted, when scope shrinks.\n\n## Summary\n\n${START}\n${END}\n\n## History\n`;

const insertLine = (text, section, line) => {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === `## ${section}`);
  if (at === -1) return text.replace(/\n## History/, `\n## ${section}\n\n${line}\n\n## History`);
  let end = at + 1;
  while (end < lines.length && !/^## /.test(lines[end])) end++;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, line);
  return lines.join('\n');
};

export function addItem(text, name, weight = 1, section = 'General') {
  return insertLine(text, section, `- [ ] (${Math.max(1, Math.min(20, Number(weight) || 1))}) ${clean(name)}`);
}

const pick = (items, which) => {
  const hit = /^\d+$/.test(which) ? items[Number(which) - 1] : items.filter((i) => i.name.toLowerCase().includes(which.toLowerCase()));
  const one = Array.isArray(hit) ? (hit.length === 1 ? hit[0] : null) : hit;
  if (!one) throw new Error(Array.isArray(hit) && hit.length ? `"${which}" matches ${hit.length} items; use the number` : `no item "${which}"`);
  return one;
};

export function setState(text, which, state) {
  if (!STATE[state]) throw new Error(`state must be one of ${Object.keys(STATE).join(', ')}`);
  const one = pick(parse(text), which);
  const lines = text.split(/\r?\n/);
  lines[one.line] = lines[one.line].replace(/^- \[.\]/, `- [${STATE[state]}]`);
  return lines.join('\n');
}

export function moveItem(text, which, section) {
  if (!section || RESERVED.includes(section)) throw new Error('move needs --section "<part>" (not Summary or History)');
  const one = pick(parse(text), which);
  const lines = text.split(/\r?\n/);
  const [line] = lines.splice(one.line, 1);
  return insertLine(lines.join('\n'), section, line);
}

export function seed(flowsText) {
  let text = skeleton();
  for (const [name, w] of [['Brief approved', 1], ['Stack, flows and security approved', 2], ['Locked and guard installed', 1], ['Merge gate passed', 2], ['Release gate passed', 2]]) {
    text = addItem(text, name, w, 'Stages and gates');
  }
  for (const sec of flowsText.split(/^(?=#{1,2} )/m).filter((x) => /^Trigger:/m.test(x))) {
    const title = sec.match(/^##[ \t]+(\S.*)/)?.[1].trim();
    if (!title) continue;
    text = addItem(text, `Build flow: ${title}`, 3, 'Flows');
    text = addItem(text, `Flow test: ${title}`, 1, 'Flows');
  }
  return text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
  const root = resolve(flag('--project') ?? process.cwd());
  const file = join(root, PLAN);
  const [command, a, b] = args.filter((x, i) => !x.startsWith('--') && !(i && args[i - 1].startsWith('--')));
  try {
    if (command === 'seed') {
      const flows = join(root, 'docs/factory/03-flows.md');
      if (existsSync(file)) throw new Error(`${PLAN} exists; use add, set or move`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, refresh(seed(existsSync(flows) ? readFileSync(flows, 'utf8') : ''), 'plan seeded'));
    } else if (!existsSync(file)) throw new Error(`no ${PLAN}; run: node progress.mjs seed --project .`);
    else if (command === 'add') writeFileSync(file, refresh(addItem(readFileSync(file, 'utf8'), a, flag('--weight'), flag('--section')), `scope: added "${clean(a)}"`));
    else if (command === 'set') writeFileSync(file, refresh(setState(readFileSync(file, 'utf8'), a, b)));
    else if (command === 'move') writeFileSync(file, refresh(moveItem(readFileSync(file, 'utf8'), a, flag('--section'))));
    else if (command !== 'show') throw new Error('usage: progress.mjs seed | add "<name>" [--weight n] [--section part] | set <number|name> todo|doing|done|dropped | move <number|name> --section part | show   [--project dir]');
    console.log(summary(parse(readFileSync(file, 'utf8'))));
  } catch (e) {
    console.error(`progress: ${e.message}`);
    process.exitCode = 1;
  }
}
