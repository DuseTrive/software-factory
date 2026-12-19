---
name: mean
description: Teaches the factory how the owner writes. Reads every message for what they meant (spelling, wrong words, grammar), shows "Read as: ..." when the reading matters, and keeps a private list of their patterns on this device. Use when the owner says "I meant", corrects how you read them, or types /factory:mean show or add.
argument-hint: "[show | add <typed> => <meant>]"
model: haiku
---

# mean: read what I meant

A hook adds a short reading guide to every message the owner sends. The guide holds the owner's own patterns. They live in `~/.claude/skills/what-i-mean/patterns.md` on this device only: never in a repository, never in `learnings/`, never in a pull request.

## Commands

- `/factory:mean show`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/mean.mjs" show` and print the list.
- `/factory:mean add <typed> => <meant>`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/mean.mjs" add "<typed>" "<meant>"`. Pass the two parts as separate arguments, never in one shell string.
- With no argument: say how many patterns are saved and how to add one.

## Task requests get a sharper reading

For a message of ten words or more that asks for work, the hook also asks for up to three short lines after "Read as": **Sharper** (target, proof, out of scope), **Words** (expert terms, only when the wording is loose) and **Deeper** (what a top professional would add). These are the factory's own version of pstack's `sharpen` and `reframe`, which only the owner can start by typing them; if pstack is installed, mention them once on a large request. Turn the extra lines off with the environment variable `FACTORY_MEAN_SHARPEN=0`.

## When to save a pattern

- The owner says "I meant X" or "no, X": save the word or phrase they typed and what they meant.
- Only plain words are saved: letters, digits, spaces and hyphens, at most 40 characters each, no quotes or symbols. Anything else is refused, so do not try to save it.
- A word they type the same wrong way again: save it once. Save words and short phrases, not whole sentences, and never anything about their project, people or secrets.

## How to read a message

1. Read for intent first. A misspelled name or command is the one it is closest to in this project or conversation.
2. If your reading differs in a way that matters, begin with `Read as: <one line>`. If it is a hard-to-undo action (delete, push, merge, install, spend, send), ask before acting.
3. Never correct the owner's spelling back at them. Never change the meaning of a locked decision, a rule or an approval: an unclear approval is not an approval.
