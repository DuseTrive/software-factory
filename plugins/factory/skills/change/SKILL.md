---
name: change
description: Write a change request for something the software factory has locked - the stack (a new language, framework, dependency, service or tool), a flow, a security rule, a flow test or the guard. Use when a task cannot be done without changing a locked decision, or when a hook blocks an edit to a locked path.
argument-hint: "[what needs to change]"
model: opus
---

# Change request

Locked decisions change only when the owner says so in writing. This skill writes the request. It does not make the change.

## 1. Check it is really needed

- Can the task be done inside the current stack, flows and rules? If yes, do that and stop.
- Is the lock wrong, or is the task wrong? Say which you think and why.

## 2. Write the request

`.wrapup/requests/<YYYY-MM-DD>-<slug>.md` (this folder is not locked):

    # Change request: <title>
    Status: waiting for <owner>
    Kind: stack | flow | security | flow test | guard | limits
    Raised by: <task and branch>

    ## What should change
    The exact lines or settings, before and after. For a flow: the step numbers.

    ## Why
    What cannot be done without it. What was tried inside the current rules.

    ## Options
    At least two, including "do nothing". One recommended, with the reason.

    ## What it touches
    Locked files, flow tests, checks, the map, other flows that share steps, anything already built on the old decision.

    ## Risk
    What could go wrong, how it would be noticed, how to undo it.

    ## For a new dependency, skill, plugin or service
    Source, version, licence, who maintains it, and the scan result (routing page, "Supply chain").

## 3. Ask and wait

Tell the owner in at most 8 lines: what, why, your recommendation, the file. Then stop work on anything that depends on it. Other work continues. "Seems better", "tests were failing" and "small fix" are not approval, and neither is silence.

## 4. If the owner approves

The owner makes the change, or tells an agent exactly what to write on a `chore/` branch, and then, in their own terminal:

    node .factory/guard/protected.mjs --relock

The pull request gets the approval label from the owner. Set the request's status to `approved by <owner> on <date>` or `declined: <reason>`, add a line to `.wrapup/DECISIONS.md`, and update `docs/factory/05-guardrails.md` if a rule's enforcement changed.

The hooks do not know about approvals: an approved request alone does not open a locked file. The owner makes the change, or opens an unlock window (`node .factory/guard/unlock.mjs`) on that branch. Only the owner relocks.
