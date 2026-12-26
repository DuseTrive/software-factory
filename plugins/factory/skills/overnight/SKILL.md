---
name: overnight
description: Runs the build loop while the owner is away - agrees the limits first, parks every decision that is the owner's, keeps work pushed on its own branches and leaves a morning report. Use when the owner says "work overnight", "I will not be here", "finish it without me" or "keep going until it works".
argument-hint: "[what to finish]"
---

# overnight: work without the owner

The rules in CLAUDE.md stay as they are. Being away is not consent: nothing merges into a main branch, no unlock, no relock, no approval label, no install, no spending, no message to outside people. Pull requests stay open: a merge into any branch asks the owner to confirm, so it waits.

## Before the owner leaves

If they are still here, ask everything in one message: what must be finished, what must not be touched, which decisions they can make now. If they have left, take the narrowest reading and write it in `STATE.md`.

## Start

1. Check that the guard hooks are active: the session must be started in the project folder. If it was not, say so in the report and put every limit in every agent brief.
2. List the work: open issues, `STATE.md` next steps, branches with unpushed commits, open pull requests and their review comments, the plan. Mark each item `can do` or `needs the owner`.
3. Check whether other sessions use this computer (list them if you can, look at the load). If they do, agree with them who runs heavy jobs when.

## Loop

1. Take the next `can do` item through `/factory:build`. A fix made earlier but never checked is reviewed first, by an agent that did not write it.
2. Needs the owner: add it under "Parked" in `STATE.md` with the options and a recommended one, then take the next item.
3. One full suite at a time, output to a file. A failure on a busy computer counts only after the test file fails again on its own when it is quiet. Never raise a time limit or loosen a test to get green.
4. After each item: commit, push its own branch, update `STATE.md`. A crash should cost one item at most.
5. The same item failed three times: write what was tried in `ISSUES.md`, park it, move on.
6. Check agents with `/factory:watch`.

Stop when every item is done or parked. Do not invent work to fill the night.

## Morning report

At most 20 lines, result first:
- Done: each with its branch or pull request and the check that proves it.
- Not done, or not checked, and why.
- Needs you: one line per decision, the recommended answer first.
- Only on this computer: anything not pushed.

Then `/factory:wrap-up`.
