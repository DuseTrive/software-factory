---
name: update
description: Bring a project the software factory already set up to the plugin's current guard, hooks, agents and rules - shows what would change, then hands the owner the commands that apply it and relock. Use when the plugin was updated, or the user asks to update the factory in this project.
model: sonnet
---

## 0. Preconditions (stop if any fails)
`.factory/protected.lock` exists, `git status --porcelain` is empty, and you are on a feature branch, never a main branch.

## 1. Show what would change
    node "${CLAUDE_PLUGIN_ROOT}/scripts/install.mjs" --project . --dry-run

Show the output. If it says `up to date`, stop; if it says git ignores locked factory files, stop until the owner has fixed those ignore rules. For each `change` line, read the difference (`git diff --no-index <project file> <matching file under ${CLAUDE_PLUGIN_ROOT}/templates>`; agent templates hold `{{...}}` placeholders; `.claude/settings.json` and `CLAUDE.md` are merged, not copied, so use the rule lines and the factory section). Explain in plain words what gets stricter and what gets looser. Name every `deny rule removed` line, every `hook entry removed` line and any `old rules kept` line.

## 2. The owner applies
Applying writes locked files: never run the installer without `--dry-run`, never relock, never use `--retire-old`. Give the owner both blocks for their own terminal (bash or PowerShell 7), in this project's folder. Replace `<installer>` with the full path of `${CLAUDE_PLUGIN_ROOT}/scripts/install.mjs`; their terminal does not have that variable. They run both blocks on a feature branch, not on a main branch, because the commit is refused there.

Block 1 stops on a dirty worktree, installs, checks the guards, stages and shows the diff.
```sh
node -e "process.exit(require('child_process').execFileSync('git',['status','--porcelain']).length?1:0)" &&
node "<installer>" --project . &&
node .factory/guard/selftest.mjs &&
git add -A &&
git diff --cached &&
git write-tree
```
If it failed after its first line (a failed self-test, say), the tree is dirty with what the install wrote. Run `git stash push -u -m factory-update`: it puts changed and newly created files in the stash, deleting nothing for good. Then fix the cause (for example in `.factory/config.json`), commit that fix, and run block 1 again, because block 1 stops on uncommitted changes. If the first line itself stopped, those changes are the owner's own.

Block 2, only after they have read that diff. They replace `<tree>` with the last line block 1 printed; it stops if a file changed since:
```sh
node -e "const git=(c)=>require('child_process').execFileSync('git',c.split(' '),{encoding:'utf8'});if(git('write-tree').trim()!=process.argv[1]||git('status --porcelain').split('\n').some((l)=>l&&l[1]!=' ')){console.error('Files changed since you read the diff. Run git add -A, git diff --cached and git write-tree again, then use the new value.');process.exit(1)}" <tree> &&
node .factory/guard/protected.mjs --relock &&
git diff --stat HEAD
```

`git add -A` comes first because the lock only covers files git knows. The self-test only checks and does not say whether the table in `docs/factory/SELFTEST.md` is current. `--write` refreshes it but deletes the hand-written "Stack rules": to use it, before block 2 they copy that section, run it, paste it back, `git add` the page, read `git diff --cached` again and use the new `git write-tree` value.

## 3. Afterwards
Run `node .factory/guard/verify.mjs`. Commit, and open a normal pull request: it needs the owner's approval label (`approvalLabel` in `.factory/config.json`) and their consent to merge. New hooks and settings load in the next session.
