# Guardrails
Status: approved by DuseTrive on 2026-12-19 (blanket approval of stage 2, given before reading; review at the lock)

Limits: the defaults (file 250 lines, aim 200; function 50; a change at most 400 lines; checkpoint every 100 tool calls; 4 parallel agents; comments `WHY:` only).

| Rule | Why | Enforced by | Proven in SELFTEST |
| --- | --- | --- | --- |
| File at most 250 lines | Review agents stay accurate | guard `size/file` | yes |
| Function at most 50 lines | Same | review (no linter without a dependency) | |
| No comments except WHY: | Fewer tokens | guard `comments/plain` | yes |
| Locked paths unchanged without the owner | Flows and guard are the contract | hook `guard-files`, hook `guard-bash`, guard `protected/lock`, ci `guard` | yes |
| No work on main, no force push, no hook bypass, no merge, no relock | Only the owner approves | hook `guard-bash`, settings deny | yes |
| No focused tests; skipped tests only go down | Tests cannot be faked away | guard `tests/focused`, `tests/skipped` | yes |
| Attack tools only in scope | No harm outside | hook `guard-bash` scope check | yes |
| Programs spawned without a shell | Paths with spaces on Windows | review; lesson `spawn-without-shell` | |
| Zero runtime dependencies | Promise to every locked project | review; adding one is a change request | |
| Lessons carry nothing from a project | Public repo | test: lessons scrubber cases | |
| Flow tests exist and pass | Flows are the contract | test `test/flows/` | |
| Node floor is the latest LTS | Owner's decision | ci `freshness` (weekly issue) | |
| Pinned outside skills are current and scanned | Supply chain | ci `freshness`; review of each pin change | |
| No secrets committed | | gate `secret scan` (gitleaks) | |
| Tests pass on Windows and Ubuntu, `lts/*` and `current` | Runs wherever Claude Code runs | ci `test` matrix | |

## Rules already set
| # | Existing rule | Source | Becomes | Rule id |
| --- | --- | --- | --- | --- |
| 1 | Install outside skills only from a tagged release or pinned commit, scanned first | owner's global instructions | review + ci `freshness` | — |
| 2 | Never merge, no `--force`, no `rm -rf`, ask before outside actions | owner's global instructions | hook `guard-bash` (merge, force); review (rest) | force-push, pr-merge |
| 3 | Notes in `.wrapup/` | owner's global instructions, README | stays in CLAUDE.md | — |

## Supply chain
| Tool | Source | Version | Scan date | Mode | Result |
| --- | --- | --- | --- | --- | --- |
| None required | | | | | This repo runs with Node and git only. Outside skills are optional and scanned by whoever installs them (routing page). |
