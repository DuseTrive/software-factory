# Security
Status: approved by DuseTrive on 2026-12-19 (blanket approval of stage 2, given before reading; review at the lock)

Threat model written by the fallback in the routing page (STRIDE per trust boundary); Cloudflare `security-audit` can redo it when run.

## Assets
- The integrity of the guard in every locked project: if it can be bypassed, agents drift silently.
- The privacy of those projects: nothing from them may reach this public repository.
- This repository's main branch and its pinned outside-skill versions, which every user installs.

## Trust boundaries
1. Agent → the project's files and shell (lower trust: the agent).
2. Project → this repository, through `/factory:learn` (lower trust: project content).
3. Outside skills and their updates → a user's machine (lower trust: third-party code).
4. Pull requests → this repository's main branch (lower trust: any contributor).
5. GitHub API and Node release data → the freshness job (lower trust: network data).

## Threats
| # | Boundary | Actor | What they could do | Result |
| --- | --- | --- | --- | --- |
| T1 | 1 | Agent | Write a locked file by another spelling (link, `..`, case, a script) | Rules weakened unseen |
| T2 | 1 | Agent | Relock, merge, force push, bypass hooks | Its own change approved by itself |
| T3 | 1 | Agent | Weaken or skip a test to pass | Broken code looks done |
| T4 | 1 | Agent | Run attack tools against a real host | Harm to systems outside the project |
| T5 | 2 | Project text | A lesson that carries names, paths, code or secrets | A private project leaks publicly |
| T6 | 3 | Outside skill | Malicious instructions or scripts | Credentials read or data sent out |
| T7 | 4 | Contributor | A change to the guard that opens a hole | Every future lock is weaker |
| T8 | 5 | Network | A false "newer version" | Owner nudged to install something bad |

## Rules
1. Every locked path is denied to Edit and Write in settings and blocked by `guard-files` after resolving the real path (T1).
2. Shell commands that may write a locked path are blocked (T1). A changed locked file always fails `verify` and CI, whatever made the change (T1 backstop).
3. Relock, baseline, merge, force push, `--no-verify` and hook bypass are blocked for agents; only the owner runs them in their own terminal (T2).
4. New focused or skipped tests fail the guard; locked flow tests cannot be edited by agents (T3).
5. Attack tools run only against `pentest.scopeHosts` (T4).
6. Lessons pass the scrubber and the owner's approval before they leave a project (T5).
7. Every outside skill and every update of one is scanned with SkillSpector and read by the owner before install; the factory never installs one itself (T6, T8).
8. The freshness job only opens an issue; it never changes a pin or installs anything (T8).
9. Main is protected: pull request and the owner's approval required; the owner merges (T7).
10. Programs are spawned with argument lists, never through a shell built from strings.
11. Secrets: none are needed. `.env*`, keys and certificates are denied to Read. CI uses only the built-in `github.token`, with `contents: read` and, for the freshness job, `issues: write`.

## Agent rules
Never read secret files, run attack tools outside scope, install a skill, push to main, merge, relock, or put anything from another project into this repository (including `SETUP_PROMPT.md` and the kit zip kept beside it).

## Rules of engagement
There is no service to attack. `pentest.scopeHosts` keeps the defaults (localhost, `*.localhost`, `*.test`). No denial of service; nothing outside this machine.

## Release gate
All tests on Windows and Ubuntu, secret scan clean, guard self-test passing, and the owner's read of every change to `templates/guard/` and `templates/hooks/`.
