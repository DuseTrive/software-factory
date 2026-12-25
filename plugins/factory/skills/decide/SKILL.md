---
name: decide
description: Stage 2 of the software factory. From the approved brief, chooses the language and technologies, writes the flows and the security rules, and maps every rule to what will enforce it. Use after docs/factory/01-brief.md is approved and before /factory:lock.
model: fable
---

# Stage 2: decide

Needs `docs/factory/01-brief.md` with `Status: approved`. If it is missing or still a draft, go back to `/factory:discover`.

Five documents come out of this stage, in this order. Each starts with `Status: draft` and is approved by the owner on its own before the next begins. Outside skills for each job are in `${CLAUDE_PLUGIN_ROOT}/references/skill-routing.md`, section "Decide".

Before starting, pull matching lessons: `node "${CLAUDE_PLUGIN_ROOT}/scripts/learnings.mjs" find --any --tags phase:decide,<setup and os tags that fit the brief>`. After the stack is chosen, pull again with `stack:<name>`.

## A. Stack → `docs/factory/02-stack.md`

Follow `${CLAUDE_PLUGIN_ROOT}/references/decision-criteria.md` step by step. The points people skip:
- At least three candidates that differ in kind. "No code" and "keep what is there" are candidates.
- Look up versions, support dates, licences and known vulnerabilities today (hand each lookup to the `scout` agent, in parallel). Write the date. Never from memory.
- Argue against your own recommendation before showing it.
- Present to the owner as: the recommendation and why in five lines, the runner-up and what it does better, what would make the recommendation wrong. The owner picks.

The document also fixes: exact versions, the commands (install, build, format, lint, check one file, test, flow tests, audit), the layers and which may call which, and how each outside system is faked in tests.

## B. Flows → `docs/factory/03-flows.md`

One section per flow in the brief's outcomes. For each:

    ## <flow name>
    Trigger:            who or what starts it
    Steps:              numbered; one actor and one action per step
    Branches:           the condition, and where each side goes
    Writes:             per step, what is written to which outside system or store
    Failures:           per outside call: timeout, auth failure, not found, server error → what the flow does
    Never:              what this flow must never do
    Done when:          the observable result

- A `##` heading is a flow only if its section has a `Trigger:` line; the map and the plan ignore every other `##` section. Put notes that are not flows (shared steps, flow tests) under `###` inside a flow, or under a different top heading.
- Steps are the contract. An agent may not reorder, add, drop or skip one after the lock.
- If two flows share steps, say so by name; do not let them drift apart.
- Use the state-machine skill for any flow with more than one branch or any retry.
- List the flow tests that will exist: one per flow for the happy path, one per branch, one per failure. They run on fakes only.

## C. Security → `docs/factory/04-security.md`

Start with the threat model (Cloudflare `security-audit`: "write a threat model file for this repository"; fallback in the routing page). Then write:

- Assets: what an attacker would want.
- Trust boundaries: each place data or control crosses from lower trust to higher.
- Threats: per boundary, the lower-trust actor, what they could do, the result. A missing best practice with no such path is a hardening note, not a threat.
- Rules: numbered, testable. Cover at least: who may do what (authorisation on every entry point), secrets (where they live, who reads them, never in code or logs), input (validation at the boundary, no query or command built by joining strings), destructive actions (the one guarded path, the confirmation, fakes only from an agent session), personal data (what is logged, retention), dependencies (lock file, audit, scan before install).
- Agent rules: what an AI agent working in this repo must never read, run or touch.
- Rules of engagement for pentesting: the hosts that may be attacked (local instances and named test hosts only), test accounts, what is never touched (production, every outside system), no denial of service, stop conditions. These hosts go into `pentest.scopeHosts` in section D.
- Release gate: which security checks must pass before a release (full audit, pentest, dependency audit, secret scan).

## D. Testing → `docs/factory/06-testing.md`

Follow `${CLAUDE_PLUGIN_ROOT}/references/testing-strategy.md`. Read its principles first; they are the reasons, and the owner may drop a rule only by arguing against its reason.
- Which kinds of test this project needs, from its shape: every project gets unit, table-driven, flow and contract tests; property tests for every invariant in the flows and data; coverage-guided fuzzing for code that parses untrusted input; end-to-end, monkey and accessibility only with a UI; performance only when the brief names a speed or load quality.
- The tool for each kind in the chosen stack, looked up today.
- For each gate (task, pr, merge, release): the steps, their command, a time budget, and which are optional. The task gate must stay near a minute.
- Thresholds: mutation score for changed code at merge and for the whole codebase at release (start near 70 percent for existing code and raise it; 80 percent or more for new code is a common target), long-run property and fuzz iterations, monkey duration.
- Severity definitions for Critical, High, Medium and Low in this project, with one example each. Merge and release exit when no Critical, High or Medium is open.
- How the local instance starts on fakes for QA, monkey and pentest (`commands.serve`), and the test accounts.
- Where the stack is weak on tooling, say what carries the weight instead.

## E. Guardrails → `docs/factory/05-guardrails.md` and `.factory/config.json`

Follow `${CLAUDE_PLUGIN_ROOT}/references/stack-rules.md`.
- Fill the rule table: every rule from the flows, the security rules and the code-shape limits gets an "Enforced by". Confirm each lint rule id in the tool's current documentation.
- Brownfield: add a "Rules already set" table for the rules quoted in stage 1: `| # | existing rule | source | becomes | rule id |`, where "becomes" is a lint rule, a dependency rule, a type setting, a test, a hook, or stays in CLAUDE.md. Turn everything that can be checked by a tool into a check; only judgment calls stay as prose. Where code and a written flow disagree, list the mismatch and fix neither side here.
- Ask the owner for the limits or accept the defaults: file 250 lines (aim 200), function 50, a change at most 400 lines for review, checkpoint every 100 tool calls, 4 parallel agents, comments `WHY:` only.
- `tests`: globs for the project's test files, so the guard can refuse focused tests and new skipped tests.
- `gates`: the command steps from `06-testing.md`, as argument arrays. `pentest.scopeHosts` from the rules of engagement.
- Write `.factory/config.json`. Start from `${CLAUDE_PLUGIN_ROOT}/templates/config.example.json`. Fill `owner`, `baseBranch`, `source`, `exclude`, `protected`, `commands`, `comments.allow` and `privateTerms`. Work that goes through phase branches: list their exact names in `integrationBranches` (`p0`, `p1`, ...; a glob such as `p*` also matches `perf-cache` or `patch-1`) so local size checks measure a task branch against its phase branch.
- "Supply chain" section: every outside skill, plugin and MCP server this project will use, each scanned first (routing page, "Supply chain"), with source, version, scan date, scan mode and result.

## Approval

Each document: show it, get corrections, then set `Status: approved by <owner> on <YYYY-MM-DD>` and add a line to `.wrapup/DECISIONS.md`. When all five are approved, say the next step is for the owner to type `/factory:lock`, and that after the lock these documents change only through `/factory:change`.

When the flows are approved, run `/factory:progress` to seed the plan (`docs/progress/PLAN.md`): it gives the owner a percent for the whole job from then on. Ask the owner to name the main parts of the project (for example UI, API, database, device), add each with `--section`, and move the flow items into the part they belong to. Anything the owner adds later goes into the plan first.
