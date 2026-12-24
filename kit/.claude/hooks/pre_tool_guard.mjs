#!/usr/bin/env node
/**
 * DevelopOss Delivery Gate — PreToolUse Safety Hook (zero AI tokens)
 * Blocks destructive shell commands and accidental exposure/modification of production .env files.
 * Reads Claude Code hook payload JSON from stdin; outputs allow/deny decision JSON to stdout.
 */
import { readFileSync } from "node:fs";

const DANGEROUS_BASH_PATTERNS = [
  { re: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f\b|\bRemove-Item\b.*-Recurse.*-Force/i, reason: "Destructive recursive delete is blocked by DevelopOss Safety Hook." },
  { re: /\bgit\s+push\s+.*(--force|-f)\b/i, reason: "Force-push is blocked by DevelopOss Safety Hook." },
  { re: /\bgit\s+reset\s+--hard\b/i, reason: "Hard reset is blocked by DevelopOss Safety Hook." },
  { re: /\b(DROP\s+TABLE|DROP\s+DATABASE|TRUNCATE\s+TABLE)\b/i, reason: "Destructive SQL DDL is blocked by DevelopOss Safety Hook." },
  { re: /\b(curl|wget)\b.*\|\s*(sh|bash|pwsh|powershell)\b/i, reason: "Piping remote scripts to shell is blocked." }
];

const SENSITIVE_FILE_RE = /(^|[\\/])(\.env(\.production|\.local|\.staging)?|id_rsa|id_ed25519|.*\.pem|.*\.key)$/i;

function readStdin() {
  try {
    return readFileSync(0, "utf8").trim();
  } catch {
    return "";
  }
}

export function evaluateToolUse(payload) {
  const toolName = String(payload?.tool_name || payload?.toolName || "");
  const input = payload?.tool_input || payload?.toolInput || {};

  if (toolName === "Bash") {
    const cmd = String(input.command || "");
    for (const rule of DANGEROUS_BASH_PATTERNS) {
      if (rule.re.test(cmd)) {
        return {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: rule.reason
          }
        };
      }
    }
  }

  if (toolName === "Write" || toolName === "Edit") {
    const targetPath = String(input.file_path || input.path || "");
    if (SENSITIVE_FILE_RE.test(targetPath) && !/\.env\.example$/i.test(targetPath)) {
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: `Modifying sensitive credential/env file (${targetPath}) is blocked by DevelopOss Safety Hook.`
        }
      };
    }
  }

  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "allow"
    }
  };
}

// CLI execution when invoked by Claude Code
if (process.argv[1] && process.argv[1].endsWith("pre_tool_guard.mjs")) {
  const raw = readStdin();
  let payload = {};
  if (raw) {
    try { payload = JSON.parse(raw); } catch { payload = {}; }
  }
  const decision = evaluateToolUse(payload);
  process.stdout.write(JSON.stringify(decision) + "\n");
}
