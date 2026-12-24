---
name: watch
description: Keeps track of the agents the orchestrator started, flags the ones that are idle, over their time, or stuck after restarts, and records stops and restarts. Use when running a swarm or several build agents, or when the owner asks "is anything stuck", "what are the agents doing".
argument-hint: "[status | register | beat | done | killed | restarted]"
model: haiku
---

# watch: agents that are stuck or finished

The ledger is `.wrapup/agents.json`, kept by `node "${CLAUDE_PLUGIN_ROOT}/scripts/watch.mjs" <command> --project .`. It decides nothing about the work; it only says what to do with each agent.

- When you start an agent: `watch.mjs register <name> "<task>" --worktree <dir>`.
- When it reports progress: `watch.mjs beat <name>`. Commits and changed files in its worktree also count as life.
- Check: `watch.mjs status`. Verdicts:
  - `ok`: leave it.
  - `idle` (nothing for 15 minutes) or `overrun` (60 minutes since its start): stop it with TaskStop, run `watch.mjs killed <name>`, start a fresh agent on the same task, then `watch.mjs restarted <name>`.
  - `unknown` (no beat for 15 minutes, and git could not read its worktree): look at the agent yourself before stopping it. `overrun` still applies after 60 minutes.
  - `escalate` (already restarted twice): stop it and tell the owner what it was doing. Do not restart it a third time.
  - `done` / `killed`: nothing to do.
- When an agent finishes and is merged-ready: `watch.mjs done <name>`.

Rules: stop only agents you started yourself, by their task id. Never stop the owner's other sessions. The limits (15, 60, 2) are the defaults in the script; change them there, not in a guard.
