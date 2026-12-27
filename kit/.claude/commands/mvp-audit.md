---
description: Run a strict 1-pass Deterministic MVP Audit with P0–P3 cutoff (zero infinite loops, zero Jenga refactors, strictly read-only).
---

Use the `lead-architect` agent to run a **1-Pass Deterministic MVP Audit** following `.claude/protocols/DETERMINISTIC_AUDIT_CUTOFF.md`.

Input provided by user:
$ARGUMENTS

Instructions:
1. Read `.claude/protocols/DETERMINISTIC_AUDIT_CUTOFF.md` (and only the last 30 lines of `AUDIT_MEMORY.md` if present).
2. NEVER modify client application code or `AUDIT_MEMORY.md` without explicit confirmation.
3. Run deterministic checks first (`node .claude/scripts/triage_scan.mjs --dir="<target-repo>"`, plus inspect build/typecheck/test outputs if available).
4. Dispatch `risk-security-reviewer` (1 pass max; P0 & P1 only with exact `file:line`, P2 read-only 1-line backlog, P3 ignored) -> `client-report-gate` (binary `CUMPLE`/`NO CUMPLE`).
5. Return strictly using the **6-section Fixed Output Script** from `DETERMINISTIC_AUDIT_CUTOFF.md` and STOP immediately if `APROBADO PARA MVP (GO)` (`0 FAIL`, `0 P0`, `0 P1`).
