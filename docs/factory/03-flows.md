# Flows
Status: approved by DuseTrive on 2026-12-19 (blanket approval of stage 2, given before reading; review at the lock)

Flow tests live in `test/flows/`, one file per flow named after it (`test/flows/<flow-name>.test.mjs`), and run on throwaway git repositories in the temp folder. Existing cases in `test/factory.test.mjs` that already cover a flow are named under it.

## Install the factory into a project
Trigger: the owner runs `/factory:lock`, which runs `install.mjs --project .`
Steps:
1. Installer reads `.factory/config.json`. If missing, it writes the example and stops.
2. Installer refuses a placeholder owner, damaged CLAUDE.md markers or a settings file that is not a JSON object, before writing anything.
3. Installer copies guard, hooks, agents and git hooks; merges `.claude/settings.json` (deny rules and hooks, keeping the project's own).
4. Installer writes the factory section of CLAUDE.md between its markers, keeping all other text.
5. Installer creates the CI workflow, PR template, `CORRECTIONS.md`, purposes file and `.wrapup/` notes only if missing.
Branches: config missing → stop after step 1. Run again → same result (repeatable).
Writes: only inside the project folder.
Failures: unreadable or invalid input → stop with a message, nothing written.
Never: overwrite the project's own settings, CLAUDE.md text or existing CI; write outside the project.
Done when: `selftest.mjs` passes in the project.
Existing tests: "first install run writes a config…", "install is repeatable…", "damaged markers and bad settings are refused…".

## Block an agent's file edit
Trigger: an agent calls Edit, Write, MultiEdit or NotebookEdit.
Steps:
1. `guard-files` resolves the real path (following links).
2. A locked path → block with the change-request message.
3. A tracked file on a main branch → block.
4. Otherwise allow; after the edit `fast-check` runs size, comment and the stack's one-file check and blocks on a finding.
Never: allow a write to a locked path, whatever the path spelling.
Done when: the edit is applied and clean, or the agent got a block message naming the rule.
Existing tests: "hooks block edits and commits on a main branch".

## Block an agent's shell command
Trigger: an agent calls Bash or PowerShell.
Steps:
1. `guard-bash` matches the command against the rules: force push, push to main, hook bypass, branch -D, forced worktree removal, git clean -f/-x, PR merge, relock or baseline.
2. A command that may write to a locked path → block.
3. An attack tool → allowed only against `pentest.scopeHosts`.
4. Commit, merge, rebase or reset on a main branch → block.
Never: let an agent relock, merge, force push or bypass hooks.
Done when: the command runs, or is blocked with the rule id.
Existing tests: "hooks block edits and commits on a main branch", "security tools only run against the agreed hosts".

## Verify the lock
Trigger: an agent stops (Stop hook), pre-push, CI, or `verify.mjs` by hand.
Steps:
1. Hash every locked file and compare with `.factory/protected.lock`.
2. Check sizes, comments, focused and skipped tests against the baseline.
3. Check the map is current (CI) or rewrite it (local).
4. Check no correction has been open more than 7 days.
5. Run the project's verify command.
Branches: any finding → fail with at most 60 lines naming the rule and file. Three failed stops in a row → the stop is allowed and the progress file says `STATUS: FAILED`.
Never: pass while a locked file differs from the lock.
Done when: `verify: ok`.
Existing tests: "a locked project passes verify…", "a changed locked file fails verify until the owner relocks", "size, comments and the baseline ratchet", "the project verify command runs…", "an old open correction fails the guard", "focused tests always fail…".

## Run a gate
Trigger: `/factory:test <task|pr|merge|release>`.
Steps:
1. Run the guard.
2. Run every step of this gate and the gates before it, each with `FACTORY_SEED` set and a time limit.
3. Write a report with the seed, so a failure can be replayed.
Branches: a step with no command fails; an optional step's failure does not fail the gate.
Never: pass with a required step missing or failed.
Done when: the report says PASS.
Existing tests: "gate runs steps with a seed, fails on a missing command, and writes a report".

## Send a lesson back
Trigger: the owner approves a lesson in `/factory:learn`.
Steps:
1. Build the list of private terms from the project (name, remote, owner, config terms, brief title, git identity, file names and paths).
2. Refuse the lesson if it has code, a URL, an email, an IP, a GUID, a token-like string, a path, or any private term.
3. File the clean lesson in the factory clone and rebuild the index.
4. The owner opens the pull request.
Never: copy anything from the project into this repository.
Done when: the lesson is in `learnings/` and `INDEX.md`.
Existing tests: "lessons: shipped ones are clean…", "lessons: anything from the project is refused", "lessons: add refuses a dirty lesson…".

## Check freshness
Trigger: weekly CI schedule, or `node scripts/freshness.mjs` by hand.
Steps:
1. Read Node's release schedule and find the latest LTS line.
2. Compare it with every "Node N or newer" line in the README and the lock skill.
3. Compare each pinned outside skill (tag or commit) with its latest release on GitHub.
4. If anything is behind, CI opens or comments on one `freshness` issue.
Failures: network or GitHub error → the job fails visibly; no issue is written from partial data.
Never: change a pin or the floor by itself; updating a skill needs a scan first.
Done when: "everything is current", or the issue lists each stale item.
Existing tests: `test/freshness.test.mjs`.
