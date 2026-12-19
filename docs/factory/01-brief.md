# Software factory
Status: approved by DuseTrive on 2026-12-19

## Problem
Coding agents drift. Given a rough idea they pick a stack on a whim, reorder the steps of a flow, weaken a test to make it pass, edit their own guard rules and merge work nobody read. The owner finds out late, often after a destructive call to an outside system. Example (illustrative; owner to replace with a real one): an agent asked to add one branch to a flow also edits the rules file that defines the flow, and the change only surfaces in review.

This repository is the fix, shipped as a Claude Code plugin: it gets a project explained, decided and locked before agents build it, and keeps them inside the lock while they do.

## Users and roles
- Owner: the one person who approves briefs, decisions, lessons and relocks, and merges. Uses Windows day to day.
- Agents: Claude Code sessions and their subagents working inside a project that uses the factory. They may read everything and change only unlocked paths on agent branches.
- Plugin maintainer: today the same person as the owner. Merges lessons sent back by `/factory:learn`.

## Outcomes
1. A project goes from rough words to approved brief, stack, flows, security, testing and guardrail docs. Check: `/factory:start` reports the right stage from the files alone.
2. After the lock, an agent cannot change a locked path, work on a main branch, force push, skip hooks or relock. Check: `selftest.mjs` passes every case in a fresh project, including a path with a space.
3. A changed locked file is always detected, even when made outside Claude Code. Check: `verify.mjs` fails until the owner relocks (test suite).
4. Lessons flow back to this repo with nothing from the project in them. Check: `learnings.mjs add` refuses a lesson containing a private term, path or code (test suite).
5. The plugin installs and its tests pass on Windows, macOS and Linux. Check: CI runs the suite on Windows and Ubuntu.
6. Humans get readable documents and diagrams on request (solution proposals, workflow charts). Check: `/factory:docs` produces a Markdown document whose diagrams render on GitHub without extra tools.

## Scope
- In: the eleven skills, the installer, the guard and hooks templates, agent templates, CI template, lessons and their scrubber, a docs and diagram skill.
- Out: building any particular project; hosting; a UI; stopping a person (as opposed to an agent) from editing files.
- Later: more stacks' lint presets as lessons; a published release tag.

## Constraints
- It is a Claude Code plugin installed from this repo's marketplace. Fixed by owner.
- Runs on the latest Node LTS (26 today) and git, with no other dependencies, and follows each new LTS. Fixed by owner on 2026-12-19.
- Must work on Windows with spaces in paths. Fixed by owner.
- Outside skills are called when installed and never copied in. Fixed by owner.
- Public repository: nothing from a user's project may ever land here. Fixed by owner.

## Outside systems
| Name | Read | Write | Never |
| --- | --- | --- | --- |
| git (local) | branches, diffs, tracked files | commits, hooks path | force push, delete branches, commit to a main branch |
| GitHub | PR labels in CI | PRs for lessons, opened by the owner's approval | merge, change branch protection |
| Outside skills (pstack, gstack, security-audit, SkillSpector, TokenEconomizer) | their output | nothing | install one without a scan |

## Data
Only text the owner writes: briefs, decisions, lessons. Lessons are public and must be generic. A project's code, paths, names, addresses and IDs never leave the project. `.wrapup/` notes stay local (ignored by git here).

## Qualities
- The task gate (`verifyFast`) finishes in about a minute.
- Every check spawns programs without a shell, so paths with spaces work.
- Readable by a person: skills are short, plain English, at most about 80 lines each.

## Existing code
Version 0.3.0. Eleven skills (including `/factory:docs`), a dependency-free installer, eight guard scripts, seven hooks, five agent templates, four lessons and a 19-case `node:test` suite. Everything works; the suite failed to load on Windows because of a dynamic import of a raw drive path (fixed on `fix/windows-test-imports`). The repo had no CI of its own.

## Glossary
- Lock: the owner's hash of every locked file, in `.factory/protected.lock`.
- Guard: the scripts under `.factory/guard/` that verify the lock, sizes, comments, map and corrections.
- Gate: an ordered list of check commands run at task, PR, merge or release.
- Baseline: today's findings frozen in an existing codebase; it may only go down.
- Lesson: a short generic note in `plugins/factory/learnings/`, tagged for later projects.
- Refuter: the review agent that tries to disprove each finding.
- Dogfooding: running the factory on its own repository.

## Open questions
- Should the plugin's own files be held to the 250-line file limit, or frozen in a baseline? Default: baseline whatever exceeds it today.
- Which gates apply to a dependency-free plugin? Default: task and PR gates only (tests, secret scan); mutation, monkey and dynamic scans are dropped with a reason.
