# Testing strategy: what runs when, and why

Each rule here has its reason next to it. When a project wants to drop a rule, the reason is what it has to argue against.

## The principles behind it

1. **Deterministic checks first, prose last.** A type checker, a linter, a test and a hook give the same answer every time; an instruction in CLAUDE.md can be reread differently. So every rule that can be a check becomes one, and prose is kept for judgement calls only.
2. **Tests the agent cannot fake.** An agent that writes the code and its example tests can make both agree and both be wrong. Four things break that loop: tests written by a different agent from the acceptance criteria (test-writer before implementer); property tests over generated inputs, which cannot be satisfied by hard-coding answers; mutation testing, which checks that the tests fail when the code is broken; and locked flow tests that no agent may change.
3. **Fast loops for the agent, slow loops for the gate.** Slow or flaky checks teach an agent to retry rather than fix. So the checks an agent waits on after each edit take seconds, the task check about a minute, and anything long runs at a gate.
4. **Random tests must be replayable.** A fuzz or monkey failure that cannot be repeated cannot be fixed or kept fixed. Every random run takes a seed (`FACTORY_SEED`), prints it, and a failing seed becomes a permanent regression test.
5. **Small changes are reviewed better.** Reviewers find more problems per line in small changes, and an oversized change gets skimmed. So the guard measures each change against `limits.diffLines` (400 by default) and CI refuses a larger one unless the owner labels it.
6. **Review the evidence, not only the diff.** As agents write more of the code, the reviewer's best use is checking that the proof is real: the gate report, screenshots, state diagrams, test results the reviewer ran itself.
7. **Every finding must survive an attempt to disprove it.** Reviews and security tools produce false alarms; a list full of them stops being read. So each finding goes to the `refuter` agent before it reaches the owner, and a finding needs a concrete input and wrong result.
8. **A repeated mistake becomes a check.** Corrections go to `CORRECTIONS.md`, then into a lint rule, test or structure change, not another line of prose.

## The gates

| Gate | When | Who waits | Time budget | What runs |
| --- | --- | --- | --- | --- |
| Edit | After every file edit | The agent | Seconds | Size and comment check, test-integrity check, the stack's one-file check |
| Task | Before an agent stops, and on push | The agent | About a minute | Guard, type or compile check, lint, flow tests, unit tests (`verify --fast`) |
| PR | Before the owner is asked to review | The orchestrator | Minutes | Everything in `verify --full`; diff size; dependency audit; secret scan; static security scan; code review then refuter; security review of the branch if it touches security |
| Merge | Before a phase or feature branch merges into the main branch | The orchestrator, then the owner | Up to an hour | End-to-end flows on fakes; property and fuzz tests on a long run; mutation testing of changed code; monkey test if there is a UI; dynamic scan and pentest of a local instance; QA walk |
| Release | Before anything reaches real users | The owner | Hours | Full mutation run; full security audit; pentest of a test instance; performance and load if the brief asks for it; accessibility if there is a UI; restore and rollback |

Each gate includes the ones before it. The command steps live in `.factory/config.json` under `gates`, and `node .factory/guard/gate.mjs <gate>` runs them and writes a report to `docs/reports/gates/`. Agent-run steps (review, QA walk, monkey session, pentest) are run by `/factory:test` and added to the same report.

**Exit rule for merge and release:** repeat fix and rerun until no Critical, High or Medium finding is open. A Low finding may stay open only with an issue in `.wrapup/ISSUES.md`. A gate never passes by skipping a step; a step that cannot run is a FAIL with the reason.

## Kinds of test, and what each is for

