---
description: Run Workflow 2 — Strictly Read-Only Pre-Launch Risk & Security Triage Report for a client's repository (EN or ES).
---

Use the `lead-architect` agent to run **Workflow 2: Pre-Launch Risk & Security Triage (Read-Only)**.

Input provided by user:
$ARGUMENTS

Instructions:
1. NEVER modify any file in the client's repository.
2. First run the zero-token deterministic scanner:
   `node .claude/scripts/triage_scan.mjs --dir="<target-repo>" --out="./deliverables/<project-slug>/triage-report.json"`
3. Dispatch `risk-security-reviewer` on `triage-report.json` + flagged files only.
4. Dispatch `client-report-gate` to verify every finding has exact `file:line` evidence.
5. Generate the branded HTML/PDF client report via `generate_client_report.mjs --mode=triage`.
