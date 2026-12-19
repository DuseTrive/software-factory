# How to choose the stack

No language or framework is assumed. The stack is an output of the brief, not an input. A technology is "fixed" only when the owner said so in the brief's Constraints; everything else is open.

## Step 1: what the project needs

Derive from `01-brief.md`, one line each. Mark each as hard (must) or soft (prefer).

- Shape: CLI, script, library, web app, API, desktop app, mobile app, automation flow, data pipeline, infrastructure, firmware, mixed.
- Where it runs: operating systems, cloud or on-premises, who hosts it, what is already paid for.
- What it talks to: each outside system, its API style, whether an official client library exists and in which languages.
- Data: what is stored, how sensitive, how long, where it may live.
- Load and speed: users, requests, data size, latency that matters.
- People: who maintains it after this build, and what they already know. A stack the maintainers cannot read is a cost, however good it is.
- Rules: compliance, licence limits, approved-technology lists, procurement.
- Lifetime: throwaway, months, years.

## Step 2: candidates

At least three, and they must differ in kind, not only in brand:
1. The boring default for this shape of project.
2. The one the maintainers already know best.
3. The one that fits the outside systems best (the best official client libraries, the native platform).

For an existing codebase, the current stack is candidate 1. Switching needs evidence that the current stack cannot meet a hard need; "newer" and "nicer" are not evidence.

"No code" is a candidate when it fits: a configuration, a managed service, a low-code flow. So is a mix, when each part has a reason.

## Step 3: score

Score each candidate 0 to 3 on each line, with one sentence of evidence. A candidate that fails a hard need is out, whatever its total.

| Criterion | What earns a 3 |
| --- | --- |
| Meets every hard need | No workaround needed |
| Fit with outside systems | Official, maintained client libraries; first-class auth support |
| Maintainers can own it | They have shipped in it before |
| Safety by default | Memory safety, typed boundaries, safe defaults for the risky parts of this project (queries, templating, deserialising, shell calls) |
| Works well with agents | Static types or strict checks that catch mistakes without running the program; a fast check for one file; a deterministic test runner; easy fakes for outside systems; linters that can enforce file size, function size and dependency direction |
| Tooling maturity | Formatter, linter, test runner, dependency audit and secret scan all exist and are maintained |
| Supply chain | Few dependencies needed; lock file; audit tool; active security response |
| Hosting and cost | Runs on what is already there; known monthly cost |
| Lifetime | Supported for the project's lifetime; clear upgrade path |

## Step 4: check the facts today

Do not trust memory for anything that changes. For the top two candidates, look up and write down with the date:
- Current stable version and its support end date, for the language runtime and each main framework.
- Licence of each main dependency.
- Known serious vulnerabilities in the versions chosen.
- Whether the client libraries for the outside systems are still maintained.

## Step 5: try to break the choice

Before the owner sees it, argue against the leading candidate: where it will hurt in six months, what it cannot do, what the second-place candidate does better. Use the adversarial skill in `skill-routing.md` when it is installed. If the argument wins, change the recommendation.

## Step 6: record

`02-stack.md` holds: needs table, candidates and scores, the choice and why in five lines or fewer, what was rejected and why, exact pinned versions, the commands (install, build, format, lint, check one file, test, flow tests, dependency audit), the layers and which may call which, how outside systems are faked in tests, and what would make this choice wrong later.

## What locking means

After the lock, adding a language, framework, dependency, service or build tool is a change request. Version bumps inside the chosen stack for security fixes are not, but they go through a pull request like any change.
