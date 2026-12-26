# Turning the guardrails into checks for the chosen stack

The factory's own guard is language-neutral and needs only Node: locked files, file size, comment lines, the project map, corrections. Everything else is enforced by the chosen stack's own tools. This page says what to set up; it does not say which tool. Pick the tool the stack's community uses today and confirm its rule names in its current documentation. Never write a rule name from memory into a config.

## The table to fill in (`docs/factory/05-guardrails.md`)

One row per rule. "Enforced by" is one of: `guard` (the factory's check), `lint:<rule id>`, `type`, `test:<path>`, `hook:<name>`, `ci:<job>`, `review` (no tool; the reviewer checks it), with the exact id.

| Rule | Why | Enforced by | Proven in SELFTEST |
| --- | --- | --- | --- |
| File at most N lines | Review agents stay accurate | guard `size/file` | yes |
| Function at most N lines | Same | lint: the stack's function-length rule | |
| No comments except WHY: | Fewer tokens; code says what, WHY says why | guard `comments/plain` (line comments) plus the stack's linter for block and doc comments where wanted | |
| Layers and dependency direction | Flows stay where they belong | The stack's import or dependency rule; `review` if none exists | |
| No outside calls outside the adapter layer | One place to fake, one place to secure | lint or dependency rule | |
| No query built by joining strings | Injection | lint, or a query API that cannot do it | |
| Config and secrets read in one place | No stray secrets | lint, or `review` | |
| No swallowed errors | Failures stay visible | lint | |
| Unsafe escape hatches counted | Casts, suppressions, unsafe blocks, dynamic eval | lint with a baseline that only goes down | |
| Every suppression names its rule and a reason | A bare disable hides the next problem too | lint: the linter's "require description" and "no unused disable" rules; no file-level or blanket disables; the stack's strict "expect an error" form over plain "ignore" | |
| Flow tests exist and pass | The flows are the contract | `test:` the locked flow test folder | |
| Formatter is the only style | No style debate | The stack's formatter in check mode | |
| Dependencies audited | Supply chain | The ecosystem's audit command in CI | |
| No secrets committed | | Secret scanner in pre-commit and CI | |

Add the project's own hard rules from `03-flows.md` and `04-security.md` as rows. A rule with `review` in every project is a candidate for a custom lint rule later.

## What goes in `.factory/config.json`

- `source`: globs for the code the size and comment checks cover. Include tests; they follow the same limits.
- `exclude`: generated code, vendored code, lock files, migrations if they are generated.
- `protected`: the locked flow test folder, the linter and formatter configs, the type-check config, the test runner config, the build config, dependency-rule config. Anything an agent could weaken to make a check pass.
- `protectedJsonKeys`: when the build scripts live inside a manifest that also changes for normal reasons, lock only that key, as `file#key`.
- `commands.fileCheck`: the stack's fastest check of one file, with `{file}` where the path goes. It runs after every edit, so it must finish in a few seconds. Leave it null if the stack has no fast single-file check.
  `{dir}` is the file's folder (`.` at the root) and `{crate}` the package name from the nearest `Cargo.toml` above the file; with no crate found, that file is not checked.
- `commands.verifyFast`: under about a minute: type check or compile, lint, flow tests.
- `commands.verify`: everything: format check, lint, type check, all tests, dependency rule, audit.
- Write commands as argument arrays, not shell strings, so paths with spaces work on every OS.
- `comments.allow`: regular expressions for comment lines the stack needs (documentation comments that tools read, comment-based help, licence headers).
- `privateTerms`: names that must never leave this project: the project and product names, organisations, people, outside systems, hostnames. `/factory:learn` refuses any lesson that contains one.

## Brownfield

Run `node .factory/guard/checks.mjs --baseline` once at lock (the owner runs it). Existing oversized files and comments are frozen at today's count; counts may only go down. Do the same with the stack's linter if it supports a baseline. Never refactor the whole codebase on day one.

If the owner wants the old comments gone, do it as its own change after the lock: a `chore/remove-comments` branch that removes every comment the rule does not allow, moves anything worth keeping into a `WHY:` line or `docs/map/purposes.json`, changes no code, and reports the counts before and after. Then the owner lowers the baseline.

## Mixed stacks

One row per rule per language. `commands.verify` runs each language's checks in turn; use a small script in the repo (and lock it) rather than a long command line.

## When the stack has no tool for a rule

Say so in the table with `review`, and write what the reviewer checks. Do not pretend a rule is enforced.
