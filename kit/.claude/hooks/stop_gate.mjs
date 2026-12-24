#!/usr/bin/env node
/**
 * DevelopOss Delivery Gate — Stop Verification Hook (zero AI tokens)
 * Prevents Claude Code from finishing a deliverable session with empty or unverified artifacts.
 * Checks ./deliverables (or DEVELOPOSS_DELIVERABLES_DIR) for valid JSON reports when present.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function readStdin() {
  try {
    return readFileSync(0, "utf8").trim();
  } catch {
    return "";
  }
}

function walkFiles(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, acc);
    else acc.push({ path: full, size: st.size, name: entry });
  }
  return acc;
}

export function evaluateStop(payload = {}, cwd = process.cwd()) {
  // Never infinite-loop if stop_hook_active is already true
  if (payload?.stop_hook_active) {
    return { decision: "approve" };
  }

  const deliverablesDir = process.env.DEVELOPOSS_DELIVERABLES_DIR || join(cwd, "deliverables");
  if (!existsSync(deliverablesDir)) {
    return { decision: "approve" };
  }

  const files = walkFiles(deliverablesDir);
  if (files.length === 0) {
    return { decision: "approve" };
  }

  const issues = [];
  for (const f of files) {
    if (f.size === 0) {
      issues.push(`Empty deliverable file detected: ${f.path}`);
      continue;
    }
    if (f.name.endsWith(".json")) {
      try {
        JSON.parse(readFileSync(f.path, "utf8"));
      } catch (err) {
        issues.push(`Invalid JSON in deliverable ${f.path}: ${err.message}`);
      }
    }
  }

  if (issues.length > 0) {
    return {
      decision: "block",
      reason: `DevelopOss Stop Gate blocked completion:\n- ${issues.join("\n- ")}\nFix the invalid/empty deliverable before closing.`
    };
  }

  return { decision: "approve" };
}

if (process.argv[1] && process.argv[1].endsWith("stop_gate.mjs")) {
  const raw = readStdin();
  let payload = {};
  if (raw) {
    try { payload = JSON.parse(raw); } catch { payload = {}; }
  }
  const result = evaluateStop(payload);
  process.stdout.write(JSON.stringify(result) + "\n");
}
