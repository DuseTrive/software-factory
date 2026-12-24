# Plan and progress

The percent is computed from the items below. Each `##` heading is one part of the work, with its own percent. Add items when scope grows; mark an item dropped, not deleted, when scope shrinks.

## Summary

<!-- summary:start -->
Progress  ██████████░░░░░░░░░░   52%  56 of 107 pts
  Stages and gates       ███░░░░░░░   31%
  Flows                  ███████░░░   70%
  Guard and merge        ████░░░░░░   39%
  Skills                 ██████░░░░   60%
  Agents                 ██████████  100%
  Ideas from ECC review  ████░░░░░░   36%
  next: Guard refusal lists every locked path and what is allowed (SlowScope 3)
<!-- summary:end -->

## Stages and gates

- [x] (1) Brief approved
- [x] (2) Stack, flows and security approved
- [x] (1) Locked and guard installed
- [ ] (2) Merge gate passed
- [ ] (2) Release gate passed
- [ ] (5) First real project taken through every stage

## Flows

- [x] (3) Build flow: Install the factory into a project
- [ ] (1) Flow test: Install the factory into a project
- [x] (3) Build flow: Block an agent's file edit
- [ ] (1) Flow test: Block an agent's file edit
- [x] (3) Build flow: Block an agent's shell command
- [ ] (1) Flow test: Block an agent's shell command
- [x] (3) Build flow: Verify the lock
- [ ] (1) Flow test: Verify the lock
- [x] (3) Build flow: Run a gate
- [ ] (1) Flow test: Run a gate
- [x] (3) Build flow: Send a lesson back
- [ ] (1) Flow test: Send a lesson back
- [x] (3) Build flow: Check freshness
- [ ] (1) Flow test: Check freshness
- [ ] (2) Move flow tests into test/flows via a change request

## Guard and merge

- [x] (4) Owner merge and ship tools (PR 7)
- [x] (2) Mandatory splitting and CI label fix (PR 6)
- [ ] (2) Daily code-review bot (which one?)
- [x] (1) Protect main: require a pull request and the guard check
- [ ] (5) Setup window: protected writes allowed on setup/factory until relock (SlowScope 1)
- [ ] (5) Propose and apply: agents write .factory/proposed, owner apply.mjs shows diff, copies, relocks (SlowScope 2)
- [~] (2) Guard refusal lists every locked path and what is allowed (SlowScope 3)
- [~] (2) Stop check reports owner-only missing items once, then allows stop (SlowScope 4)
- [ ] (3) integrationBranches p*: base derived from the branch, no change request per phase (SlowScope 6)
- [~] (2) fileCheck placeholders for Rust: dir and crate, best-effort edit check (SlowScope 7)
- [x] (2) tools.json scanPaths: scan only what the install copies (SlowScope 9)
- [ ] (1) Vendored skills under .claude/skills treated as third-party by review hook (SlowScope 10)
- [ ] (1) Formatter step in apply for generated locked files (SlowScope 11)
- [x] (1) Line endings: .gitattributes eol=lf from install, edit by parsing (SlowScope 12)

## Skills

- [x] (3) Progress tracker
- [x] (2) A flow is a ## section with a Trigger line, in map, progress seed and decide skill (SlowScope 5)
- [x] (3) Stack prerequisites list per chosen stack, checked by init and lock (SlowScope 8)
- [ ] (5) Update a project already set up by the factory: /factory:update shows a diff, applies, relocks in one terminal
- [~] (2) Work while the owner is away: /factory:overnight

## Agents

- [x] (5) Agent watchdog: stop stuck or finished agents, restart tasks

## Ideas from ECC review

- [ ] (3) Instincts: per-project learned habits with confidence, promoted when seen in 2+ projects
- [~] (5) GateGuard-style reviewer check: prove what an edit touches was searched first
- [~] (1) Self-rating (5 axes, with evidence) line in every task report
- [~] (2) Domain glossary CONTEXT.md template, kept apart from decisions and status

## History

- 2026-12-19 0%: plan seeded
- 2026-12-19 3%
- 2026-12-19 8%
- 2026-12-19 11%
- 2026-12-19 19%
- 2026-12-19 28%
- 2026-12-19 36%
- 2026-12-19 44%
- 2026-12-19 53%
- 2026-12-19 61%
- 2026-12-19 69%
- 2026-12-19 63%: scope: added "Owner merge and ship tools (PR 7)"
- 2026-12-19 68%
- 2026-12-19 64%: scope: added "Mandatory splitting and CI label fix (PR 6)"
- 2026-12-19 67%
- 2026-12-19 62%: scope: added "Progress tracker"
- 2026-12-19 66%
- 2026-12-19 59%: scope: added "Agent watchdog: stop stuck or finished agents, restart tasks"
- 2026-12-19 57%: scope: added "Daily code-review bot (which one?)"
- 2026-12-19 56%: scope: added "Protect main: require a pull request and the guard check"
- 2026-12-19 54%: scope: added "Move flow tests into test/flows via a change request"
- 2026-12-19 49%: scope: added "First real project taken through every stage"
- 2026-12-19 53%
- 2026-12-19 54%
- 2026-12-19 57%
- 2026-12-19 65%
- 2026-12-20 67%
- 2026-12-20 62%: scope: added "Setup window: protected writes allowed on setup/factory until relock (SlowScope 1)"
- 2026-12-20 57%: scope: added "Propose and apply: agents write .factory/proposed, owner apply.mjs shows diff, copies, relocks (SlowScope 2)"
- 2026-12-20 56%: scope: added "Guard refusal lists every locked path and what is allowed (SlowScope 3)"
- 2026-12-20 54%: scope: added "Stop check reports owner-only missing items once, then allows stop (SlowScope 4)"
- 2026-12-20 53%: scope: added "A flow is a ## section with a Trigger line, in map, progress seed and decide skill (SlowScope 5)"
- 2026-12-20 51%: scope: added "integrationBranches p*: base derived from the branch, no change request per phase (SlowScope 6)"
- 2026-12-20 49%: scope: added "fileCheck placeholders for Rust: dir and crate, best-effort edit check (SlowScope 7)"
- 2026-12-20 48%: scope: added "Stack prerequisites list per chosen stack, checked by init and lock (SlowScope 8)"
- 2026-12-20 47%: scope: added "tools.json scanPaths: scan only what the install copies (SlowScope 9)"
- 2026-12-20 46%: scope: added "Vendored skills under .claude/skills treated as third-party by review hook (SlowScope 10)"
- 2026-12-20 45%: scope: added "Formatter step in apply for generated locked files (SlowScope 11)"
- 2026-12-20 45%: scope: added "Line endings: .gitattributes eol=lf from install, edit by parsing (SlowScope 12)"
- 2026-12-20 43%: scope: added "Update a project already set up by the factory: /factory:update shows a diff, applies, relocks in one terminal"
- 2026-12-20 41%: scope: added "Instincts: per-project learned habits with confidence, promoted when seen in 2+ projects"
- 2026-12-20 39%: scope: added "GateGuard-style reviewer check: prove what an edit touches was searched first"
- 2026-12-20 39%: scope: added "Self-rating (5 axes, with evidence) line in every task report"
- 2026-12-20 38%: scope: added "Domain glossary CONTEXT.md template, kept apart from decisions and status"
- 2026-12-24 40%
- 2026-12-24 43%
- 2026-12-24 45%
- 2026-12-24 46%
- 2026-12-24 47%
- 2026-12-24 50%
- 2026-12-24 51%
- 2026-12-24 52%
- 2026-12-24 51%: scope: added "Work while the owner is away: /factory:overnight"
- 2026-12-24 52%
