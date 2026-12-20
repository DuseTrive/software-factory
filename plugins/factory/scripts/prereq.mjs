import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function prerequisites(project) {
  const file = join(project, '.factory', 'config.json');
  if (!existsSync(file)) return [];
  const list = JSON.parse(readFileSync(file, 'utf8')).prerequisites;
  return Array.isArray(list) ? list : [];
}

const text = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').slice(0, 200) : '');

export function runPrereqs(project, sh, { run = false } = {}) {
  return prerequisites(project).map((p) => {
    const name = text(p?.name) || '(unnamed)';
    const install = `install (from project config, untrusted): ${text(p?.install)}`;
    const argv = p?.check;
    if (!Array.isArray(argv) || !argv.length || !argv.every((a) => typeof a === 'string' && a)) return { name, ok: false, line: `NEEDED ${name}: check must be an argument list like ["cmd","arg"]; ${install}` };
    if (/[\\/]|\.\./.test(argv[0])) return { name, ok: false, line: `NEEDED ${name}: check rejected (program must be a bare name)` };
    const shown = JSON.stringify(argv.map(text));
    if (!run) return { name, ok: true, line: `${name}: would run ${shown}; ${install}` };
    const ok = sh(argv[0], argv.slice(1), { cwd: project }).ok;
    return { name, ok, line: ok ? `OK ${name}` : `NEEDED ${name}: ${install}` };
  });
}
