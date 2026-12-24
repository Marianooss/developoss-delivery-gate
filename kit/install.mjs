#!/usr/bin/env node
/**
 * DevelopOss Architect Kit v2 Lean — Non-Destructive Cross-Platform Installer
 * Installs 5 lean Solutions Architect agents, 2 slash commands, 2 Claude Code hooks,
 * and zero-token triage + client-report scripts into <target>/.claude/.
 *
 * Usage:
 *   node install.mjs --target "/path/to/workspace" [--dry-run]
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq !== -1) out[a.slice(2, eq)] = a.slice(eq + 1);
    else {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) { out[k] = next; i++; }
      else out[k] = true;
    }
  }
  return out;
}

function sha256(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function collectFiles(srcDir, baseDir = srcDir, acc = []) {
  if (!existsSync(srcDir)) return acc;
  for (const entry of readdirSync(srcDir)) {
    const full = join(srcDir, entry);
    if (statSync(full).isDirectory()) collectFiles(full, baseDir, acc);
    else acc.push({ src: full, rel: relative(baseDir, full).replace(/\\/g, "/") });
  }
  return acc;
}

export function installKit({ target, dryRun = false }) {
  const targetRoot = resolve(target);
  if (!existsSync(targetRoot) || !statSync(targetRoot).isDirectory()) {
    throw new Error(`Target directory does not exist: ${targetRoot}`);
  }

  const claudeDst = join(targetRoot, ".claude");
  const claudeFiles = collectFiles(join(HERE, ".claude"));
  const scriptFiles = collectFiles(join(HERE, "scripts")).map((f) => ({
    src: f.src,
    rel: `scripts/${f.rel}`
  }));

  const plan = [...claudeFiles, ...scriptFiles];
  const installed = [];

  for (const item of plan) {
    const dst = join(claudeDst, item.rel);
    if (!dryRun) {
      mkdirSync(dirname(dst), { recursive: true });
      // Backup existing settings.json if present and different
      if (item.rel === "settings.json" && existsSync(dst) && sha256(dst) !== sha256(item.src)) {
        copyFileSync(dst, `${dst}.bak.${Date.now()}`);
      }
      copyFileSync(item.src, dst);
    }
    installed.push({
      path: `.claude/${item.rel}`,
      sha256: sha256(item.src)
    });
  }

  if (!dryRun) {
    const manifestPath = join(claudeDst, "developoss-v2-manifest.json");
    writeFileSync(
      manifestPath,
      JSON.stringify(
        {
          product: "DevelopOss Architect Kit v2 Lean",
          version: "2.0.0",
          installedAt: new Date().toISOString(),
          files: installed
        },
        null,
        2
      ) + "\n",
      "utf8"
    );
  }

  return { targetRoot, dryRun, fileCount: installed.length, files: installed };
}

if (process.argv[1] && process.argv[1].endsWith("install.mjs")) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.target) {
    console.error('Usage: node install.mjs --target "/path/to/workspace" [--dry-run]');
    process.exit(2);
  }
  try {
    const res = installKit({ target: args.target, dryRun: Boolean(args["dry-run"]) });
    console.log(`${res.dryRun ? "[DRY-RUN] Would install" : "Installed"} ${res.fileCount} files into ${join(res.targetRoot, ".claude")}`);
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
}
