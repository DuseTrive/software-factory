---
id: 2026-12-19-spawn-without-shell
title: Hooks and checks spawn programs without a shell
date: 2026-12-19
tags: [stack:any, os:windows, area:hooks, phase:lock]
---
Problem: a git hook or check that runs a program through a shell breaks when the program's path has a space, which is normal on Windows. Agents then work around it instead of reporting it.
Fix: spawn programs directly with an argument list. Keep a shell only for package-manager wrappers that are batch files, and only with fixed arguments.
Enforced by: structure (the guard's runner takes argument lists).
