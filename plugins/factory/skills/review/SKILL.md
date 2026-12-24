---
name: review
description: Independent code review of a branch or pull request in a factory project - size and scope first, then dependencies, tests, correctness, flows and security - with every finding checked by a second agent that tries to disprove it. Use before asking the owner to approve a change, or when the user asks for a code review.
argument-hint: "[branch] [base]"
model: sonnet
---

# Code review

The review exists to catch what the checks cannot: wrong intent, tests that test nothing, logic that looks finished but is not, and security mistakes in context. The reasons for each rule are in `${CLAUDE_PLUGIN_ROOT}/references/testing-strategy.md`, principles 5 to 7.

Defaults: the current branch, against the base branch in `.factory/config.json`.

## 1. Before reading code

1. `node .factory/guard/review-size.mjs --base <base>`. Over the limit: stop and propose a split by behaviour (not by file), each part independently useful and testable. Reviewing an oversized change carefully costs more than redoing it small.
2. Check the pull request text, or write it, from `.github/pull_request_template.md`: intent, evidence, risk, not done, where a human should look. If the intent cannot be written in two sentences, the change is doing too much.
3. Check the evidence exists: the latest gate report for this branch (`docs/reports/gates/`) shows PASS for `pr`. If not, run `/factory:test pr` first; a review of code that fails its checks is wasted.

## 2. Review

Spawn `reviewer` with: branch, base, the task goal and acceptance criteria (from the progress file or the request). It is read-only, runs the checks itself, and returns findings with a failure scenario each.

For a large or risky change (touches a flow, security, data migration, or more than one layer), use a second, different reviewer in parallel: gstack `review` or pstack `interrogate` if installed (routing page), otherwise a second `reviewer` told to focus only on correctness and security. Different reviewers miss different things.

## 3. Try to disprove every finding

Send all findings, numbered, to `refuter`. Keep CONFIRMED and DOWNGRADED. Drop REFUTED, with its reason in one line so the owner can see what was filtered. For NEEDS-RUNTIME, run what it asks if it is safe and local; otherwise keep the finding marked unverified.

## 4. Act on the result

- Any confirmed Critical, High or Medium: back to implementer with the finding, the scenario and the fix; test-writer first when a test is missing. Then review again from step 1, because a fix changes the diff.
- Correction candidates: add each to `CORRECTIONS.md`. A pattern seen twice becomes a rule, test or structure change.
- Nits: list them; fix only if the owner wants.

## 5. Report to the owner

At most 15 lines: verdict, checks run, confirmed findings by severity, what was refuted and why (one line each), what the owner should look at by hand. READY-FOR-HUMAN means the agents found nothing more to fix. It is not approval, and not consent to merge (CLAUDE.md section 2).
