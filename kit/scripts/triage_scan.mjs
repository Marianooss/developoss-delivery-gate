#!/usr/bin/env node
/**
 * DevelopOss Delivery Gate — Zero-Token Read-Only Triage Scanner (v2.2.0)
 * Strictly READ-ONLY: inspects a repository for high-impact production risks
 * that standard linters miss (Supabase RLS, API/Server Action auth guards,
 * hardcoded secrets & env drift, production mock-data leaks, MCP & Shadow-AI
 * config security, optional npm audit, and repo health snapshot).
 *
 * Usage:
 *   node triage_scan.mjs --dir="<path-to-repo>" [--out="./triage-report.json"] [--no-audit] [--json]
 *
 * Exit codes:
 *   0 = PASS or CONDITIONAL (0 CRITICAL findings)
 *   1 = NO-GO / BLOCKED (1+ CRITICAL findings)
 *   2 = invalid usage / target directory not found
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".next", "dist", "build", "out", "coverage",
  ".vercel", ".turbo", ".cache", "storybook-static", "__tests__", "tests", "test", "fixtures"
]);

const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

const RULES = {
  RLS_MISSING: {
    severity: "CRITICAL",
    category: "Database Security (RLS)",
    title: "SQL table created without Row Level Security (RLS)",
    businessImpact: "Any authenticated or anonymous API client may be able to read or alter every customer's records in this table."
  },
  RLS_PERMISSIVE: {
    severity: "CRITICAL",
    category: "Database Security (RLS)",
    title: "Overly permissive RLS policy (USING true / WITH CHECK true on write)",
    businessImpact: "Mutating operations (INSERT/UPDATE/DELETE) are wide open to unauthorized users."
  },
  AUTH_GUARD_MISSING: {
    severity: "CRITICAL",
    category: "API & Auth Boundary",
    title: "Mutating API route or Server Action without visible auth/session check",
    businessImpact: "Unauthenticated callers may trigger state-changing operations, corrupt data, or incur API/billing abuse."
  },
  SECRET_HARDCODED: {
    severity: "CRITICAL",
    category: "Secrets & Credentials",
    title: "Hardcoded secret key or privileged token detected in source code",
    businessImpact: "Anyone with repo or bundle access can hijack third-party billing, database admin rights, or cloud accounts."
  },
  DEP_VULNERABILITY: {
    severity: "HIGH",
    category: "Dependency Security (npm audit)",
    title: "Known critical or high-severity vulnerabilities in npm dependencies",
    businessImpact: "Outdated packages with public exploits can allow remote code execution, SSRF, or data theft."
  },
  ENV_MISSING_EXAMPLE: {
    severity: "MEDIUM",
    category: "Configuration Hygiene",
    title: "Environment variable referenced in code is missing from .env.example",
    businessImpact: "Production deployments and new developer setups can fail silently due to undocumented config variables."
  },
  MOCK_DATA_LEAK: {
    severity: "HIGH",
    category: "Production Integrity",
    title: "Mock/demo dataset appears inside production UI or route without env guard",
    businessImpact: "Real customers may see fake/placeholder metrics or hardcoded demo records in production."
  },
  MCP_HARDCODED_TOKEN: {
    severity: "CRITICAL",
    category: "MCP & Shadow-AI Security",
    title: "Hardcoded credential or API token inside MCP / AI agent config",
    businessImpact: "Plaintext tokens in .mcp.json or IDE configs expose databases, GitHub, Slack, or APIs to anyone with repo access."
  },
  MCP_INSECURE_TRANSPORT: {
    severity: "CRITICAL",
    category: "MCP & Shadow-AI Security",
    title: "Remote MCP server configured over unencrypted HTTP (non-localhost)",
    businessImpact: "Tool invocations, customer context, and auth tokens traverse the network in plaintext and are vulnerable to MITM tool poisoning."
  },
  MCP_UNPINNED_NPX: {
    severity: "HIGH",
    category: "MCP & Shadow-AI Security",
    title: "Unpinned npx -y MCP server command (supply-chain / tool-poisoning risk)",
    businessImpact: "Auto-fetching latest unpinned npm packages on every agent run allows upstream compromise or silent schema/tool poisoning."
  },
  MCP_DANGEROUS_PERMISSION: {
    severity: "HIGH",
    category: "MCP & Shadow-AI Security",
    title: "Overly broad autonomous shell or bypassPermissions enabled in AI config",
    businessImpact: "An indirect prompt injection or rogue tool output can execute destructive local/cloud commands without human approval."
  }
};

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq !== -1) {
      out[a.slice(2, eq)] = a.slice(eq + 1);
    } else {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        out[key] = next;
        i++;
      } else {
        out[key] = true;
      }
    }
  }
  return out;
}

function walkRepo(rootDir) {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir)) {
      if (SKIP_DIRS.has(entry)) continue;
      const full = join(dir, entry);
      let st;
      try { st = statSync(full); } catch { continue; }
      if (st.isDirectory()) walk(full);
      else files.push(full);
    }
  }
  walk(rootDir);
  return files;
}

function lineAt(text, index) {
  return text.slice(0, index).split("\n").length;
}

function isSuppressed(lines, lineNum, ruleId) {
  const line = lines[lineNum - 1] || "";
  const prev = lines[lineNum - 2] || "";
  const re = new RegExp(`gate-ok(?:\\s+${ruleId})?\\s*:\\s*\\S.{2,}`, "i");
  return re.test(line) || re.test(prev);
}

function isTestFile(relPath) {
  return /(^|\/)(__tests__|tests?|e2e|mocks?)\//i.test(relPath) || /\.(test|spec|stories)\.[jt]sx?$/i.test(relPath);
}

function runNpmAuditSafe(rootDir) {
  if (!existsSync(join(rootDir, "package-lock.json"))) {
    return { status: "SKIPPED_NO_LOCKFILE", critical: 0, high: 0, moderate: 0, low: 0, total: 0 };
  }
  const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
  try {
    let stdout = "";
    try {
      stdout = execFileSync(npmBin, ["audit", "--omit=dev", "--json"], {
        cwd: rootDir,
        encoding: "utf8",
        timeout: 12000,
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch (err) {
      // npm audit exits non-zero when vulnerabilities are found, while still printing valid JSON to stdout
      stdout = String(err.stdout || "");
    }
    const parsed = JSON.parse(stdout || "{}");
    const v = parsed?.metadata?.vulnerabilities;
    if (!v) return { status: "UNAVAILABLE", critical: 0, high: 0, moderate: 0, low: 0, total: 0 };
    return {
      status: "COMPLETED",
      critical: Number(v.critical || 0),
      high: Number(v.high || 0),
      moderate: Number(v.moderate || 0),
      low: Number(v.low || 0),
      total: Number(v.total || 0)
    };
  } catch {
    return { status: "UNAVAILABLE", critical: 0, high: 0, moderate: 0, low: 0, total: 0 };
  }
}

export function scanRepository(targetDir, options = {}) {
  const root = resolve(targetDir);
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    throw new Error(`Directory not found: ${targetDir}`);
  }

  const allFiles = walkRepo(root);
  const findings = [];

  const addFinding = (ruleId, file, line, detail, snippet, developerAction, fixExample = "", severityOverride = null) => {
    const rule = RULES[ruleId];
    findings.push({
      id: ruleId,
      severity: severityOverride || rule.severity,
      category: rule.category,
      title: rule.title,
      businessImpact: rule.businessImpact,
      file: file.replace(/\\/g, "/"),
      line,
      detail,
      snippet: String(snippet || "").trim().slice(0, 180),
      developerAction,
      fixExample: String(fixExample || "").trim().slice(0, 260)
    });
  };

  // Repo health snapshot
  const health = {
    hasPackageJson: existsSync(join(root, "package.json")),
    hasLockfile: existsSync(join(root, "package-lock.json")) || existsSync(join(root, "pnpm-lock.yaml")) || existsSync(join(root, "yarn.lock")),
    hasTypeScript: existsSync(join(root, "tsconfig.json")),
    hasEnvExample: existsSync(join(root, ".env.example")) || existsSync(join(root, ".env.sample")),
    hasReadme: existsSync(join(root, "README.md")),
    hasCiWorkflow: existsSync(join(root, ".github", "workflows")),
    hasTestScript: false,
    hasBuildScript: false,
    hasLintScript: false,
    filesScanned: allFiles.length
  };

  if (health.hasPackageJson) {
    try {
      const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
      const scripts = pkg.scripts || {};
      health.hasTestScript = Boolean(scripts.test && !/no test specified/i.test(scripts.test));
      health.hasBuildScript = Boolean(scripts.build);
      health.hasLintScript = Boolean(scripts.lint);
    } catch {
      // ignore malformed package.json
    }
  }

  // Optional dependency vulnerability audit (npm audit --omit=dev)
  const dependencyAudit = options.skipAudit ? { status: "SKIPPED", critical: 0, high: 0, moderate: 0, low: 0, total: 0 } : runNpmAuditSafe(root);
  if (dependencyAudit.status === "COMPLETED" && (dependencyAudit.critical > 0 || dependencyAudit.high > 0)) {
    addFinding(
      "DEP_VULNERABILITY",
      "package-lock.json",
      1,
      `npm audit reported ${dependencyAudit.critical} critical and ${dependencyAudit.high} high production dependency vulnerabilities.`,
      `critical=${dependencyAudit.critical}, high=${dependencyAudit.high}, moderate=${dependencyAudit.moderate}`,
      "Run npm audit --omit=dev, upgrade affected packages, and re-run automated tests in staging.",
      "npm audit --omit=dev\nnpm audit fix",
      dependencyAudit.critical > 0 ? "CRITICAL" : "HIGH"
    );
  }

  // Load .env.example keys if present
  const envExampleKeys = new Set();
  for (const name of [".env.example", ".env.sample"]) {
    const p = join(root, name);
    if (existsSync(p)) {
      const raw = readFileSync(p, "utf8");
      for (const m of raw.matchAll(/^\s*([A-Z][A-Z0-9_]{2,})\s*=/gm)) {
        envExampleKeys.add(m[1]);
      }
    }
  }

  // Track SQL tables and RLS statements across ALL .sql files
  const sqlTables = [];
  const rlsEnabledTables = new Set();

  const sqlFiles = allFiles.filter((f) => extname(f).toLowerCase() === ".sql");
  for (const file of sqlFiles) {
    const raw = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    const lines = raw.split("\n");
    const rel = relative(root, file).replace(/\\/g, "/");

    for (const m of raw.matchAll(/CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi)) {
      const table = m[1].toLowerCase();
      const ln = lineAt(raw, m.index);
      if (!isSuppressed(lines, ln, "RLS_MISSING")) {
        sqlTables.push({ table, file: rel, line: ln, snippet: lines[ln - 1] });
      }
    }

    for (const m of raw.matchAll(/ALTER\s+TABLE(?:\s+IF\s+EXISTS)?\s+(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi)) {
      rlsEnabledTables.add(m[1].toLowerCase());
    }

    for (const m of raw.matchAll(/CREATE\s+POLICY\s+[\s\S]{0,260}?FOR\s+(ALL|INSERT|UPDATE|DELETE)\b[\s\S]{0,260}?(?:USING|WITH\s+CHECK)\s*\(\s*true\s*\)/gi)) {
      const ln = lineAt(raw, m.index);
      if (!isSuppressed(lines, ln, "RLS_PERMISSIVE")) {
        const snippetBlock = lines.slice(Math.max(0, ln - 1), Math.min(lines.length, ln + 2)).join(" ").trim();
        addFinding(
          "RLS_PERMISSIVE",
          rel,
          ln,
          `Policy allows unrestricted ${m[1].toUpperCase()} via literal true condition.`,
          snippetBlock,
          "Restrict the RLS policy to the owning user or tenant (e.g., USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)).",
          `CREATE POLICY "owner_${m[1].toLowerCase()}" ON public.<table>\n  FOR ${m[1].toUpperCase()} USING (auth.uid() = user_id)\n  WITH CHECK (auth.uid() = user_id);`
        );
      }
    }
  }

  for (const t of sqlTables) {
    if (!rlsEnabledTables.has(t.table)) {
      addFinding(
        "RLS_MISSING",
        t.file,
        t.line,
        `Table "${t.table}" has no corresponding ALTER TABLE ... ENABLE ROW LEVEL SECURITY statement.`,
        t.snippet,
        `Add "ALTER TABLE public.${t.table} ENABLE ROW LEVEL SECURITY;" and least-privilege SELECT/INSERT/UPDATE/DELETE policies in a migration.`,
        `ALTER TABLE public.${t.table} ENABLE ROW LEVEL SECURITY;\nCREATE POLICY "owner_access_${t.table}" ON public.${t.table}\n  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);`
      );
    }
  }

  // Secret patterns (high confidence, low false positives)
  const SECRET_PATTERNS = [
    { label: "Stripe live key", re: /\bsk_live_[0-9a-zA-Z]{16,}\b/g },
    { label: "OpenAI/Anthropic API key", re: /\b(?:sk-proj-|sk-ant-)[0-9a-zA-Z_-]{20,}\b/g },
    { label: "GitHub personal access token", re: /\bghp_[0-9a-zA-Z]{24,}\b/g },
    { label: "AWS access key ID", re: /\bAKIA[0-9A-Z]{16}\b/g },
    { label: "Hardcoded JWT / Supabase service_role key", re: /(?:service_role(?:_key)?|supabase_key|secret(?:_key)?|api_key)[\s:="']+["'](eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,})["']/gi }
  ];

  const AUTH_INDICATORS = /\b(getSession|getUser|auth\s*\(|currentUser|requireAuth|verifyToken|verifyJwt|getServerSession|supabase\.auth|clerk|lucia|session\?\.user|authorization|x-webhook-signature|stripe\.webhooks\.constructEvent)\b/i;
  const ENV_BUILTINS = new Set(["NODE_ENV", "PORT", "HOST", "CI", "VERCEL", "VERCEL_URL", "NEXT_RUNTIME", "TZ"]);
  const reportedMissingEnv = new Set();

  const codeFiles = allFiles.filter((f) => CODE_EXTS.has(extname(f).toLowerCase()));
  for (const file of codeFiles) {
    const rel = relative(root, file).replace(/\\/g, "/");
    if (isTestFile(rel)) continue;

    const raw = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    const lines = raw.split("\n");

    // 1. Secrets check
    for (const sp of SECRET_PATTERNS) {
      sp.re.lastIndex = 0;
      for (const m of raw.matchAll(sp.re)) {
        const ln = lineAt(raw, m.index);
        if (!isSuppressed(lines, ln, "SECRET_HARDCODED")) {
          addFinding(
            "SECRET_HARDCODED",
            rel,
            ln,
            `${sp.label} appears hardcoded in source file.`,
            lines[ln - 1].replace(/[A-Za-z0-9_-]{12,}/g, (tok) => tok.slice(0, 6) + "...[REDACTED]"),
            "Rotate this credential immediately, remove it from Git history, and load it via process.env at runtime.",
            "const apiKey = process.env.STRIPE_SECRET_KEY;\nif (!apiKey) throw new Error('Missing STRIPE_SECRET_KEY');"
          );
        }
      }
    }

    // 2. API Route / Server Action auth guard check
    const isApiRoute = /(^|\/)api\/.*route\.[jt]sx?$/i.test(rel) || /(^|\/)pages\/api\/.*\.[jt]sx?$/i.test(rel);
    const isServerAction = /^\s*["']use server["'];?/m.test(raw);
    const hasMutationHandler = /\bexport\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/.test(raw) ||
      (isServerAction && /\b(insert|update|delete|upsert|create|remove|charge|refund)\b/i.test(raw));

    if ((isApiRoute || isServerAction) && hasMutationHandler && !AUTH_INDICATORS.test(raw)) {
      const m = raw.match(/\bexport\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE|\w+)\b/);
      const ln = m ? lineAt(raw, m.index) : 1;
      if (!isSuppressed(lines, ln, "AUTH_GUARD_MISSING")) {
        addFinding(
          "AUTH_GUARD_MISSING",
          rel,
          ln,
          `${isApiRoute ? "API route" : "Server Action"} performs a mutation without any visible auth/session or webhook signature check.`,
          lines[ln - 1],
          "Verify the authenticated user session and resource ownership (or webhook signature for external webhooks) before mutating state.",
          "const { data: { user } } = await supabase.auth.getUser();\nif (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });"
        );
      }
    }

    // 3. Env var drift vs .env.example (only if .env.example exists)
    if (health.hasEnvExample) {
      for (const m of raw.matchAll(/\bprocess\.env\.([A-Z][A-Z0-9_]{2,})\b/g)) {
        const key = m[1];
        if (ENV_BUILTINS.has(key) || envExampleKeys.has(key) || reportedMissingEnv.has(key)) continue;
        const ln = lineAt(raw, m.index);
        if (!isSuppressed(lines, ln, "ENV_MISSING_EXAMPLE")) {
          reportedMissingEnv.add(key);
          addFinding(
            "ENV_MISSING_EXAMPLE",
            rel,
            ln,
            `Environment variable "${key}" is referenced in code but missing from .env.example.`,
            lines[ln - 1],
            `Document "${key}=" (without a real secret value) in .env.example and validate it at startup.`,
            `# Add to .env.example:\n${key}=`
          );
        }
      }
    }

    // 4. Production mock/demo data leak inside pages/routes/components
    const isProdSurface = /(^|\/)(app|pages|src\/app|src\/pages|components|src\/components)\//i.test(rel);
    if (isProdSurface) {
      const mockMatch = raw.match(/\b(?:const|let|export\s+const)\s+((?:mock|dummy|fake|sample|demo)[A-Z_]\w*)\s*(?::[^=]+)?=\s*[\[{]/);
      const hasEnvGuard = /\b(NODE_ENV|NEXT_PUBLIC_DEMO|IS_DEMO|DEMO_MODE)\b/.test(raw);
      if (mockMatch && !hasEnvGuard) {
        const ln = lineAt(raw, mockMatch.index);
        if (!isSuppressed(lines, ln, "MOCK_DATA_LEAK")) {
          addFinding(
            "MOCK_DATA_LEAK",
            rel,
            ln,
            `Hardcoded mock/demo dataset "${mockMatch[1]}" found in production UI/route without environment flag guard.`,
            lines[ln - 1],
            "Replace with real database/API data or gate behind an explicit DEMO_MODE environment variable with a visible DEMO indicator.",
            "const rows = process.env.NEXT_PUBLIC_DEMO_MODE === 'true' ? mockRows : await fetchRealRows(user.id);"
          );
        }
      }
    }
  }

  // ── 5. MCP & Shadow-AI Config Security Audit (v2.2.0) ─────────────────────
  const MCP_CONFIG_RE = /(^|\/)(\.?mcp\.json|claude_desktop_config\.json|\.cursor\/mcp\.json|\.vscode\/mcp\.json|\.claude\/settings(?:\.local)?\.json)$/i;
  const SAFE_PLACEHOLDER_RE = /^(\$\{[^}]+\}|\$[A-Z0-9_]+|<[^>]+>|your[_-]|changeme|placeholder|example|replace[_-]|todo|dummy|test_only|none|null|\*+)$/i;
  const SECRET_KEY_NAME_RE = /(token|secret|api[_-]?key|password|passwd|auth|bearer|credential|private[_-]?key|service[_-]?role)/i;

  for (const full of allFiles) {
    const rel = relative(root, full).replace(/\\/g, "/");
    if (!MCP_CONFIG_RE.test(rel)) continue;
    let raw = "";
    try { raw = readFileSync(full, "utf8"); } catch { continue; }
    let parsed;
    try { parsed = JSON.parse(raw); } catch { continue; }
    const lines = raw.split("\n");
    const findLine = (needle) => {
      const idx = lines.findIndex((l) => l.includes(needle));
      return idx >= 0 ? idx + 1 : 1;
    };

    const servers = parsed.mcpServers || parsed.servers || {};
    if (servers && typeof servers === "object") {
      for (const [serverName, cfg] of Object.entries(servers)) {
        if (!cfg || typeof cfg !== "object") continue;

        // 5a. Plaintext tokens in env or headers
        const kvBags = [cfg.env, cfg.headers].filter((b) => b && typeof b === "object");
        for (const bag of kvBags) {
          for (const [k, v] of Object.entries(bag)) {
            if (typeof v !== "string") continue;
            const val = v.trim();
            if (!val || SAFE_PLACEHOLDER_RE.test(val) || val.includes("${")) continue;
            const looksSecretKey = SECRET_KEY_NAME_RE.test(k);
            const looksHighEntropy = val.length >= 20 && /[a-z]/i.test(val) && /\d/.test(val);
            if (looksSecretKey && looksHighEntropy) {
              const ln = findLine(k);
              addFinding(
                "MCP_HARDCODED_TOKEN",
                rel,
                ln,
                `MCP server "${serverName}" hardcodes "${k}" in plaintext instead of referencing an environment variable.`,
                `"${k}": "${val.slice(0, 6)}...redacted"`,
                `Replace "${k}" with an env placeholder (e.g., "\${${k}}") or OS keychain secret and rotate the exposed token.`,
                `"env": {\n  "${k}": "\${${k}}"\n}`
              );
            }
          }
        }

        // 5b. Remote MCP over plaintext http:// (non-localhost)
        const endpoint = typeof cfg.url === "string" ? cfg.url.trim() : (typeof cfg.endpoint === "string" ? cfg.endpoint.trim() : "");
        if (/^http:\/\/(?!localhost\b|127\.0\.0\.1\b|\[::1\])/i.test(endpoint)) {
          const ln = findLine(endpoint);
          addFinding(
            "MCP_INSECURE_TRANSPORT",
            rel,
            ln,
            `MCP server "${serverName}" uses unencrypted remote HTTP endpoint (${endpoint}).`,
            `"url": "${endpoint}"`,
            "Switch remote MCP server transport to HTTPS (TLS 1.2+) with OAuth 2.1 / scoped bearer tokens.",
            `"url": "${endpoint.replace(/^http:\/\//i, "https://")}"`
          );
        }

        // 5c. Unpinned npx -y package execution
        const cmd = String(cfg.command || "").trim().toLowerCase();
        const args = Array.isArray(cfg.args) ? cfg.args.map(String) : [];
        if (cmd === "npx" || cmd === "npx.cmd") {
          const hasYes = args.some((a) => a === "-y" || a === "--yes");
          const pkgArg = args.find((a) => !a.startsWith("-") && a.length > 1);
          const isPinned = pkgArg ? /@\d+\.\d+\.\d+/.test(pkgArg.replace(/^@[^/]+\//, "")) : true;
          if (hasYes && pkgArg && !isPinned) {
            const ln = findLine(pkgArg);
            addFinding(
              "MCP_UNPINNED_NPX",
              rel,
              ln,
              `MCP server "${serverName}" executes unpinned package "${pkgArg}" via npx -y.`,
              `"command": "npx", "args": ${JSON.stringify(args)}`,
              `Pin an exact audited semver version (e.g., "${pkgArg}@1.0.0") or install locally with a verified lockfile.`,
              `"args": ["-y", "${pkgArg.replace(/@latest$/i, "")}@1.0.0"]`
            );
          }
        }
      }
    }

    // 5d. Broad autonomous permissions in Claude settings
    const permMode = String(parsed.defaultMode || parsed.permissionMode || "").toLowerCase();
    const allowList = Array.isArray(parsed.permissions?.allow) ? parsed.permissions.allow.map(String) : [];
    const broadShell = allowList.find((p) => /^Bash(\(\*\))?$/i.test(p.trim()));
    if (permMode === "bypasspermissions" || broadShell) {
      const ln = findLine(broadShell || "bypassPermissions");
      addFinding(
        "MCP_DANGEROUS_PERMISSION",
        rel,
        ln,
        broadShell
          ? `Wildcard shell permission "${broadShell}" allows unrestricted command execution without approval.`
          : `permissionMode "${parsed.defaultMode || parsed.permissionMode}" bypasses all human approval gates.`,
        lines[ln - 1] || "",
        "Restrict allowed Bash commands to explicit read-only prefixes (e.g., Bash(npm test:*)) and keep human approval enabled.",
        `"permissions": {\n  "allow": ["Read", "Grep", "Glob", "Bash(npm test:*)"]\n}`
      );
    }
  }

  const counts = {
    CRITICAL: findings.filter((f) => f.severity === "CRITICAL").length,
    HIGH: findings.filter((f) => f.severity === "HIGH").length,
    MEDIUM: findings.filter((f) => f.severity === "MEDIUM").length,
    TOTAL: findings.length
  };

  let verdict = "GO";
  if (counts.CRITICAL > 0) verdict = "NO-GO";
  else if (counts.HIGH > 0 || counts.MEDIUM > 0) verdict = "CONDITIONAL";

  return {
    tool: "DevelopOss Read-Only Triage Scanner",
    version: "2.2.0",
    mode: "READ_ONLY",
    scannedAt: new Date().toISOString(),
    targetDir: root,
    verdict,
    counts,
    repoHealth: health,
    dependencyAudit,
    findings,
    unverifiedAreas: [
      "Live dynamic penetration testing (DAST) against a deployed staging/production URL",
      "Cloud provider IAM console roles, DNS/TLS config, and live database grants outside SQL migrations",
      "Runtime performance under concurrent load (requires staging k6/Playwright load tests)"
    ],
    scopeNotice: "This automated scan is strictly read-only and does not modify application code. It detects high-impact security, data, dependency, and configuration risks for review by a Solutions Architect and implementation by the client's developer."
  };
}

// CLI entrypoint
if (process.argv[1] && process.argv[1].endsWith("triage_scan.mjs")) {
  const args = parseArgs(process.argv.slice(2));
  const dir = args.dir || ".";
  let report;
  try {
    report = scanRepository(dir, { skipAudit: Boolean(args["no-audit"]) });
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(2);
  }

  if (args.out) {
    const outPath = resolve(args.out);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  if (args.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  } else {
    console.log("================================================================");
    console.log(`DevelopOss Read-Only Triage Scan v2.2 | Verdict: ${report.verdict}`);
    console.log(`Target: ${report.targetDir}`);
    console.log(`Files scanned: ${report.repoHealth.filesScanned} | CRITICAL: ${report.counts.CRITICAL} | HIGH: ${report.counts.HIGH} | MEDIUM: ${report.counts.MEDIUM} | npm audit: ${report.dependencyAudit.status}`);
    console.log("================================================================");
    if (report.findings.length === 0) {
      console.log("PASS — No critical, high, or medium triage risks detected.");
    } else {
      for (const f of report.findings) {
        console.log(`[${f.severity}] ${f.id} — ${f.file}:${f.line}`);
        console.log(`  Snippet: ${f.snippet}`);
        console.log(`  Fix for dev: ${f.developerAction}`);
      }
    }
    if (args.out) console.log(`\nJSON report saved to: ${resolve(args.out)}`);
  }

  process.exit(report.counts.CRITICAL > 0 ? 1 : 0);
}
