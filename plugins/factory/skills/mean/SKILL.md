---
name: mean
description: Teaches the factory how the owner writes. Reads every message for what they meant (spelling, wrong words, grammar), shows "Read as: ..." when the reading matters, and keeps a private list of their patterns on this device. Use when the owner says "I meant", corrects how you read them, or types /factory:mean show or add.
argument-hint: "[show | add <typed> => <meant> | reframe <text> | sharpen <text> | reply]"
model: haiku
---

# mean: read what I meant

A hook adds a short reading guide to every message the owner sends. The guide holds the owner's own patterns. They live in `~/.claude/skills/what-i-mean/patterns.md` on this device only: never in a repository, never in `learnings/`, never in a pull request.

## Commands

- `/factory:mean show`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/mean.mjs" show` and print the list.
- `/factory:mean add <typed> => <meant>`: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/mean.mjs" add "<typed>" "<meant>"`. Pass the two parts as separate arguments, never in one shell string.
- `/factory:mean reframe <text>`: sub-skill 1, the words. Name the field and the expert terms for what the owner describes (8 to 12, one line each), borrow a term from a neighbouring field, then rewrite their text with those terms. Show both versions; the owner picks.
- `/factory:mean sharpen <text>`: sub-skill 2, the target. Make the ask deeper, not bigger: the measurable target, what proves it, what is out of scope, what would make it a failure. Then rewrite the ask in at most five lines. Never add scope the owner did not ask for.
- `/factory:mean reply`: sub-skill 3, the answer. Check the last reply you gave against the rules below and send it again fixed.
- With no argument: say how many patterns are saved and how to add one.

## Task requests get a sharper reading

For a message of ten words or more that asks for work, the hook also asks for up to three short lines after "Read as": **Sharper** (target, proof, out of scope), **Words** (expert terms, only when the wording is loose) and **Deeper** (what a top professional would add). These are the factory's own version of pstack's `sharpen` and `reframe`, which only the owner can start by typing them; if pstack is installed, mention them once on a large request. Turn the extra lines off with the environment variable `FACTORY_MEAN_SHARPEN=0`.

## Sub-skills run by themselves

The factory skills run these without being asked: **reframe** and **sharpen** when a request in `/factory:discover` or `/factory:change` is large or loose, and **reply** before any final answer. They are the factory's own versions. pstack's `reframe` and `sharpen` can only be typed by the owner; when pstack is installed, mention them once and carry on with these.

Reply rules (what the owner gets back): the answer or result comes first; plain words, and a term of art gets one short definition the first time; one clear next step or one question, never a list of options without a recommendation; say what was not done or not checked; no filler, no repeating the question back.

## When to save a pattern

- The owner says "I meant X" or "no, X": save the word or phrase they typed and what they meant.
- Only plain words are saved: letters, digits, spaces and hyphens, at most 40 characters each, no quotes or symbols. Anything else is refused, so do not try to save it.
- A word they type the same wrong way again: save it once. Save words and short phrases, not whole sentences, and never anything about their project, people or secrets.

## How to read a message

1. Read for intent first. A misspelled name or command is the one it is closest to in this project or conversation.
2. If your reading differs in a way that matters, begin with `Read as: <one line>`. If it is a hard-to-undo action (delete, push, merge, install, spend, send), ask before acting.
3. Never correct the owner's spelling back at them. Never change the meaning of a locked decision, a rule or an approval: an unclear approval is not an approval.
