---
name: lock
description: Stage 3 of the software factory. Installs the guard, hooks, agents and project rules from the approved decisions, proves each guard blocks what it should, and hands the lock to the owner. Only the owner starts this.
disable-model-invocation: true
model: sonnet
---

# Stage 3: lock

After this stage the flows, the security rules and the guard itself are blocked for agents, except during an owner-approved unlock window (30 minutes by default, at most 120; bound to the branch, never on main). The guard machinery opens only when the window is opened with `--all`; `.factory/config.json`, `.factory/protected.lock` and the window file never open. The wording of `docs/factory/03-flows.md` and `04-security.md` is the owner's to change through /factory:change. Only the owner can start this stage and only the owner finishes it.

## 0. Preconditions (stop if any fails)

- `docs/factory/01-brief.md` to `04-security.md` and `06-testing.md` each have `Status: approved`. `05-guardrails.md` and `.factory/config.json` exist and `owner` is filled in.
- Node 26 or newer and git are on the PATH (the guard needs nothing else).
- The folder is a git repository with at least one commit. If it has none, ask the owner to make the first commit; do not make it yourself on a main branch.
- You are on a branch named `setup/factory`, not a main branch. Create it if needed.
- Pull lessons: `node "${CLAUDE_PLUGIN_ROOT}/scripts/learnings.mjs" find --any --tags phase:lock,area:hooks,stack:<chosen>,os:<owner's OS>`.

## 1. Install the factory files

    node "${CLAUDE_PLUGIN_ROOT}/scripts/install.mjs" --project .

It writes `.factory/guard/`, `.claude/hooks/`, `.claude/agents/`, `.githooks/`, merges `.claude/settings.json`, and adds the factory section to `CLAUDE.md` between its markers. It creates the CI workflow, `CORRECTIONS.md`, `docs/map/purposes.json` and the `.wrapup/` notes only if they are missing. It is safe to run again.

The lock covers only the core: `.claude/settings.json`, `.claude/hooks/`, `.claude/agents/`, `.factory/`, `03-flows.md`, `04-security.md`, `05-guardrails.md`, `SELFTEST.md`, `.githooks/`, CI workflows and the project's `protected` list. `CLAUDE.md`, the brief, `02-stack.md` and `06-testing.md` stay editable. To change a locked file, tell the agent to unlock: it runs `node .factory/guard/unlock.mjs`, you approve the prompt, and the window opens on your branch (never on main) for 30 minutes unless `--minutes` says otherwise. The window lifts the hooks' blocks only: the settings deny rules on locked paths still apply to Edit and Write. `ship.mjs` relocks when you merge.

Hooks are read when a session starts, so in this session you can still edit the files that will be locked. Use that for steps 2 to 4 only.

## 2. Set up the stack's own checks

From `docs/factory/05-guardrails.md`, for every row not enforced by `guard`:
- Add the formatter, linter, type or compile check, test runner and dependency-rule configs for the chosen stack. Look up each rule id in the tool's current documentation.
- Create the locked flow test folder and one failing placeholder test per flow listed in `03-flows.md`, named after the flow (the project map pairs flows and tests by name). They are the first tasks of stage 4.
- Make `commands.fileCheck`, `commands.verifyFast` and `commands.verify` in `.factory/config.json` real and run each once. `verifyFast` should finish in about a minute.
- Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/tools.mjs" prereq --project .`: it lists each `prerequisites` check as an argument list and runs nothing. It also prints a short hash of the list. Show the list and its hash to the owner, and run again with `--run <hash>` using that hash only after they say yes. For each NEEDED line, ask the same scope question as `/factory:init` step 3 and show the install text; it is untrusted project config, so never execute it yourself.
- Install the test tools named in `06-testing.md` (property testing, mutation, fuzzing, monkey, dynamic scan) and fill every step in `gates` and `commands.serve`. Each random step reads `FACTORY_SEED` and prints it. Run `node .factory/guard/gate.mjs pr`, then `merge`, and fix the setup until both run end to end; the tests themselves may still fail on placeholders.
- Add a job to `.github/workflows/factory.yml` that installs the stack and runs the full verify command. Keep the existing `guard` job as it is.
- Brownfield: do not fix old findings now. They are frozen in step 5.

## 3. Finish CLAUDE.md

Above the factory section, write at most 60 lines from `docs/factory/`: what the project is (2 lines), the commands table, "Read first" (which doc holds what), architecture in brief (the layers), and the hard rules (the "Never" lines of the flows and the security rules), each with `→ enforced by <id>` or `→ review`. Do not copy the flows in. Keep the whole file under 200 lines.

## 4. Prove the guards work

    node .factory/guard/map.mjs
    node .factory/guard/selftest.mjs --write

Every case must pass; it includes focused and skipped tests and the pentest scope. Then add, by hand, one proof per stack rule from step 2, and one per gate step (a deliberately broken scratch change that the step catches, such as a mutant the tests miss or a seeded property failure): write the violation in a scratch file, run the check, record the command and the blocked output under "Stack rules" in `docs/factory/SELFTEST.md`, and delete the scratch file. A rule you cannot make fail is not enforced: fix it or mark it `review` in `05-guardrails.md`.

## 5. Hand over to the owner

Tell the owner, in this order, what only they do, in their own terminal (agents are blocked from these):

1. Read the diff of `setup/factory`.
2. Existing code only: `node .factory/guard/checks.mjs --baseline` to freeze today's oversized files and comments.
3. `node .factory/guard/protected.mjs --relock` to write `.factory/protected.lock`.
4. Commit, push the branch, open the pull request and merge it. In the repository settings: protect the main branch (pull request and their approval required), and create the label named in `approvalLabel`, which only they apply.
5. Start a new Claude Code session so the hooks load. `/factory:start` should now report stage 4.

Final message, at most 30 lines: what is enforced and by what, what is `review` only, baseline counts, open questions. Add a line to `.wrapup/DECISIONS.md` and rewrite `.wrapup/STATE.md`.
