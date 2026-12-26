---
name: discover
description: Stage 1 of the software factory. Turns a rough idea or an existing repo into an approved project brief that explains the project to an agent, without choosing any technology. Use when starting a project, or when docs/factory/01-brief.md is missing or not approved.
argument-hint: "[the idea in your own words]"
model: opus
---

# Stage 1: discover

Goal: one page, `docs/factory/01-brief.md`, that a fresh agent could read and then explain the project back correctly. No technology is chosen here.

## 1. Collect the raw material

- What the owner typed, word for word. Keep it at the top of your notes; later steps must not drift from it.
- Attached files and links the owner points to.
- If the folder already has code (brownfield): the manifests, CI files, README, the folder layout and the last 30 commit subjects. Trace one real flow end to end. Record what exists; do not judge it yet.
- Brownfield: every rule the owner has already written for people or agents (`CLAUDE.md`, `AGENTS.md`, `.claude/rules/**`, `.claude/settings*.json`, `.cursor/rules/**`, `.github/copilot-instructions.md`, `CONTRIBUTING`, the README). Quote each with its source in your notes. Stage 2 decides what each becomes; none is dropped silently.
- Ask the owner's name once if `git config user.name` is empty. It is used as "the owner" from here on.

## 2. Sharpen it with the outside skills

Use `${CLAUDE_PLUGIN_ROOT}/references/skill-routing.md`, section "Discover", in this order. Each has a fallback if it is not installed.

1. Vocabulary (pstack `reframe`): the owner often lacks the words an expert would use. Get the 8 to 12 terms that would change what gets built, and what an expert would do that was not asked for.
2. Depth (pstack `sharpen`): a measurable target, what proves it, what is out.
3. Product pressure (gstack `office-hours`; `plan-ceo-review` if the owner wants a harder push): who has the pain, the narrowest version worth using.
4. Restate (pstack `in-your-own-words`): at most 15 lines; the owner corrects it.

If a skill writes its own document, read it and carry its conclusions into the brief; do not paste it in.

## 3. Ask only what is still missing

One question at a time. Stop asking when the answers would no longer change the brief. Things that are usually missing:
- Who maintains this afterwards, and what they already know how to read and run.
- Where it must run and what is already paid for or approved.
- Each outside system it reads from or writes to, and what must never happen there.
- What data it holds, how sensitive, and who may see it.
- What "done" looks like for the first usable version.

## 4. Write the brief

`docs/factory/01-brief.md`, at most 150 lines, these headings in this order:

    # <project name>
    Status: draft
    ## Problem            (who hurts, how, a real example)
    ## Users and roles
    ## Outcomes           (each with the check that proves it)
    ## Scope              (in / out / later)
    ## Constraints        (people, hosting, budget, compliance, deadlines; mark each "fixed by owner" or "preference")
    ## Outside systems    (name, what we read, what we write, what must never happen)
    ## Data               (what, sensitivity, retention, where it may live)
    ## Qualities          (load, speed, availability, offline, accessibility; only the ones that matter)
    ## Existing code      (brownfield only: what is there, what works, what is in the way)
    ## Glossary           (one line: "See `CONTEXT.md`")
    ## Open questions     (each with the default assumed until answered)

The words themselves go in `CONTEXT.md` in the project root, copied from `${CLAUDE_PLUGIN_ROOT}/templates/CONTEXT.md` (keep an existing one): the expert terms and every project word that could be read two ways. Add a word there when the owner or an agent uses it differently later.

Rules:
- Do not name a language, framework, database or host anywhere except under Constraints, and only when the owner said it is fixed. "We use X at work" is a preference unless the owner says it is fixed.
- Plain words. A sentence the owner would not say goes.
- Every outcome has a check. "Fast" is not an outcome; "a return is logged in under two minutes" is.

## 5. Approval

Show the owner the brief and ask for approval or corrections. When they approve, change the status line to `Status: approved by <owner> on <YYYY-MM-DD>` and add a line to `.wrapup/DECISIONS.md`. Then say the next step is `/factory:decide`.
