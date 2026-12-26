import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const TIMEOUT_MS = 15000;

export function prerequisites(project) {
  const file = join(project, '.factory', 'config.json');
  if (!existsSync(file)) return [];
  const list = JSON.parse(readFileSync(file, 'utf8')).prerequisites;
  return Array.isArray(list) ? list : [];
}

const text = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').slice(0, 200) : '');

const BAD = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
export const prereqHash = (list) => createHash('sha256').update(JSON.stringify(list.map((p) => p?.check))).digest('hex').slice(0, 8);

export function runPrereqs(project, sh, { run, timeout = Number(process.env.FACTORY_PREREQ_TIMEOUT_MS) || TIMEOUT_MS } = {}) {
  const list = prerequisites(project);
  const hash = prereqHash(list);
  const approved = run !== undefined && run === hash;
  const rows = list.map((p) => {
    const name = text(p?.name) || '(unnamed)';
    const install = `install (from project config, untrusted): ${text(p?.install)}`;
    const argv = p?.check;
    if (!Array.isArray(argv) || !argv.length || !argv.every((a) => typeof a === 'string' && a)) return { name, ok: false, line: `NEEDED ${name}: check must be an argument list like ["cmd","arg"]; ${install}` };
    if (argv.some((a) => BAD.test(a) || a.length > 200)) return { name, ok: false, line: `NEEDED ${name}: check rejected (argument not displayable in full)` };
    if (/[\\/]|\.\./.test(argv[0])) return { name, ok: false, line: `NEEDED ${name}: check rejected (program must be a bare name)` };
    if (run === undefined) return { name, ok: true, line: `${name}: would run ${JSON.stringify(argv)}; ${install}` };
    if (!approved) return { name, ok: false, line: `${name}: not run (the hash given is not the hash of this list)` };
    const r = sh(argv[0], argv.slice(1), { cwd: project, timeout, killSignal: 'SIGKILL' });
    if (r.timedOut) return { name, ok: false, line: `TIMED OUT ${name}: no answer in ${timeout} ms (the program may be installed but hung); ${install}` };
    return { name, ok: r.ok, line: r.ok ? `OK ${name}` : `NEEDED ${name}: ${install}` };
  });
  return { rows, hash };
}
