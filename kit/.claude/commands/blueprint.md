---
description: Run Workflow 1 — Turn a founder's app/SaaS idea into a Dev-Ready Architecture & Specification Package (EN or ES).
---

Use the `lead-architect` agent to run **Workflow 1: Dev-Ready Architecture & Spec Blueprint**.

Input provided by user:
$ARGUMENTS

Instructions:
1. Confirm target language (`EN` or `ES`) and output folder (default: `./deliverables/<project-slug>/`).
2. If core inputs (target users, core problem, monetization/budget constraints) are missing, ask up to 4 concise clarifying questions before dispatching subagents.
3. Run `product-spec-architect` -> `system-data-architect` -> `client-report-gate`.
4. Do NOT write application source code. End with the exact `node .claude/scripts/generate_client_report.mjs --mode=blueprint ...` command to produce the branded HTML/PDF client deliverable.
