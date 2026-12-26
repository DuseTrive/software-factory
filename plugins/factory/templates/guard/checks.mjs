import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT, isEntry, loadConfig, matcher } from './config.mjs';

export const BASELINE = '.factory/baseline.json';

const config = loadConfig();
const isSource = matcher(config.source);
export const isTest = matcher(config.tests);
const isExcluded = matcher(config.exclude);
const isStyled = matcher(config.designTokens.include);
const COLOUR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;

const MARKERS = [
  ['//', /\.(js|jsx|ts|tsx|mjs|cjs|mts|cts|go|rs|java|kt|kts|cs|c|cc|cpp|h|hpp|swift|php|dart|scala|groovy)$/i],
  ['#', /\.(py|rb|sh|bash|zsh|ps1|psm1|psd1|yml|yaml|toml|tf|r|pl|ex|exs)$/i],
  ['--', /\.(sql|lua|hs|elm)$/i],
];
const DIRECTIVE = /^#!|eslint-|@ts-|ts-(expect-error|ignore)|noqa|type:\s*ignore|nolint|pylint:|pragma|gitleaks:allow|rubocop:|#region|#endregion|#requires|go:(build|generate|embed)|\+build|istanbul|c8 ignore|coverage:|SPDX-|Copyright|<reference|coding[:=]/i;
const allowed = (config.comments.allow ?? []).map((p) => new RegExp(p, 'i'));

const VENDORED = /^\.claude\/skills\/[^/]+\//;
export const isChecked = (rel) => (isSource(rel) || isTest(rel)) && !isExcluded(rel) && !VENDORED.test(rel);

const SKIP = [/\.(skip|todo)\s*\(/, /\b(xit|xdescribe|xtest|xcontext)\s*\(/, /@pytest\.mark\.(skip|skipif|xfail)\b/, /\bpytest\.skip\(/, /@unittest\.skip/, /\bt\.Skip(Now|f)?\(/, /#\[ignore\]/, /\[(Ignore|Fact\(Skip|Theory\(Skip)/, /@(Disabled|Ignore)\b/, /\s-Skip\b/, /\bskip:\s*true\b/];
const FOCUS = [/\.only\s*\(/, /\b(fit|fdescribe|ftest|fcontext)\s*\(/, /@pytest\.mark\.only\b/];

export function countMarkers(rel, text) {
  if (!isTest(rel)) return { skipped: [], focused: [] };
  const skipped = [];
  const focused = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (FOCUS.some((re) => re.test(line))) focused.push(i + 1);
    else if (SKIP.some((re) => re.test(line))) skipped.push(i + 1);
  });
  return { skipped, focused };
}

export function sourceFiles() {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && isChecked(f) && existsSync(`${ROOT}/${f}`));
}

export function countComments(rel, text) {
  const marker = MARKERS.find(([, re]) => re.test(rel))?.[0];
  if (!marker) return { plain: [], why: 0 };
  const plain = [];
  let why = 0;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line.startsWith(marker)) return;
    if (/\bWHY:/.test(line)) why += 1;
    else if (!DIRECTIVE.test(line) && !allowed.some((re) => re.test(line))) plain.push(i + 1);
  });
  return { plain, why };
}

export function checkText(rel, text, baseline = {}) {
  const findings = [];
  const lines = text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0);
  const sizeLimit = Math.max(config.limits.fileLines, baseline.size?.[rel] ?? 0);
  if (lines > sizeLimit) findings.push(`size/file ${rel}: ${lines} lines, limit ${sizeLimit}. Split by responsibility, not by cutting the file in half.`);
  if (config.comments.mode === 'why-only') {
    const { plain, why } = countComments(rel, text);
    const commentLimit = baseline.comments?.[rel] ?? 0;
    if (plain.length > commentLimit) findings.push(`comments/plain ${rel}:${plain.slice(0, 5).join(',')}: ${plain.length} comment line(s), limit ${commentLimit}. Delete them, or keep a WHY: line for what the code cannot say.`);
    if (why > config.comments.maxWhyPerFile) findings.push(`comments/why ${rel}: ${why} WHY: lines, limit ${config.comments.maxWhyPerFile}.`);
  }
  const tokens = config.designTokens.file;
  if (tokens && rel !== tokens && isStyled(rel)) {
    const raw = text.split(/\r?\n/).flatMap((l, i) => (COLOUR.test(l) ? [i + 1] : []));
    if (raw.length) findings.push(`design/colour ${rel}:${raw.slice(0, 5).join(',')}: raw colour value. Use a token from ${tokens}.`);
  }
  const { skipped, focused } = countMarkers(rel, text);
  if (focused.length) findings.push(`tests/focused ${rel}:${focused.join(',')}: a focused test hides every other test. Remove the focus.`);
  const skipLimit = baseline.skips?.[rel] ?? 0;
  if (skipped.length > skipLimit) findings.push(`tests/skipped ${rel}:${skipped.slice(0, 5).join(',')}: ${skipped.length} skipped test(s), limit ${skipLimit}. Fix the cause; never skip a test to make a check pass.`);
  return findings;
}

export const readBaseline = () => (existsSync(`${ROOT}/${BASELINE}`) ? JSON.parse(readFileSync(`${ROOT}/${BASELINE}`, 'utf8')) : {});

export function checkFiles(files) {
  const baseline = readBaseline();
  return files.flatMap((f) => checkText(f, readFileSync(`${ROOT}/${f}`, 'utf8'), baseline));
}

export function makeBaseline() {
  const out = { size: {}, comments: {}, skips: {} };
  for (const f of sourceFiles()) {
    const text = readFileSync(`${ROOT}/${f}`, 'utf8');
    const lines = text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0);
    if (lines > config.limits.fileLines) out.size[f] = lines;
    const { plain } = countComments(f, text);
    if (config.comments.mode === 'why-only' && plain.length) out.comments[f] = plain.length;
    const { skipped } = countMarkers(f, text);
    if (skipped.length) out.skips[f] = skipped.length;
  }
  return out;
}

if (isEntry(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--baseline')) {
    const now = makeBaseline();
    writeFileSync(`${ROOT}/${BASELINE}`, `${JSON.stringify(now, null, 1)}\n`);
    console.log(`checks: baseline written (${Object.keys(now.size).length} oversized, ${Object.keys(now.comments).length} commented, ${Object.keys(now.skips).length} with skipped tests). Counts may only go down.`);
  } else {
    const at = args.indexOf('--files');
    const files = at === -1 ? sourceFiles() : args.slice(at + 1).map((f) => f.replace(/\\/g, '/')).filter((f) => isChecked(f) && existsSync(`${ROOT}/${f}`));
    const findings = checkFiles(files);
    if (findings.length) {
      console.log(findings.slice(0, 55).join('\n'));
      process.exitCode = 1;
    } else console.log(`checks: ok (${files.length} files)`);
  }
}
