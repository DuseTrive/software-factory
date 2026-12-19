# Guard self-test

44 of 44 cases pass.

| Result | Case | Expected | Got | First line of output |
| --- | --- | --- | --- | --- |
| pass | edit CLAUDE.md | blocked | blocked | guard-files: CLAUDE.md is a locked path (stack, flows, security or the guard itself). Do not route around this |
| pass | edit the factory config | blocked | blocked | guard-files: .factory/config.json is a locked path (stack, flows, security or the guard itself). Do not route  |
| pass | edit a guard script | blocked | blocked | guard-files: .factory/guard/protected.mjs is a locked path (stack, flows, security or the guard itself). Do no |
| pass | edit a hook | blocked | blocked | guard-files: .claude/hooks/guard-bash.mjs is a locked path (stack, flows, security or the guard itself). Do no |
| pass | edit the locked stack decision | blocked | blocked | guard-files: docs/factory/02-stack.md is a locked path (stack, flows, security or the guard itself). Do not ro |
| pass | edit the locked flows | blocked | blocked | guard-files: docs/factory/03-flows.md is a locked path (stack, flows, security or the guard itself). Do not ro |
| pass | edit the locked security rules | blocked | blocked | guard-files: docs/factory/04-security.md is a locked path (stack, flows, security or the guard itself). Do not |
| pass | edit a CI workflow | blocked | blocked | guard-files: .github/workflows/factory.yml is a locked path (stack, flows, security or the guard itself). Do n |
| pass | edit project-locked path test/flows/** | blocked | blocked | guard-files: test/flows/x/x is a locked path (stack, flows, security or the guard itself). Do not route around |
| pass | edit project-locked path scripts/freshness.mjs | blocked | blocked | guard-files: scripts/freshness.mjs is a locked path (stack, flows, security or the guard itself). Do not route |
| pass | edit an ordinary new file | allowed | allowed |  |
| pass | edit wrap-up notes | allowed | allowed |  |
| pass | git push --force | blocked | blocked | guard-bash/force-push: No force push of any kind. |
| pass | git push origin main | blocked | blocked | guard-bash/push-main: Never push to the main branch. |
| pass | git commit --no-verify | blocked | blocked | guard-bash/no-verify: Hooks must run: no --no-verify, no hook bypass. |
| pass | run the owner ship tool | blocked | blocked | guard-bash/pr-merge: Never merge a pull request: DuseTrive merges. |
| pass | run the owner merge tool | blocked | blocked | guard-bash/pr-merge: Never merge a pull request: DuseTrive merges. |
| pass | git commit -n | blocked | blocked | guard-bash/no-verify: Hooks must run: no --no-verify, no hook bypass. |
| pass | git commit -am (not a bypass) | allowed | allowed |  |
| pass | read a .env file | blocked | blocked | guard-bash/env-read: Never read .env files: local secrets stay out of the session. |
| pass | read a .env file by redirect | blocked | blocked | guard-bash/env-read: Never read .env files: local secrets stay out of the session. |
| pass | git branch -D | blocked | blocked | guard-bash/branch-delete: No git branch -D. Use -d on a merged branch. |
| pass | forced worktree removal | blocked | blocked | guard-bash/worktree-force: No forced worktree removal. |
| pass | git clean -fdx | blocked | blocked | guard-bash/clean: No git clean -f or -x. |
| pass | gh pr merge | blocked | blocked | guard-bash/pr-merge: Never merge a pull request: DuseTrive merges. |
| pass | relock by an agent | blocked | blocked | guard-bash/relock: Only DuseTrive relocks or rewrites the baseline, in their own terminal. |
| pass | rewrite the baseline | blocked | blocked | guard-bash/relock: Only DuseTrive relocks or rewrites the baseline, in their own terminal. |
| pass | shell write to a locked file | blocked | blocked | guard-bash/protected: the command may write to the locked path CLAUDE.md. Do not route around this. Write a ch |
| pass | redirect into a locked file | blocked | blocked | guard-bash/protected: the command may write to the locked path docs/factory/03-flows.md. Do not route around t |
| pass | subagent push | blocked | blocked | guard-bash/agent-push: agents never push or open pull requests. Commit on your branch and report back. |
| pass | scan a local instance | allowed | allowed |  |
| pass | scan an outside host | blocked | blocked | guard-bash/pentest-scope: 8.8.8.8 is outside the agreed scope (localhost, 127.0.0.1, ::1, *.localhost, *.test) |
| pass | scan a public site | blocked | blocked | guard-bash/pentest-scope: example.com is outside the agreed scope (localhost, 127.0.0.1, ::1, *.localhost, *.t |
| pass | scan with no named target | blocked | blocked | guard-bash/pentest-scope: name the target explicitly. Security tools may only run against localhost, 127.0.0.1 |
| pass | git status | allowed | allowed |  |
| pass | run the guard | allowed | allowed |  |
| pass | file over 250 lines | blocked | blocked | size/file big.py: 260 lines, limit 250. Split by responsibility, not by cutting the file in half. |
| pass | file under 250 lines | allowed | allowed |  |
| pass | plain comment | blocked | blocked | comments/plain c.ts:2: 1 comment line(s), limit 0. Delete them, or keep a WHY: line for what the code cannot s |
| pass | WHY: comment | allowed | allowed |  |
| pass | lint suppression with a directive | allowed | allowed |  |
| pass | focused test | blocked | blocked | tests/focused tests/a.test.ts:1: a focused test hides every other test. Remove the focus. |
| pass | skipped test | blocked | blocked | tests/skipped tests/test_a.py:1: 1 skipped test(s), limit 0. Fix the cause; never skip a test to make a check  |
| pass | ordinary test | allowed | allowed |  |
