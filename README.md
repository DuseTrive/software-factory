# Software factory

A [Claude Code](https://claude.com/claude-code) plugin that takes any project from a rough idea to locked, guarded, agent-built software.

No language or framework is assumed. The factory first gets the project explained properly, then chooses the technology from that, then locks the choices so agents cannot drift from them.

| Stage | Command | What happens |
| --- | --- | --- |
| 0. Init | `/factory:init` | For a new or existing project: checks every program, plugin and skill the factory uses, offers to install what is missing (each scanned first, at its pinned version) for this worktree, this project or this device, then starts stage 1 |
| 1. Discover | `/factory:discover` | Your rough words become an approved brief. No technology is named |
| 2. Decide | `/factory:decide` | Stack (at least three candidates, checked against today's facts), flows step by step, security rules, and a table mapping every rule to what enforces it |
| 3. Lock | `/factory:lock` | Hooks, agents, guard and project rules are installed, each guard is proven to block, and you write the lock |
| 4. Build | `/factory:build` | Tests first → implement → gate → independent review, in parallel on separate branches and worktrees. Nothing reaches your main branch without your consent |
| Gates | `/factory:test` | Task, PR, merge and release gates: property and fuzz tests, mutation testing, monkey testing, QA walk, dynamic scan and pentest. Repeats until no Critical, High or Medium finding is open |
| Review | `/factory:review` | Size and scope first, then dependencies, tests, correctness, flows and security. A second agent tries to disprove every finding |
| Any time | `/factory:docs` | Documents and diagrams for people: solution proposals, design docs, runbooks, workflow charts. Mermaid by default, so GitHub draws them with nothing installed |
| Any time | `/factory:progress` | How far the whole planned work is, as a percent. New features and requirements go into the plan first, so the percent drops and the history says why. Plan: `docs/progress/PLAN.md` |
| Any time | `/factory:overnight` | Work while you are away: decisions that are yours are parked, work is pushed on its own branches, and a short report waits for you in the morning |
| Any time | `/factory:wrap-up` | Save the handoff notes |
| Any time | `/factory:update` | A project set up earlier gets the current guard: shows what would change, you apply and relock in one terminal |
| Any time | `/factory:change` | Ask to change something locked. Only you can approve and relock |
| Any time | `/factory:learn` | Send a general lesson back to this repository, tagged, for future projects |
| Every message | `/factory:mean` | Reads what you meant despite spelling and grammar slips, shows "Read as: ..." when it matters, sharpens task requests, and keeps your patterns on this device only |
| Owner, terminal | `node .factory/guard/ship.mjs [pr]` | One command: shows what changed, asks you to type the PR number once, relocks and pushes the lock if needed, adds the approval labels, waits for every check, merges. `merge.mjs <pr>` does only the checks and the merge. Agents are blocked from both |

`/factory:start` tells you which stage a project is in and carries on from there.

## Install

    /plugin marketplace add DuseTrive/software-factory
    /plugin install factory@software-factory

Then run `/factory:init` in your project.

Needs Node 26 or newer (the latest LTS) and git. The guard has no other dependencies. A weekly check opens an issue here when a newer LTS ships or a pinned outside skill releases, so this line stays current.

## What gets locked, and how

After stage 3 an agent cannot edit: `.claude/settings.json`, `.claude/hooks/`, `.claude/agents/`, `.factory/`, `docs/factory/03-flows.md`, `04-security.md` and `05-guardrails.md`, `SELFTEST.md`, git hooks, CI workflows, the flow tests, and whatever else the project lists. `CLAUDE.md`, the brief, the stack and testing documents are not locked. To change a locked file, tell the agent to unlock: it runs `node .factory/guard/unlock.mjs`, you approve the prompt, the window stays open 30 minutes (at most 120) on your branch (never on main), and `ship.mjs` relocks when you merge.

- Edit and shell hooks block writes to those paths, work on a main branch, force pushes, hook bypasses and relocks. A pull request merge asks you first.
- `.factory/protected.lock` holds a hash of every locked file. The guard fails if one differs. Only you run the relock, in your own terminal.
- CI fails a pull request that touches a locked path unless it carries your approval label.
- Size (250 lines a file by default), comment (`WHY:` only) and project-map checks run in any language. Function size, layering and the rest are enforced by the chosen stack's own linter, set up in stage 3.
- For existing code, today's findings are frozen in a baseline that can only go down.

## Which model does what

Haiku for lookups and small edits, Sonnet for building, Opus for thinking and decisions, Fable for thorough work, advice and planning. The table, and where to change each, is `plugins/factory/references/models.md`.

## Outside skills it works with

The factory calls these when they are installed and uses its own fallback when they are not. It does not copy them. `/factory:init` offers to install the missing ones: it clones each at the pin in `plugins/factory/references/tools.json`, scans it with SkillSpector, shows you the findings and installs it only when you say yes.

| Tool | Used for |
| --- | --- |
| [pstack](https://github.com/cursor/plugins) (Lauren Tan) | `reframe` and `sharpen` to explain the project; `architect`, `interrogate`, `tdd`, `blast-radius` later |
| [gstack](https://github.com/garrytan/gstack) (Garry Tan) | `office-hours`, plan reviews, `review`, `qa`, `cso`; `diagram` and `make-pdf` for documents |
| [Cloudflare security-audit](https://github.com/cloudflare/security-audit-skill) | Threat model in stage 2, branch security review in stage 4, full audit before a release |
| [NVIDIA SkillSpector](https://github.com/NVIDIA/SkillSpector) | Scan every third-party skill, plugin or MCP server before it is installed |
| [Microsoft TokenEconomizer](https://github.com/microsoft/TokenEconomizer) | Keep token use down over long builds |
| [Anthropic skills](https://github.com/anthropics/skills) | `doc-coauthoring` for proposals and specs; `docx` and `pdf` for Word and PDF |
| [draw.io skill](https://github.com/Agents365-ai/drawio-skill) | Editable architecture diagrams, when draw.io desktop is installed |
| [Mermaid CLI](https://github.com/mermaid-js/mermaid-cli) | PNG, SVG or PDF export of diagrams, only when asked |

Scan each of them before you install it, including these.

## How it improves itself

`/factory:learn` writes a short lesson (problem, fix, what enforces it) into `plugins/factory/learnings/`, tagged by `stack:`, `setup:`, `area:`, `phase:` and `os:`, and opens a pull request here for you to merge. Later projects pull the lessons that match them:

    node plugins/factory/scripts/learnings.mjs find --any --tags stack:python,os:windows
    node plugins/factory/scripts/learnings.mjs tags

**Nothing from a project is ever copied here.** A lesson may not contain code, file contents, paths, names, addresses, IDs or anything about what the project is. A script checks each lesson against the project it came from and refuses it if it finds any of those; you also approve every lesson before it is sent. Treat that rule as absolute, whether this repository is private or public.

## Updating a project

Projects keep their own copy of the guard and hooks, so a plugin update never changes a locked project behind your back. To update one, run `/factory:update`: it shows what would change (`install.mjs --dry-run`), then gives you the commands that apply it and relock, to run in your own terminal.

## Limits to know about

- The hooks stop an agent working through Claude Code. They do not stop a person, or a program an agent writes and runs that edits files in ways the shell hook cannot see. The lock file and the CI check are the backstop for that: a changed locked file is always detected.
- The comment check sees line comments only. Block and documentation comments are the stack linter's job.
- A scanner cannot prove a skill is safe. Read what its scripts do.

## Wrap-up notes

The factory includes the wrap-up skill as `/factory:wrap-up` and uses `.wrapup/` (`STATE.md`, `DECISIONS.md`, `ISSUES.md`, `LOG.md`, `progress/`, `requests/`) as its memory. A session-start hook reloads the handoff and open issues. The standalone version lives at [DuseTrive/wrap-up](https://github.com/DuseTrive/wrap-up); if both are installed, a factory project's notes are printed twice at session start, which is harmless.

## Tests

    node --test "test/*.test.mjs"
    node scripts/freshness.mjs   # is the Node floor still the latest LTS, are pinned skills current?

MIT licensed.
