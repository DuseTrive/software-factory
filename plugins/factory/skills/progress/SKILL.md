---
name: progress
description: Shows how far the whole planned work is, as a percent, and keeps the plan current. Adds a feature or requirement to the plan when the owner asks for one (the percent drops and the history says why), marks items doing, done or dropped, and reports what is next. Use when the owner asks "how far are we", "what percent", "add this to the plan", or after a merge, a task or a session.
argument-hint: "[show | add <name> | set <item> <state>]"
model: haiku
---

# progress: how far, of everything planned

The plan is `docs/progress/PLAN.md`: a checklist where each item has a size in points. It is not a locked file: it changes all the time and is committed with the work, so a pull request shows it. The percent is worked out from the items, never typed by hand.

Run the script (never edit the Summary block):

- First time: `node "${CLAUDE_PLUGIN_ROOT}/scripts/progress.mjs" seed --project .` builds the plan from `docs/factory/03-flows.md`: the stages, a build item and a test item per flow, and the merge and release gates.
- Show: `... progress.mjs show --project .`
- New feature or requirement from the owner: `... progress.mjs add "<name>" --weight <1-20> --section "<section>" --project .` Size it honestly: 1 is a small change, 3 is a flow, 8 or more is a big piece. The percent drops and the history line says "scope: added". Say so in one line: "Scope grew: 62% to 55%."
- Parts: the work is split into parts (for a web app: UI, API, database; for a device project: device, cloud, console). Each part has its own bar. Move an item to its part with `... progress.mjs move <item> --section <part> --project .`. A part with only dropped items disappears.
- State changes: `... progress.mjs set <number or part of the name> doing|done|dropped|todo --project .` Done means merged, not written. A feature the owner cancels is `dropped`, never deleted, so the history stays honest.
- A new or changed flow is also a change request (`/factory:change`); add the plan item when it is approved.

## When to update

- Owner asks for a feature, requirement or change: add the item first, then work on it.
- A task starts: `doing`. Its pull request is merged: `done`.
- Session end: show the percent in the wrap-up report.

Show the lines the script prints, as they are: one overall bar, then one bar per part of the work. Add one line only when the percent moved, saying why (for example "scope grew" or "flow built").
