# Which model does which job

| Model | Does | Where it is set |
| --- | --- | --- |
| Haiku | Web lookups (versions, dates, licences, docs), small one-file edits, notes and lessons | agent `scout`; skills `learn`, `wrap-up` |
| Sonnet | Building: implementing, writing tests, running gates, docs, the lock steps | agents `implementer`, `test-writer`; skills `build`, `test`, `review`, `lock`, `docs` |
| Opus | Thinking and decisions: shaping the brief, approving or refusing a change, disproving a finding | agent `refuter`; skills `discover`, `change` |
| Fable | Thorough work, advice and planning: choosing the stack, flows and security rules, reviewing a branch, pentesting | agents `reviewer`, `pentester`; skill `decide` |

Agents: the model for each is the `models` block in `.factory/config.json`, written into `.claude/agents/` by `install.mjs`. To change one, edit the config and run the installer again (the agents are locked files, so this is an owner step). Skills: the `model:` line at the top of each `SKILL.md`; a plugin update changes them.

Values are `haiku`, `sonnet`, `opus`, `fable`, `inherit` or a full model id. The short names follow each family's newest release, so the factory needs no change when a model is updated.

`/factory:start`, `/factory:init` and the main session use whatever model the owner started with.
