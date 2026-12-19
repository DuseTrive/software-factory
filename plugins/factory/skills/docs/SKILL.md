---
name: docs
description: Writes documents for people and draws diagrams on request - a solution proposal, design document, decision record, runbook or handover, and flowcharts, workflow charts, sequence, state and architecture diagrams. Use at any stage when the user asks for a document, a proposal, a write-up, a chart or a diagram for humans to read.
argument-hint: "[what to write or draw, and who will read it]"
model: sonnet
---

# Documents and diagrams for people

Agents read `docs/factory/`. People read what this skill writes. It never changes a locked file: documents go in `docs/` outside `docs/factory/`, or where the owner says.

## 1. Pin down the ask

Ask only what is missing, one question at a time:
- Who reads it, and what should they do afterwards (approve, choose, follow steps, understand)?
- Which kind (table below), and how long. Default: as short as does the job.
- Format: Markdown by default. Word, PDF or slides only when asked.

## 2. Gather facts, never invent them

Sources, in order: what the owner said, `docs/factory/` (brief, stack, flows, security, testing), `docs/map/PROJECT_MAP.md`, then the code. Every number, name and claim comes from one of them. Anything you cannot source goes under "Open questions" with the assumption made, never into the text as fact.

## 3. Write it

| Kind | Sections, in this order |
| --- | --- |
| Solution proposal | Summary (5 lines: problem, proposal, cost, risk, the decision wanted) · Problem, with a real example · Options considered (at least two plus "do nothing"), each with cost, risk and what it is best at · Recommendation and why · How it works (one diagram) · Plan and milestones · Risks and how each is handled · Open questions |
| Design document | Context · Goals and non-goals · Design (diagrams) · Alternatives rejected and why · Security and data · Testing · Rollout and rollback |
| Decision record | Context · Decision · Consequences · Status and date |
| Runbook | When to use it · Before you start · Numbered steps, one action each, with the expected result · If it fails · Rollback |
| Handover | What it is · How to run and check it · Where things live · Known problems · Who to ask |

Plain words, short sentences, the reader's own terms. Each section starts with its point. Start with `Status: draft`; the owner sets it to approved.

## 4. Diagrams

Default: Mermaid in a fenced `mermaid` block inside the Markdown. GitHub and most editors draw it with nothing installed, and it stays diffable text.

| Need | Mermaid type |
| --- | --- |
| Workflow or process, with decisions | `flowchart TD` |
| Systems or people calling each other over time | `sequenceDiagram` |
| Something moving through states (a ticket, a device, an order) | `stateDiagram-v2` |
| Architecture: parts, layers, boundaries | `flowchart LR` with one `subgraph` per layer or trust zone |
| Plan over time | `gantt` |
| Data and how it relates | `erDiagram` |

Rules:
- One idea per diagram, at most about 15 boxes. Split a bigger one, or draw an overview plus one per part.
- A flow diagram follows `03-flows.md` exactly: same steps, same order, same numbers, every branch and failure path. If the diagram and the document disagree, the document wins; report it.
- Labels are plain words. Quote labels with punctuation: `A["Check stock (warehouse)"]`. Decisions are diamonds with the condition as a question and labelled edges (`-->|yes|`).
- Put a one-line caption under each diagram saying what it shows.
- Check the syntax before handing it over: if `mmdc` is on the PATH, render each block to a scratch file; otherwise keep to the basic syntax above and re-read each line.

## 5. Better tools, when installed

Use `${CLAUDE_PLUGIN_ROOT}/references/skill-routing.md`, section "Documents and diagrams": a co-authoring skill for proposals and specs, Word or PDF output, editable Excalidraw or draw.io diagrams, PNG, SVG or PDF export. Installing or downloading one (including `npx @mermaid-js/mermaid-cli`, which fetches a browser) is the owner's call: ask first, and scan before install (routing page, "Supply chain").

## 6. Hand over

Show the owner the document. Say in one line where it is and what is still open. Do not send it, post it or publish it anywhere outside the repository without the owner's yes. Nothing from it goes to `/factory:learn`.
