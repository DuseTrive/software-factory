---
name: test
description: Run a test gate in a locked factory project - task, pr, merge or release - including fuzz, mutation, monkey, QA walk, security review and pentest, and repeat until no Critical, High or Medium finding is open. Use before asking the owner to merge or release, or when the user asks to test, fuzz, monkey test or pentest.
argument-hint: "[task|pr|merge|release] [--only step]"
model: sonnet
---

# Test gate

Needs `.factory/protected.lock` and `docs/factory/06-testing.md`. The reasons behind every step are in `${CLAUDE_PLUGIN_ROOT}/references/testing-strategy.md`; read its "Gates" table before the first run in a project.

Default gate: `pr` on an agent or feature branch, `merge` when the user mentions merging, `release` only when the user asks for it by name.

## 1. Run the command steps

    node .factory/guard/gate.mjs <gate>

It runs the guard and every command step of this gate and the gates before it, passes a seed to each in `FACTORY_SEED`, and writes `docs/reports/gates/<date>-<gate>-<branch>.md`. A step with no command set is a FAIL: tell the owner which step and that the command is set through a change request. Never edit the config to remove a step.

To replay a random failure: `node .factory/guard/gate.mjs <gate> --only "<step>" --seed <seed from the report>`. A seed that fails becomes a regression test before the fix (test-writer, then implementer).

## 2. Run the agent steps for this gate

Append each result under "Agent-run checks" in the report, with what was run and the outcome.

**pr and above**
- Code review: `/factory:review` on the branch.
- Security review of the branch, if the diff touches access, secrets, input handling, destructive actions or personal data (routing page, "Security review of a change"). Findings go through `refuter`.

**merge and above**
- Start the local instance with `commands.serve` from `.factory/config.json`, on fakes. If it is not set and the project has a network entry point, that is a FAIL.
- QA walk: report only, before the audits. Walk once as each role the project has (for example a user and an admin), and for a UI at a desktop and a 390px phone width. Walk each flow in `03-flows.md` end to end as a user would, including each branch and failure, and the empty, error and loading states. Save a screenshot or output per step under `evidence/<branch>/` (not committed). Use gstack `qa-only` when installed.
- Monkey session, if there is a UI: use the monkey step's report if it ran; otherwise run a seeded monkey for at least 10 minutes with network faults on. Every console error, unhandled rejection, server error or broken invariant is a finding with its seed.
- Pentest: spawn `pentester` against the local instance with the test accounts and the threat model's focus areas. Its findings go through `refuter`. Only CONFIRMED and DOWNGRADED findings are reported.
- Mutation results: list surviving mutants in changed files. Each is a missing test or dead code; send them to test-writer.

**release**
- Full security audit (Cloudflare `security-audit`, six-phase, in a sandbox; routing page). If it is not installed, say so; the release gate cannot pass without an equivalent audit.
- Pentest of the named test instance, only with the owner's written yes for this run naming the target and the time window (rules in `04-security.md`).
- Owner-run steps the factory cannot do alone (restore from backup, rollback rehearsal) are listed for the owner with exact steps.

## 3. Fix and repeat

1. List every finding with a severity: Critical, High, Medium or Low (rules in `06-testing.md`).
2. Critical, High and Medium go back through the build loop: test-writer writes the failing test, implementer fixes, reviewer checks. Never fix a finding by weakening, skipping or deleting a test.
3. Rerun the failed steps, then the whole gate once more at the end, because fixes break other things.
4. Stop when no Critical, High or Medium is open. Each remaining Low is an issue in `.wrapup/ISSUES.md`.
5. A gate that is still failing after three rounds: stop, report what is failing and what was tried, and ask the owner.

## 4. Report

At most 20 lines to the owner: gate, result, seed, the report path, findings fixed, findings open with severity, steps that could not run and why, and what only the owner can do next. Never call a gate passed when a step was skipped. Add a line to `.wrapup/LOG.md`.
