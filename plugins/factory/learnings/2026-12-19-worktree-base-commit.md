---
id: 2026-12-19-worktree-base-commit
title: Tell each subagent its base commit and make it check
date: 2026-12-19
tags: [stack:any, setup:worktrees, area:agents, phase:build]
---
Problem: a subagent's worktree can start at an older commit than the branch it was spawned from, so it builds on stale code and has to be reset by hand.
Fix: the orchestrator passes the base commit in every brief. The agent's first step is to compare `git log -1` with it and stop if it is behind.
Enforced by: structure (the agent files take a base commit and check it first).
