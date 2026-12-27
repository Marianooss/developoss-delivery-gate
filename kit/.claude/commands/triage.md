---
description: Run Workflow 2 — Strictly Read-Only Pre-Launch Risk & Security Triage Report for a client's repository (EN or ES).
---

Use the `lead-architect` agent to run **Workflow 2: Pre-Launch Risk & Security Triage (Read-Only)**.

Input provided by user:
$ARGUMENTS

Instructions:
1. Follow `.claude/protocols/DETERMINISTIC_AUDIT_CUTOFF.md` (1 pass max per version, binary `CUMPLE`/`NO CUMPLE`, P0/P1 block MVP with minimal fix only, P2 read-only backlog, P3 ignored).
2. NEVER modify any file in the client's repository or `AUDIT_MEMORY.md`.
3. First run the zero-token deterministic scanner:
   `node .claude/scripts/triage_scan.mjs --dir="<target-repo>" --out="./deliverables/<project-slug>/triage-report.json"`
4. Dispatch `risk-security-reviewer` on `triage-report.json` + flagged files only (strictly P0/P1 evidence + 1-line P2 backlog).
5. Dispatch `client-report-gate` to enforce the 6-section Fixed Response Script and binary cutoff (`APROBADO PARA MVP (GO)` stops immediately).
6. Generate the branded HTML/PDF client report via `generate_client_report.mjs --mode=triage`.
