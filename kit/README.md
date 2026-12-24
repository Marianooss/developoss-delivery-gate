# DevelopOss Solutions Architect Kit (v2 Lean)

A lightweight, token-disciplined Claude Code kit built specifically for **Solutions Architects** delivering two high-trust client engagements without modifying production application code:

1. **Dev-Ready App Architecture & Specification Blueprint (`/blueprint`)** — Turns a founder's idea into a clear PRD, user flows, data model, stack trade-offs, cost estimate, and phased dev backlog.
2. **Pre-Launch Risk & Security Triage Report (`/triage`)** — Strictly **read-only** automated + architectural triage producing an executive HTML/PDF report and prioritized fix list for the client's developer.

## What's Inside (1 Edition · Zero Bloat)
- **5 lean agents** (`.claude/agents/`): `lead-architect`, `product-spec-architect`, `system-data-architect`, `risk-security-reviewer`, `client-report-gate` (Sonnet/Haiku tiering, strict `maxTurns`, compact handoffs).
- **2 slash commands** (`.claude/commands/`): `/blueprint` and `/triage`.
- **2 deterministic Claude Code hooks** (`.claude/hooks/`, $0 tokens): `pre_tool_guard.mjs` (blocks destructive commands & `.env` writes) and `stop_gate.mjs` (blocks empty or malformed deliverables).
- **2 standalone Node.js tools** (`scripts/`, $0 tokens, Windows/macOS/Linux):
  - `triage_scan.mjs` — Read-only scanner for Supabase RLS gaps, unprotected API mutations, hardcoded secrets, `.env.example` drift, and production mock leaks.
  - `generate_client_report.mjs` — Generates branded, print-to-PDF standalone HTML + Markdown client reports in **English (`--lang=en`)** or **Spanish (`--lang=es`)**, with optional `--logo` embedding.

## Quick Start (3 Commands)

```bash
# 1. Install into your working folder (non-destructive)
node install.mjs --target "/path/to/your/client-workspace" --dry-run
node install.mjs --target "/path/to/your/client-workspace"

# 2. Run a Zero-Token Read-Only Triage on a client repo
node .claude/scripts/triage_scan.mjs --dir "/path/to/client-repo" --out "./deliverables/acme/triage-report.json"

# 3. Export a branded Client HTML/PDF Report (EN or ES)
node .claude/scripts/generate_client_report.mjs \
  --mode=triage \
  --input="./deliverables/acme/triage-report.json" \
  --out-dir="./deliverables/acme/report" \
  --lang=en \
  --client="Acme Corp" \
  --project="Acme SaaS MVP" \
  --logo="/path/to/developosslogo.PNG"
```

Open the generated `.html` file in Chrome/Edge and press **Print → Save as PDF** for a clean executive deliverable.

## Want DevelopOss to Run It For You? (Done-For-You Services · EN & ES)
Don't want to set up Node.js or Claude Code yourself? Book a fixed-scope Solutions Architecture engagement directly:
- **Read-Only Pre-Launch Security & Risk Triage ($75 · 24–48h):** https://www.fiverr.com/s/gvNGPWW
- **Dev-Ready Architecture & Specification Blueprint ($245 · 4 days):** https://www.fiverr.com/s/AGYaRRY
- **Full Governance & Re-Audit ($450) / Direct Contact:** https://developoss.com/en/agents-os
- **Upwork Profile:** https://www.upwork.com/freelancers/~01e4b8f38126c9d71e

> Note: The 5 lean agents require your own Claude Code account (BYOK). The `triage_scan.mjs` scanner, hooks, and `generate_client_report.mjs` run locally with Node.js 18+ at $0 AI tokens.

