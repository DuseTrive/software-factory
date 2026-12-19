---
name: build
description: Stage 4 of the software factory. Runs the build loop in a locked project - tests first, implement, independent review - with parallel agents on their own branches and worktrees. Use for any feature, fix or task once .factory/protected.lock exists.
argument-hint: "[task]"
---

# Stage 4: build

Needs `.factory/protected.lock`. If it is missing, run `/factory:start`.

You are the orchestrator. You plan, split, delegate, read summaries, keep the notes and report. You do not edit code; a one-line fix still goes through `implementer`. CLAUDE.md sections 1 to 9 are the rules; this page is the order of work.

## Every session

1. Read what the session-start hook printed: `.wrapup/STATE.md`, open issues, the progress file.
2. Housekeeping (CLAUDE.md section 3).
3. `node .factory/guard/verify.mjs --fast`. If the lock check fails, stop and tell the owner which locked file differs. Do not relock.

## Per task

1. **Frame.** Restate the task in three lines: goal, done check, what is out. If it would change the stack, a flow or a security rule, stop and use `/factory:change`. For a risky change, find what else it can break first (routing page: "blast radius").
2. **Split.** Each piece fits in about one checkpoint's worth of tool calls and has an `owns:` list of paths. No two running pieces own the same path. Pieces that touch a flow run one at a time.
3. **Branch.** For each piece: branch `<agent prefix><task-id>-<slug>` from the base branch, in its own worktree under `.claude/worktrees/`. Note the base commit.
4. **Tests first.** `test-writer` with: task id, goal, acceptance criteria, branch, worktree, base commit. It returns failing tests.
5. **Implement.** `implementer` with the same plus the test paths and `owns:`. It returns green verify and a commit.
6. **Review.** `reviewer` with the branch, base and goal. Fresh context; it runs verify itself. `CHANGES-REQUIRED` goes back to `implementer` with the findings. Add each correction candidate to `CORRECTIONS.md`.
7. **Security.** If the diff touches access, secrets, input handling, destructive actions or personal data, run the security review of the branch (routing page). Findings are fixed before the report.
8. **Report** to the owner, at most 15 lines: what changed, flows affected ("none" unless a change request is linked), evidence (commands and results), risks, the branch to review. Push the branch. Never merge; say so if asked.

Every brief ends with: no push, no branch switching, no merge, no stash; return at most 150 words.

## When something goes wrong

- A hook blocked you: that is the answer. Do not look for another way in.
- Verify fails three times: the progress file gets `STATUS: FAILED`. Stop that piece, write the issue in `.wrapup/ISSUES.md` with what was tried, and report.
- A test looks wrong: report it; nobody edits it to pass.
- The same mistake twice: `CORRECTIONS.md`, then a rule, test or structure change. If it would help other projects, `/factory:learn`.
- More than the allowed number of agents needed: queue them.

## Before a release or a merge to the main branch

The owner decides when. Offer this list: full verify, the full security audit and the dependency audit named in `04-security.md`, a QA pass if there is a UI, and the guard self-test (`node .factory/guard/selftest.mjs`, without `--write`: the written report is a locked file and only changes with a relock).

## End of session

`/factory:wrap-up`.