| Kind | Catches | Write it when | Notes |
| --- | --- | --- | --- |
| Unit | Wrong logic in one function | Always, for logic with branches | Test through the public entry point; assert outcomes, not calls |
| Table-driven | Boundary cases | Any input with ranges or formats | Empty, one, many, maximum, invalid, duplicate |
| Property-based | Whole classes of wrong answers | Parsers, serialisers, money, dates, sorting, state machines, anything with an invariant | Write the invariant ("encoding then decoding gives the input back", "the total never changes", "no step runs before the one it depends on") and let the tool generate inputs; it shrinks failures to the smallest case. The cheap, high-value test for agent-written code |
| Flow (locked) | A flow's steps changing | One per flow, branch and failure in `03-flows.md` | Fakes only. Written from `03-flows.md`, not from the code. Records the steps and asserts the exact order: no step skipped, none run twice. Each outside failure stops at the right step with no partial writes. If the code fails one, report it and change neither |
| Contract | A fake drifting away from the real system | Each outside system | The fake and the real client must agree on the same recorded requests and responses |
| Coverage-guided fuzz | Crashes and hangs on hostile input | Code that parses untrusted bytes or text | Where the stack has a fuzzer; seed corpus from real-shaped input |
| End-to-end | Pieces not fitting together | Each flow, on a local instance with fakes | Few and stable; they are the ground truth for "the flow works" |
| Mutation | Tests that pass whatever the code does | Changed modules at merge; everything at release | Score threshold in `06-testing.md`; each surviving mutant is a missing test or dead code |
| Monkey | Crashes from sequences nobody scripted | Any UI | Smart monkey: random but valid actions, weighted toward real flows, with network faults injected; fails on any console error, unhandled rejection, server error or broken invariant; seeded and replayable |
| Dynamic scan | Known web and API weakness classes | Any network entry point | Against a local instance only |
| Pentest | Broken access control and business-logic abuse that no signature finds | Merge and release | The `pentester` agent within the rules of engagement |
| Performance and load | Slowness the brief cares about | Only when `01-brief.md` has a speed or load quality | Fixed scenarios and thresholds |
| Accessibility | Screens unusable by keyboard or screen reader | Any UI | Automated checker plus a keyboard-only walk of each flow |
| Restore and rollback | Being unable to undo a bad release | Anything with stored data | Restore a backup to a throwaway instance; roll a release back |

Coverage percentage is reported but is never the target: it is easy to raise with tests that assert nothing. Mutation score is the measure of test strength.

## Flaky tests

A flaky test is a bug in the test or the code, never noise. Do not retry it to green and do not skip it (the guard counts skipped and focused tests and refuses new ones). Find the cause: time, order, shared state, randomness without a seed, or a real race. Until it is fixed it is an open issue, and the gate it belongs to fails.

## Pentest rules of engagement

Written in `04-security.md` and locked, because scope is the line between testing and an attack.
- Targets: local instances and named test hosts only, listed there and in `pentest.scopeHosts`. The shell hook refuses known security tools aimed at any other host, and refuses them when no target is named. Rules that matter are enforced outside the agent.
- Never production, and never an outside system the project calls; those are fakes in the instance under test.
- Test accounts and throwaway data only. A real credential found during testing is reported by location, never used.
- No denial of service, no social engineering. Stop conditions: anything that looks like production or real personal data.
- A pentest against anything beyond a local instance needs the owner's written yes for that run, in the chat, naming the target and time.

## Tools, by stack

Look up the current tool for the chosen stack and record it in `05-guardrails.md`; do not trust this list over today's documentation.
- Property-based testing: Hypothesis (Python), fast-check (JavaScript and TypeScript), jqwik (Java), FsCheck (.NET), proptest (Rust), rapid or the standard library fuzzing (Go). UI property testing is newer; check what exists for the UI framework.
- Mutation testing: Stryker (JavaScript, TypeScript, C#), PIT (Java), mutmut or cosmic-ray (Python), cargo-mutants (Rust). Run it incrementally on changed files.
- Monkey testing: gremlins.js or a seeded Playwright script with weighted random actions for web; the platform's monkey tool for mobile.
- Dynamic scanning: OWASP ZAP baseline or API scan against the local instance.
- Security review and audit: see `skill-routing.md`.
- Stacks with thin tooling (scripts, low-code flows): flow tests with fakes, table-driven tests and a manual QA walk carry the weight; say so in `06-testing.md` rather than pretending.
