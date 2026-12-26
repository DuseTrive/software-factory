# Which outside skill does which job

The factory does not copy other people's skills. It calls them when they are installed and falls back to its own steps when they are not. Check the session's skill list first; never guess that one is installed.

How to call one:
1. If it is in the skill list and can be started by the model, start it with the Skill tool.
2. If the Skill tool refuses because the skill is user-only, stop and ask the owner to type the command. Give them the exact command and the text to paste after it. Wait for the result.
3. If it is not installed, use the fallback in the last column and say in one line which skill would have done it better.

Names differ by install. pstack in Claude Code is `/pstack:<skill>`. gstack is `/<skill>` or `/gstack-<skill>` depending on how it was set up. Use the name the skill list shows.

## Which skills run by themselves

Checked 2026-12-19 against each skill's own `disable-model-invocation` flag (pstack 21fd23b, gstack v1.113.1.0). That check covers only those versions: the newer pins in `tools.json` (pstack 3f7f415, gstack v1.114.1.0) have not been checked yet.

**pstack: nothing runs by itself.** Every pstack skill except `setup-pstack` is user-typed only, and `setup-pstack` is never run by the factory. The Skill tool refuses them, so the factory uses the fallback column and asks the owner to type the command when it matters. Only two pstack agents can be started by the factory: `poteto-agent` (a delegated task, only inside `/poteto-mode`) and `comment-sicko` (comment cleanup, on a branch).

pstack skills worth asking the owner to type: `reframe`, `sharpen`, `in-your-own-words` (discover); `architect`, `interrogate`, `statechart` (decide); `tdd`, `blast-radius`, `correct`, `reflect` (build); `how`, `why`, `teach` (understanding a repo). The `principle-*` skills are reading, not commands.

**gstack: these can run by themselves.**

| Runs | Skills | When |
| --- | --- | --- |
| Automatically (read-only advice or report) | `office-hours`, `plan-ceo-review`, `plan-eng-review`, `plan-design-review` (UI only), `plan-devex-review`, `design-consultation` (UI only), `qa-only`, `cso`, `review`, `health`, `retro`, `benchmark`, `devex-review`, `context-save`, `context-restore` | discover, decide, review and the test gates |
| Automatically, for documents | `diagram`, `make-pdf`, `document-generate` | `/factory:docs` |
| After the owner says yes (they change files) | `investigate`, `qa`, `design-review`, `design-shotgun`, `design-html`, `autoplan`, `document-release`, `spec` | build, on a feature branch |
| Never by the factory | `ship`, `land-and-deploy`, `canary`, `setup-deploy` (push, merge, deploy), `setup-browser-cookies`, `pair-agent`, `codex`, `setup-gbrain`, `sync-gbrain`, `gstack-upgrade` (credentials, outside models, installs), `freeze`, `guard`, `careful`, `unfreeze` (they change what the session may edit) | the owner types them |

The rules in `CLAUDE.md` still win: no merge into main without the owner's consent, no push to main, no force, no outside action without the owner.

## Discover (explain the project)

| Job | First choice | Also useful | Fallback when missing |
| --- | --- | --- | --- |
| Find the right words for the idea | pstack `reframe` | | List 8 to 12 expert terms that would change what gets built, one line each, and what an expert would do that was not asked for. Rewrite the request with them |
| Make the ask deeper, not bigger | pstack `sharpen` | | Ask: what is the measurable target, what proves it, what is out of scope, what would make this a failure |
| Pressure-test the product | gstack `office-hours` | gstack `plan-ceo-review` | Six questions: who has the pain, a specific recent example, what they do today, the narrowest version worth using, what happens if it is never built, what would make it ten times better |
| Restate before building | pstack `in-your-own-words` | | Restate goal, users, done checks and limits in at most 15 lines; the owner corrects it |
| Understand an existing repo | pstack `how`, `why` | | Read manifests, CI, README and the last 30 commits; trace one flow end to end |

## Decide (stack, flows, security)

| Job | First choice | Also useful | Fallback when missing |
| --- | --- | --- | --- |
| Shape interfaces and boundaries | pstack `architect` | gstack `plan-eng-review` | Draw the layers, what each may call, and the data that crosses each boundary |
| Attack the design | pstack `interrogate` | gstack `plan-eng-review` | List failure modes, races and edge cases per flow; each gets a test or a written reason it cannot happen |
| Flow as a state machine | pstack `statechart` | | Table per flow: state, event, next state, write to outside systems |
| UI and design review | gstack `plan-design-review` | gstack `design-consultation` | Only when the project has a UI: screens per flow step, empty and error states |
| Threat model | Cloudflare `security-audit` ("write a threat model file for this repository") | gstack `cso` | STRIDE per trust boundary: who is the lower-trust actor, what boundary, what result |
| Developer experience | gstack `plan-devex-review` | | One-command setup, one-command verify, time to first green run |

## UI (any screen, pop-up, card or layout)

The owner approves a sample before any UI code (`CLAUDE.md` section 10). These help make and check the sample. None is installed unless the project has a UI; `/factory:init` scans a tool before installing it.

| Job | First choice | Also useful | Fallback when missing |
| --- | --- | --- | --- |
| Visual direction, type, colour, no template look | Anthropic `frontend-design` (in `tools.json`, pinned, text only) | gstack `design-consultation`, `design-shotgun` | Write the sample with the project's tokens only; one page, plain HTML, no outside files |
| Check a build against web guidelines | Vercel `web-design-guidelines` (Vercel, text only, tags are commit-style, licence not stated: read it before use) | gstack `design-review` | Walk the screen against a short list: contrast, focus order, empty and error states, 390px width |
| Components on shadcn | shadcn official `skills/shadcn` (shadcn-ui, tagged, runs only the shadcn CLI) | | Only for shadcn projects |
| Accessibility audit | Automated checker plus a keyboard-only walk (`testing-strategy.md`) | AccessLint skills (small, unverified) | The walk alone |

