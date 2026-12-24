---
name: update
description: Bring a project the software factory already set up to the plugin's current guard, hooks, agents and rules - shows what would change, then hands the owner the commands that apply it and relock. Use when the plugin was updated, or the user asks to update the factory in this project.
model: sonnet
---

# Update a locked project

## 0. Preconditions (stop if any fails)

`.factory/protected.lock` exists, `git status --porcelain` is empty, and you are on a feature branch, never a main branch.

## 1. Show what would change

    node "${CLAUDE_PLUGIN_ROOT}/scripts/install.mjs" --project . --dry-run

Show the output. If it says `up to date`, stop. For each `change` line, read the difference (`git diff --no-index <project file> <matching file under ${CLAUDE_PLUGIN_ROOT}/templates>`; agent templates hold `{{...}}` placeholders; `.claude/settings.json` and `CLAUDE.md` are merged, not copied, so use the rule lines and the factory section). Explain in plain words what gets stricter and what gets looser. Name every `deny rule removed` line and any `old rules kept` line.

## 2. The owner applies

Applying writes locked files: never run the installer without `--dry-run`, never relock, never use `--retire-old`. Give the owner this block for their own terminal (bash or PowerShell 7), in this project's folder. Replace `<installer>` with the full path of `${CLAUDE_PLUGIN_ROOT}/scripts/install.mjs`; their terminal does not have that variable.

```sh
node "<installer>" --project . &&
node .factory/guard/selftest.mjs --write &&
git add -A &&
node .factory/guard/protected.mjs --relock &&
git diff --stat HEAD
```

`git add -A` comes first because the lock only covers files git knows.

## 3. Afterwards

Run `node .factory/guard/verify.mjs`. Commit, and open a normal pull request: it needs the owner's approval label (`approvalLabel` in `.factory/config.json`) and their consent to merge. New hooks and settings load in the next session.
