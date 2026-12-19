# Stack
Status: draft
Facts checked: 2026-12-19 (Node schedule from `nodejs/Release` `schedule.json`).

## Needs (from the brief)
| Need | Hard or soft |
| --- | --- |
| Shape: a Claude Code plugin (prose skills) plus small scripts copied into other projects | hard |
| Runs wherever Claude Code runs: Windows, macOS, Linux, paths with spaces | hard |
| Nothing to install beyond the runtime and git, in this repo and in every project it locks | hard (fixed by owner) |
| Talks to: git (local CLI), GitHub (only through CI environment variables) | hard |
| Maintainer reads JavaScript and PowerShell | soft |
| Lifetime: years; the guard is copied into projects and must keep working there | hard |

## Candidates
| Criterion (0 to 3) | A. Keep: Node ES modules, plain JavaScript, no dependencies | B. TypeScript run by Node's built-in type stripping, `tsc` as a dev-only check | C. PowerShell 7 scripts |
| --- | --- | --- | --- |
| Meets every hard need | 3: it does today | 2: projects need Node 22.18 or newer for type stripping; `tsc` is a dependency in this repo | 0: needs `pwsh` on macOS and Linux, which breaks "Node and git only" |
| Fit with outside systems | 3: `child_process` with argument lists | 3: same | 2: git fine; quoting rules differ per OS |
| Maintainers can own it | 3 | 2 | 3 |
| Safety by default | 2: no shell, argument lists; no static types | 3: typed boundaries | 2 |
| Works well with agents | 2: `node --check` per file and `node --test`; no type check, no linter without a dependency | 3: type check catches mistakes without running | 1: weak test tooling |
| Tooling maturity | 2: built-in test runner; no built-in linter | 3 | 2 |
| Supply chain | 3: zero dependencies | 2: one dev dependency | 3 |
| Hosting and cost | 3 | 3 | 3 |
| Lifetime | 3 | 3 | 2 |
| **Total** | **24** | **24** (fails no hard need, but costs one) | out (fails a hard need) |

## Choice
A: keep plain JavaScript ES modules on Node, with no dependencies.
- It already meets every hard need, and switching needs evidence the current stack cannot; there is none.
- Zero dependencies is a promise to every locked project, not only to this repo.
- B ties on score but adds a dependency and a newer Node floor for no failure we have today.
- Against A: no type check. A wrong property name is caught only by a test. The 19-case suite runs every script end to end, which is what carries that weight.
- What would make A wrong: the guard growing past about 2,000 lines, or a bug a type check would have caught reaching a project. Then move to B.

## Decision for the owner: the Node floor
Node 20 reached end of life on 2026-04-30. The README and the lock skill still say "Node 20 or newer".
| Line | Status today | End of life |
| --- | --- | --- |
| 22 | maintenance | 2027-04-30 |
| 24 | maintenance | 2028-04-30 |
| 26 | active LTS | 2029-04-30 |
Recommendation: require Node 22 or newer, and test on 22 and 24 in CI. Raise the floor to 24 before 2027-04-30.

## Versions
- Runtime: Node 22 or newer (tested on 22 and 24; developed on 24.19.0).
- git: any version with `worktree` (2.5 or newer).
- No packages.

## Commands
| Job | Command |
| --- | --- |
| Install | none |
| Check one file | `node --check <file>` (`.mjs` only) |
| Test (all, about a minute) | `node --test test/factory.test.mjs` |
| Flow tests | the same suite: each outcome in the brief has its tests there |
| Format, lint | none built in; style is held by review and the guard's size and comment checks |
| Dependency audit | none needed: no dependencies (adding one is a change request after the lock) |
| Secret scan | `gitleaks dir . --redact --no-banner` |

## Layers
| Layer | Folder | May use |
| --- | --- | --- |
| Skills (prose) | `plugins/factory/skills/`, `references/` | scripts, by command line only |
| Scripts | `plugins/factory/scripts/` | templates (copies them), Node built-ins |
| Guard | `plugins/factory/templates/guard/` | its own `config.mjs`, Node built-ins, git |
| Hooks | `plugins/factory/templates/hooks/` | the guard (at its installed path), `lib.mjs` |
| Tests | `test/` | everything |

## Fakes
git is real, in throwaway repositories under the temp folder. GitHub is faked by setting `PR_LABELS` and a local base branch. Nothing in the tests touches the network.
