#!/usr/bin/env node
/**
 * DevelopOss v2 Lean — Automated End-to-End Verification Suite
 * Verifies:
 *  1. Non-destructive installer (--dry-run + real install into a path containing spaces)
 *  2. Zero-token triage_scan.mjs on broken-app (must catch all 6 planted issues -> NO-GO)
 *  3. Zero-token triage_scan.mjs on clean-app (must return GO with 0 false positives)
 *  4. PreToolUse & Stop Claude Code hooks (allow/deny/block/approve contracts)
 *  5. Bilingual (EN + ES) HTML & Markdown report generation for both Triage & Blueprint modes
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { installKit } from "../kit/install.mjs";
import { scanRepository } from "../kit/scripts/triage_scan.mjs";
import { renderBlueprintReport, renderTriageReport } from "../kit/scripts/generate_client_report.mjs";
import { evaluateToolUse } from "../kit/.claude/hooks/pre_tool_guard.mjs";
import { evaluateStop } from "../kit/.claude/hooks/stop_gate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT_V2 = join(HERE, "..");
const BROKEN_APP = join(HERE, "fixtures", "broken-app");
const CLEAN_APP = join(HERE, "fixtures", "clean-app");
const SAMPLE_BLUEPRINT = join(HERE, "fixtures", "sample-blueprint.json");
const SAMPLES_OUT = join(ROOT_V2, "samples");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}\n  ${err.message}`);
    process.exitCode = 1;
  }
}

// 1. Installer test (with spaces in path)
test("Installer: --dry-run and real install into directory with spaces", () => {
  const baseTmp = mkdtempSync(join(tmpdir(), "developoss v2 test "));
  try {
    const dry = installKit({ target: baseTmp, dryRun: true });
    assert.ok(dry.fileCount >= 11, `Expected >=11 files in plan, got ${dry.fileCount}`);
    assert.equal(existsSync(join(baseTmp, ".claude")), false, "Dry-run must not create .claude");

    const real = installKit({ target: baseTmp, dryRun: false });
    assert.equal(real.fileCount, dry.fileCount);
    assert.equal(existsSync(join(baseTmp, ".claude", "developoss-v2-manifest.json")), true);
    assert.equal(existsSync(join(baseTmp, ".claude", "agents", "lead-architect.md")), true);
    assert.equal(existsSync(join(baseTmp, ".claude", "hooks", "pre_tool_guard.mjs")), true);
    assert.equal(existsSync(join(baseTmp, ".claude", "scripts", "triage_scan.mjs")), true);
  } finally {
    rmSync(baseTmp, { recursive: true, force: true });
  }
});

// 2. Broken app triage scan
let brokenReport;
test("Triage Scanner: detects all planted CRITICAL/HIGH/MEDIUM bugs in broken-app", () => {
  brokenReport = scanRepository(BROKEN_APP);
  assert.equal(brokenReport.verdict, "NO-GO");
  const ids = new Set(brokenReport.findings.map((f) => f.id));
  for (const expected of ["RLS_MISSING", "RLS_PERMISSIVE", "AUTH_GUARD_MISSING", "SECRET_HARDCODED", "ENV_MISSING_EXAMPLE", "MOCK_DATA_LEAK", "MCP_HARDCODED_TOKEN", "MCP_INSECURE_TRANSPORT", "MCP_UNPINNED_NPX"]) {
    assert.ok(ids.has(expected), `Missing expected rule ${expected}. Found: ${[...ids].join(", ")}`);
  }
  assert.equal(brokenReport.counts.CRITICAL, 6);
  assert.equal(brokenReport.counts.HIGH, 2);
  assert.equal(brokenReport.counts.MEDIUM, 1);
});

// 3. Clean app triage scan (zero false positives)
test("Triage Scanner: returns GO with ZERO false positives on clean-app", () => {
  const cleanReport = scanRepository(CLEAN_APP);
  assert.equal(cleanReport.verdict, "GO");
  assert.equal(cleanReport.counts.TOTAL, 0, `Expected 0 findings on clean-app, got: ${JSON.stringify(cleanReport.findings)}`);
});

// 4. PreToolUse safety hook
test("Hook pre_tool_guard: blocks destructive commands & .env writes, allows safe ops", () => {
  const d1 = evaluateToolUse({ tool_name: "Bash", tool_input: { command: "rm -rf /tmp/foo" } });
  assert.equal(d1.hookSpecificOutput.permissionDecision, "deny");

  const d2 = evaluateToolUse({ tool_name: "Write", tool_input: { file_path: ".env.production" } });
  assert.equal(d2.hookSpecificOutput.permissionDecision, "deny");

  const a1 = evaluateToolUse({ tool_name: "Write", tool_input: { file_path: ".env.example" } });
  assert.equal(a1.hookSpecificOutput.permissionDecision, "allow");

  const a2 = evaluateToolUse({ tool_name: "Bash", tool_input: { command: "node triage_scan.mjs --dir=." } });
  assert.equal(a2.hookSpecificOutput.permissionDecision, "allow");
});

// 5. Stop gate hook
test("Hook stop_gate: blocks empty or invalid JSON deliverables, approves valid ones", () => {
  const baseTmp = mkdtempSync(join(tmpdir(), "developoss-stop-"));
  try {
    const deliv = join(baseTmp, "deliverables");
    mkdirSync(deliv, { recursive: true });
    writeFileSync(join(deliv, "broken.json"), "{ invalid json", "utf8");

    const blocked = evaluateStop({}, baseTmp);
    assert.equal(blocked.decision, "block");

    writeFileSync(join(deliv, "broken.json"), '{"ok":true}\n', "utf8");
    const approved = evaluateStop({}, baseTmp);
    assert.equal(approved.decision, "approve");
  } finally {
    rmSync(baseTmp, { recursive: true, force: true });
  }
});

// 6. Bilingual HTML + Markdown client report generation (verified in temp dir so samples/ stays clean)
test("Report Generator: generates valid EN & ES standalone HTML/MD reports for Triage & Blueprint", () => {
  const outTmp = mkdtempSync(join(tmpdir(), "developoss-reports-"));
  try {
    const bpData = JSON.parse(readFileSync(SAMPLE_BLUEPRINT, "utf8"));

    for (const lang of ["en", "es"]) {
      const tOut = renderTriageReport(brokenReport, { lang, client: "Demo SaaS Founder", project: "Broken Vibe-Coded MVP (Sample)" });
      assert.ok(tOut.html.includes("<!DOCTYPE html>"));
      assert.ok(tOut.html.includes("NO-GO"));
      writeFileSync(join(outTmp, `triage-report-${lang}.html`), tOut.html, "utf8");
      writeFileSync(join(outTmp, `triage-report-${lang}.md`), tOut.markdown, "utf8");

      const bOut = renderBlueprintReport(bpData, { lang, client: "Sample Health Startup", project: bpData.projectName });
      assert.ok(bOut.html.includes("<!DOCTYPE html>"));
      assert.ok(bOut.html.includes("ClinicFlow"));
      writeFileSync(join(outTmp, `blueprint-report-${lang}.html`), bOut.html, "utf8");
      writeFileSync(join(outTmp, `blueprint-report-${lang}.md`), bOut.markdown, "utf8");
    }
  } finally {
    rmSync(outTmp, { recursive: true, force: true });
  }
});

console.log(`\nSummary: ${passed}/6 automated tests passed.`);
