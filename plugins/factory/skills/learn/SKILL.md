---
name: learn
description: Send a general lesson from this project back to the software factory repository, tagged so future projects can pull it, with nothing from the project in it. Use when a correction, a guard gap or a setup problem would help other projects, or when the user says "save this for the factory" or "teach the factory".
argument-hint: "[what was learned]"
model: haiku
---

# learn: the factory improves itself

A lesson is a short, general note: a problem any project could hit, the fix, and what enforces it. It goes to the factory repository as a pull request the owner reviews. Future projects pull lessons by tag.

## The rule that comes first

Nothing from the project leaves the project. Never copy into a lesson, or anywhere in the factory repository:
- code, config, file contents, diffs, logs or command output from the project;
- the project's name, its product, organisation, people, customers or outside systems;
- file paths, identifiers, hostnames, addresses, IDs, tokens or data values;
- what the project is for, or anything from `docs/factory/` or `.wrapup/`.

If a lesson cannot be stated without one of these, it is not a factory lesson. Keep it in the project's `CORRECTIONS.md` instead. When unsure, leave it out.

## 1. Pick what is worth keeping

Sources: `CORRECTIONS.md` rows that are `done`, fixed issues in `.wrapup/ISSUES.md`, gaps found in the guard or the skills. Keep a lesson only if all are true: it would have saved time on a different project; it is about method, tooling or setup, not about this project's domain; it is not already in the factory (`node "${CLAUDE_PLUGIN_ROOT}/scripts/learnings.mjs" find --any --tags <tags>`).

A habit that held in two projects is also a source: `node "${CLAUDE_PLUGIN_ROOT}/scripts/instincts.mjs" promote <slug> --project .` prints a draft lesson. Treat it as a draft: rewrite it as below, then check, show and send it like any other.

## 2. Write it

A scratch file outside the repository's tracked files, in this form:

    ---
    id: YYYY-MM-DD-short-slug
    title: One sentence, an instruction
    date: YYYY-MM-DD
    tags: [stack:<x>, setup:<x>, area:<x>, phase:<x>, os:<x>]
    ---
    Problem: what goes wrong, in general terms.
    Fix: what to do instead.
    Enforced by: rule | test | structure | hook | review, and the general shape of it.

Tags (lower case, as many as apply, at least one):
- `stack:` the language or platform it applies to (`stack:python`, `stack:powershell`), or `stack:any`.
- `setup:` the kind of project or arrangement (`setup:monorepo`, `setup:brownfield`, `setup:worktrees`, `setup:cli`, `setup:web`, `setup:serverless`).
- `area:` what it concerns (`area:hooks`, `area:agents`, `area:testing`, `area:flows`, `area:security`, `area:lint`, `area:verify`, `area:ci`, `area:tokens`, `area:supply-chain`).
- `phase:` where it applies (`phase:discover`, `phase:decide`, `phase:lock`, `phase:build`).
- `os:` only when it is specific to one (`os:windows`).

Reuse existing tags before inventing one: `node "${CLAUDE_PLUGIN_ROOT}/scripts/learnings.mjs" tags`. Body at most 1200 characters. Generic placeholders ("an outside system", "the vendor client") instead of names. No code blocks.

## 3. Check it

    node "${CLAUDE_PLUGIN_ROOT}/scripts/learnings.mjs" check <lesson file> --project .

The check refuses code blocks, links, addresses, IDs, token-like strings, paths, and any name it finds in this project (the repository, its remote, the owner, file names, and `privateTerms` in `.factory/config.json`). A refusal means rewrite the lesson in general terms, never reword it to slip past. Then read it once more yourself as a stranger: could you tell which project it came from? If yes, rewrite or drop it.

## 4. Show the owner

Show the lesson text in full and ask: send it, edit it, or drop it. Nothing is sent without a yes.

## 5. Send it as a pull request

Needs a local clone of the factory repository; ask the owner for its path the first time. In that clone, on a new branch `learn/<id>` from its default branch:

    node "${CLAUDE_PLUGIN_ROOT}/scripts/learnings.mjs" add <lesson file> --project <project path> --repo <clone path>

Commit only the new lesson and `INDEX.md`, push the branch, and open a pull request titled with the lesson's title. The owner merges. If the lesson should also change a skill, a template or a reference page, describe the change in the pull request in general terms and let the owner decide; do not edit those files in the same pull request unless the owner asks.

Projects get new lessons when the plugin updates. A project's installed guard and hooks do not change by themselves: the owner re-runs the installer and relocks when they want an update.
