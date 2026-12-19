---
id: 2026-12-19-partial-check-is-not-the-check
title: A per-file check must not replace the whole-project check
date: 2026-12-19
tags: [stack:any, area:verify, area:lint, phase:build]
---
Problem: agents run the fast per-file lint, see green, and finish. Checks that only make sense across the project (type checking, dependency rules) never ran, so new files break the full run later.
Fix: the per-file check is feedback while editing only. The gate that decides "done" always runs the whole-project check.
Enforced by: hook (the stop gate runs the project's verify command, not the per-file one).
