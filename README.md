# DevelopOss Delivery Gate (`v2.1.0`)

**Zero-token, strictly read-only pre-launch security triage scanner, bilingual HTML/PDF client report generator, Claude Code safety hooks, and 5 lean Solutions Architect agents.**

Built for founders and teams shipping **Next.js + TypeScript + Supabase** and **AI-built MVPs** (Lovable, Bolt, Cursor, v0, Claude Code) who want to catch launch-killing security leaks *before* real users hit production.

---

## What It Catches Locally at $0 AI Tokens (`triage_scan.mjs`)

Standard linters (ESLint / TypeScript) catch syntax issues—not production security & data boundaries. `triage_scan.mjs` runs offline with Node.js 18+ (zero external dependencies) and flags:

1. **Missing Supabase Row Level Security (`RLS_MISSING`)** — `CREATE TABLE` in SQL migrations without `ENABLE ROW LEVEL SECURITY`.
2. **Permissive Write Policies (`RLS_PERMISSIVE`)** — `CREATE POLICY ... FOR INSERT/UPDATE/DELETE` using literal `USING (true)` or `WITH CHECK (true)`.
3. **Unprotected API & Server Action Mutations (`AUTH_GUARD_MISSING`)** — `POST/PUT/PATCH/DELETE` handlers or `"use server"` mutations lacking visible session/auth or webhook HMAC checks.
4. **Hardcoded Live Secrets (`SECRET_HARDCODED`)** — Stripe live keys, OpenAI/Anthropic keys, GitHub tokens, AWS keys, and hardcoded JWT/service_role literals.
5. **Production Dependency CVEs (`DEP_VULNERABILITY`)** — Runs `npm audit --omit=dev` automatically when a lockfile is present.
6. **Production Mock/Demo Leaks (`MOCK_DATA_LEAK`)** & **`.env.example` Drift (`ENV_MISSING_EXAMPLE`)**.

Every finding outputs:
- Exact `file:line`
- Verified vulnerable code snippet
- Plain-language business impact
- Concrete copy-paste fix pattern for your developer
- **0 false positives** verified against clean Next.js + Supabase reference code (`node tests/run_all.mjs` -> `6/6 PASS`).

---

## Quick Start (30 Seconds · Windows / macOS / Linux)

**Prerequisites:** Node.js 18+. Zero npm install required.

```bash
git clone https://github.com/Marianooss/developoss-delivery-gate.git
cd developoss-delivery-gate

# 1. Verify the scanner & hooks (broken fixture -> NO-GO, clean fixture -> GO with 0 false positives)
node tests/run_all.mjs

# 2. Run a strictly READ-ONLY triage scan on any repository
node kit/scripts/triage_scan.mjs --dir "/path/to/your/app" --out "./triage-report.json"

# 3. Export a branded standalone HTML/PDF Executive Report (English or Spanish)
node kit/scripts/generate_client_report.mjs \
  --mode=triage \
  --input="./triage-report.json" \
  --out-dir="./report" \
  --lang=en \
  --project="My SaaS MVP"
```

Open `./report/triage-report-en.html` in Chrome/Edge and print to PDF (disable browser headers/footers, enable background graphics).

---

## Included Claude Code Hooks & 5 Lean Architecture Agents

Install into any workspace non-destructively:

```bash
node kit/install.mjs --target "/path/to/workspace" --dry-run
node kit/install.mjs --target "/path/to/workspace"
```

- **2 Deterministic Hooks (`.claude/hooks/`, $0 tokens):**
  - `pre_tool_guard.mjs` (`PreToolUse`): blocks destructive shell commands (`rm -rf`, `DROP TABLE`, `git push --force`) and accidental edits to `.env` files.
  - `stop_gate.mjs` (`Stop`): blocks finishing a deliverable session with empty or malformed JSON reports.
- **5 Lean Solutions Architect Agents (`.claude/agents/`, BYOK Claude Code):**
  - `lead-architect`, `product-spec-architect`, `system-data-architect`, `risk-security-reviewer`, `client-report-gate`
  - Includes `/blueprint` and `/triage` slash commands with strict Sonnet/Haiku model tiering.

---

## Sample Executive PDFs Included (`samples/`)
- `samples/DevelopOss-Triage-Sample-EN.pdf` — 3-page Read-Only `NO-GO` Triage Report with code snippets, fix patches, and explicit out-of-scope notice.
- `samples/DevelopOss-Blueprint-Sample-EN.pdf` — 4-page Dev-Ready SaaS Architecture Blueprint with SVG system diagram, data model + RLS rules, permissions matrix, API contracts, and FinOps cost estimates.

---

## Prefer Done-For-You? (Fixed-Scope Services · English & Spanish)

If you are a founder who wants an independent **Solutions Architect** to run a full Read-Only Pre-Launch Audit or design a Dev-Ready Architecture Blueprint before hiring developers:

- **Read-Only Pre-Launch Security & Risk Triage ($75 · 24–48h):** https://www.fiverr.com/s/gvNGPWW
- **Dev-Ready Architecture & Specification Blueprint ($245 · 4 days):** https://www.fiverr.com/s/AGYaRRY
- **Website & Direct Booking:** https://developoss.com/en/agents-os
- **Upwork Profile:** https://www.upwork.com/freelancers/~01e4b8f38126c9d71e
- **Gumroad Direct ZIP Download ($0+):** https://whitterabbiteditions.gumroad.com/l/delivery-gate-v2

---

## License
MIT License — free to use, inspect, and fork. Built by **Mariano Oss / DevelopOss**.
