# Testing
Status: approved by DuseTrive on 2026-12-19 (blanket approval of stage 2, given before reading; review at the lock)

Shape: a dependency-free CLI and hook set with no UI and no network service. That decides which kinds apply.

| Kind | Used | Tool | Why |
| --- | --- | --- | --- |
| Unit and table-driven | yes | `node:test` | Glob matching, scrubber patterns, schedule parsing |
| Flow (locked) | yes | `node:test` in `test/flows/` | One per flow in `03-flows.md`, run on throwaway git repos |
| End-to-end | yes | the flow tests | They run the real scripts as programs, not imported functions |
| Contract | partly | `test/freshness.test.mjs` | The only outside data is Node's schedule and GitHub's API shape |
| Property | later | none without a dependency | Candidate: seeded random commands against `guard-bash`. Until then, table tests carry it |
| Mutation | no | would need Stryker (npm) | Breaks the zero-dependency promise. Review of every guard change carries the weight |
| Fuzz, monkey, dynamic scan, pentest, performance, accessibility | no | | No untrusted parser beyond the scrubber, no UI, no service |

## Gates
| Gate | Steps | Budget |
| --- | --- | --- |
| Task | guard plus `node --test "test/*.test.mjs"` | about 75 seconds |
| PR | task, plus secret scan (`gitleaks`) | 2 minutes |
| Merge | PR, plus the guard self-test in a fresh project | 5 minutes |
| Release | merge, plus CI green on Windows and Ubuntu for `lts/*` and `current` | CI time |

The task gate is just over the one-minute target because every test builds real git repositories. If it grows past two minutes, split `verifyFast` to the flow tests only.

## Severity
- Critical: an agent can change a locked file, relock or merge without being blocked or detected. Example: a path spelling that `guard-files` misses and `verify` also misses.
- High: a block or detection works on one OS only, or a lesson can leak a private term. Example: a hook that fails open on paths with spaces.
- Medium: a check reports wrongly or unclearly but blocks nothing it should allow. Example: the map pairs a flow with the wrong test.
- Low: wording, docs, a slow check.
Merge and release need no open Critical, High or Medium.

## Local instance
None: `commands.serve` stays null. Test accounts: none.
