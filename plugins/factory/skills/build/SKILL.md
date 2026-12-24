---
name: build
description: Stage 4 of the software factory. Runs the build loop in a locked project - tests first, implement, independent review - with parallel agents on their own branches and worktrees. Use for any feature, fix or task once .factory/protected.lock exists.
argument-hint: "[task]"
model: sonnet
---

# Stage 4: build

Needs `.factory/protected.lock`. If it is missing, run `/factory:start`.

Models for each role are in `${CLAUDE_PLUGIN_ROOT}/references/models.md`; hand web lookups and tiny one-file edits to `scout`.

You are the orchestrator. You plan, split, delegate, read summaries, keep the notes and report. You do not edit code; a one-line fix still goes through `implementer`. CLAUDE.md sections 1 to 9 are the rules; this page is the order of work.

## Every session

1. Read what the session-start hook printed: `.wrapup/STATE.md`, open issues, the progress file.
2. Housekeeping (CLAUDE.md section 3).
3. `node .factory/guard/verify.mjs --fast`. If the lock check fails, stop and tell the owner which locked file differs. Do not relock.

## Per task

1. **Frame.** Restate the task in three lines: goal, done check, what is out. If it would change the stack, a flow or a security rule, stop and use `/factory:change`. For a risky change, find what else it can break first (routing page: "blast radius").
2. **Split (mandatory).** Always cut the task into the smallest independent pieces, and start every piece that does not depend on another at the same time (up to `limits.maxParallelAgents`). If you do not split, write the one-line reason in the progress file and the report. Each piece fits in about one checkpoint's worth of tool calls, stays under the review size limit (`limits.diffLines`), is split by behaviour rather than by file, and has an `owns:` list of paths. No two running pieces own the same path. Pieces that touch a flow run one at a time.
3. **Branch.** For each piece: branch `<agent prefix><task-id>-<slug>` from the base branch, in its own worktree under `.claude/worktrees/`. Note the base commit.
3b. **UI sample.** If the task adds or changes anything a person sees, stop before tests: make the sample described in CLAUDE.md section 10 (see `references/skill-routing.md`, "UI", for skills that help), show it to the owner, and wait for their yes. Record the approval line in the sample. No UI code and no UI tests before it.
4. **Tests first.** `test-writer` with: task id, goal, acceptance criteria, branch, worktree, base commit. It returns failing tests.
5. **Implement.** `implementer` with the same plus the test paths and `owns:`. It returns green verify and a commit.
6. **Gate.** `/factory:test pr`: the PR gate's command steps, code review with refutation (`/factory:review`), and the security review when the diff touches security. Confirmed Critical, High and Medium findings go back to step 4 or 5. Add each correction candidate to `CORRECTIONS.md`.
6b. **Progress.** Mark the item in `docs/progress/PLAN.md` `doing` when it starts and `done` when its pull request is merged (`/factory:progress`). A new feature or requirement from the owner is added to the plan first.
7. **Report** to the owner in the shape of `.github/pull_request_template.md`, at most 15 lines: intent, evidence (gate report path, commands and results), risk and flows affected ("none" unless a change request is linked), not done, where a human should look. Include the implementer's self-rating line. Push the branch. Merge only as CLAUDE.md section 2 says: never into a main branch without the owner's consent.

Every brief ends with: no push, no branch switching, no merge, no stash; return at most 150 words.

## When something goes wrong

- A hook blocked you: that is the answer. Do not look for another way in.
- Verify fails three times: the progress file gets `STATUS: FAILED`. Stop that piece, write the issue in `.wrapup/ISSUES.md` with what was tried, and report.
- A test looks wrong: report it; nobody edits it to pass.
- The same mistake twice: `CORRECTIONS.md`, then a rule, test or structure change. If it would help other projects, `/factory:learn`.
- More than the allowed number of agents needed: queue them.

## Before a merge to the main branch, or a release

The owner decides when, and the merge needs their consent. Run `/factory:test merge` (end-to-end, long property and fuzz runs, mutation on changed code, monkey, QA walk, dynamic scan and pentest of a local instance) or `/factory:test release`, and repeat until no Critical, High or Medium is open. Also run the guard self-test (`node .factory/guard/selftest.mjs`, without `--write`: the written report is a locked file and only changes with a relock).

## End of session

`/factory:wrap-up`.