The owner is happy with all of these for a UI project; each is in `tools.json` (tier optional, `when: ui`) so `/factory:init` scans and pins it: `frontend-design`, `web-design-guidelines`, `shadcn`, `ui-ux-pro-max` (its scripts reach outside image services: read them before use) and gstack's design skills (one downloads an engine binary at run time, with a hash check). Scan results decide, not star counts.

Not in the manifest, because each needs a look first: the Playwright design-review skills by individuals and AccessLint's skills. A star count is not trust: pin a tag or commit, scan, read what its scripts reach.

## Build and review

| Job | First choice | Also useful | Fallback when missing |
| --- | --- | --- | --- |
| Run a non-trivial task | pstack `poteto-mode` | gstack `autoplan` | The loop in `/factory:build` |
| Tests first | pstack `tdd` | | `test-writer` agent |
| What a change can break | pstack `blast-radius` | | Search callers of every changed symbol before editing |
| Repeated mistake | pstack `correct`, `reflect` | | Row in `CORRECTIONS.md` → rule, test or structure change |
| Review a branch | gstack `review` | pstack `interrogate` | `reviewer` agent |
| Security review of a change | Cloudflare `security-audit` ("security review of this branch against main") | Claude Code `/security-review`, gstack `cso` | `reviewer` agent against `04-security.md` |
| Full security audit before a release | Cloudflare `security-audit` ("security audit this codebase") | gstack `cso` | None good enough: say so and ask the owner |
| QA in a browser | gstack `qa`, `qa-only` | | Only when the project has a UI |
| Root-cause a bug | gstack `investigate` | pstack `why` | Reproduce, bisect, fix the cause, add the failing test |

## Test gates

| Job | First choice | Also useful | Fallback when missing |
| --- | --- | --- | --- |
| QA walk of a running app | gstack `qa-only` (report only), then `qa` to fix | | Walk each flow by hand in a browser, one screenshot per step |
| Monkey testing | The project's seeded monkey step | gremlins.js, a Playwright random-action script | Required for any UI at merge; there is no fallback that skips it |
| Pentest of a local instance | `pentester` agent | Cloudflare `security-audit` with a sandbox, gstack `cso` | The agent's method is the fallback |
| Disprove findings | `refuter` agent | Cloudflare `security-audit` verification phase | None: every finding is checked |

The reasons and the gate table are in `testing-strategy.md`.

## Documents and diagrams

| Job | First choice | Also useful | Fallback when missing |
| --- | --- | --- | --- |
| Proposal, spec or decision document | Anthropic `doc-coauthoring` | | The kinds and sections in `/factory:docs` |
| Word or PDF output | Anthropic `docx`, `pdf` | gstack `make-pdf` (Markdown to PDF) | Markdown; say which skill would produce the file |
| Flowchart or workflow chart, editable | gstack `diagram` (Mermaid or plain English to `.excalidraw` plus SVG and PNG) | | Mermaid in Markdown |
| Architecture diagram, editable | draw.io skill (`Agents365-ai/drawio-skill`) | gstack `diagram` | Mermaid `flowchart` with subgraphs |
| PNG, SVG or PDF of a Mermaid diagram | `mmdc` if on the PATH | `npx @mermaid-js/mermaid-cli` (downloads a browser: ask first) | Leave it as Mermaid; GitHub draws it |
| Documentation of existing code | gstack `document-generate` | | `/factory:docs` handover kind, from the project map |

Needs: Anthropic's `docx` and `pdf` use Python and Node libraries; gstack `diagram` needs bun and gstack's browser; the draw.io skill needs the draw.io desktop app.

## Supply chain: scan before you install

Every third-party skill, plugin or MCP server is scanned before it is installed, including the ones on this page and their updates.

- Tool: NVIDIA SkillSpector (`skillspector scan <dir | SKILL.md | git URL | zip>`; add `--no-llm` for a static-only scan, `--recursive` for a folder of skills, `--format json --output <file>` for a record).
- A static-only scan is weaker than a full one. Say which was run.
- A scanner cannot prove a skill is safe. The owner still reads what a skill's scripts do before approving it. A finding of high severity, or anything that reads credentials or sends data out, means do not install without the owner's written yes.
- Record each approved tool in `docs/factory/05-guardrails.md` under "Supply chain": name, source, version or commit, scan date, scan mode, result.

## Cost: keep token use down

- Tool: Microsoft TokenEconomizer (plugin `tokeneconomizer`; `/tokeneconomizer:status`, `/tokeneconomizer:toolprune refresh-catalog`). It learns per repository from finished sessions: prunes unused tools, guards against loops, and can add small repo facts once they repeat.
- It writes tool denials to `.claude/settings.local.json`, which is not a locked file. If a factory step suddenly cannot use a tool, check that file before anything else.
- Its repo facts are suggestions. They never override `docs/factory/` or CLAUDE.md.
- The factory's own savings do not depend on it: the project map, the progress file, the checkpoint every N tool calls, 150-word subagent reports, and no comments.

## Check what is installed

Ask the owner to run these in a terminal when the skill list is unclear:

    claude plugin list
    ls ~/.claude/skills

To install what is missing, run `/factory:init`: it checks everything, then fetches each tool at the pin in `references/tools.json`, scans it, and installs it only after the owner says yes, for this worktree, this project or this device. The pins are checked weekly against the latest releases. Mermaid CLI (`@mermaid-js/mermaid-cli`) is not pinned there: it is optional and fetches a browser.
