---
id: 2026-12-19-fake-errors-carry-status
title: Fake failures must have the same shape as real ones
date: 2026-12-19
tags: [stack:any, area:testing, area:flows, phase:build]
---
Problem: flow tests raised plain errors for an outside system's failures. Real failures carry a status code, so the not-found and unauthorised cases exercised the wrong branch and passed anyway.
Fix: one shared helper builds fake failures with the same fields the real client produces. Tests for each failure case use it.
Enforced by: test (the shared failure helper; a flow test per failure code).
