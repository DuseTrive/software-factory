import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = join(fileURLToPath(import.meta.url), '..', '..');
const FLOOR_FILES = ['README.md', 'plugins/factory/skills/lock/SKILL.md'];
const MANIFEST = 'plugins/factory/references/tools.json';

export function latestLts(schedule, today) {
  return Object.entries(schedule)
    .filter(([, v]) => v.lts && v.lts <= today && v.end > today)
    .map(([k]) => Number(k.slice(1)))
    .reduce((a, b) => Math.max(a, b), 0);
}

export const floorsIn = (text) => [...text.matchAll(/Node (\d+) or newer/g)].map((m) => Number(m[1]));

export const pinsIn = (manifest) => [...new Map(manifest.tools.filter((t) => t.repo && t.pin).map((t) => [`${t.repo}@${t.pin}`, { repo: t.repo, pinned: t.pin }])).values()];

async function github(path) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'factory-freshness' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/${path}`, { headers });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

export async function stale(today = new Date().toISOString().slice(0, 10)) {
  const out = [];
  const res = await fetch('https://raw.githubusercontent.com/nodejs/Release/main/schedule.json');
  if (!res.ok) throw new Error(`Node schedule: HTTP ${res.status}`);
  const schedule = await res.json();
  const lts = latestLts(schedule, today);
  for (const file of FLOOR_FILES) {
    const floors = floorsIn(readFileSync(join(REPO, file), 'utf8'));
    if (!floors.length) out.push(`${file}: no "Node N or newer" line found`);
    for (const n of floors.filter((n) => n !== lts)) out.push(`${file}: says Node ${n} or newer; the latest LTS is Node ${lts}. Update it, then CI.`);
  }
  const manifest = JSON.parse(readFileSync(join(REPO, MANIFEST), 'utf8'));
  if (manifest.node.floor !== lts) out.push(`${MANIFEST}: node.floor is ${manifest.node.floor}; the latest LTS is Node ${lts}.`);
  for (const { repo, pinned } of pinsIn(manifest)) {
    const commit = /^[0-9a-f]{7,40}$/.test(pinned);
    const latest = commit ? (await github(`repos/${repo}/commits/HEAD`)).sha : (await github(`repos/${repo}/releases/latest`)).tag_name;
    if (commit ? !latest.startsWith(pinned) : latest !== pinned) out.push(`${repo}: pinned ${pinned}, latest ${latest.slice(0, commit ? 7 : undefined)}. Update the pin in ${MANIFEST}, then /factory:init scans it before anyone installs it.`);
  }
  return out;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const found = await stale();
    console.log(found.length ? found.map((s) => `- ${s}`).join('\n') : 'freshness: everything is current');
    process.exitCode = found.length ? 1 : 0;
  } catch (error) {
    console.error(`freshness: could not check: ${error.message}`);
    process.exitCode = 2;
  }
}
