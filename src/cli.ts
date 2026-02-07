#!/usr/bin/env node

/**
 * Quill CLI — unified CLI + MCP entry point.
 *
 * Architecture: CLI-first, MCP-as-wrapper (steipete pattern).
 * The CLI is the canonical engine. `quill mcp serve` starts the MCP server.
 *
 * Global flags:
 *   --json       Machine-readable JSON output
 *   -v, --verbose  Debug logging to stderr
 *   -q, --quiet    Minimal output
 */

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import { setVerbose } from "./lib/logger.js";
import { handleError } from "./lib/errors.js";
import { statusCommand } from "./commands/status.js";
import { promptCommand } from "./commands/prompt.js";
import { annotationsCommand } from "./commands/annotations.js";
import { editCommand } from "./commands/edit.js";
import { watchCommand } from "./commands/watch.js";
import { learnCommand } from "./commands/learn.js";
import { startMcpServer } from "./mcp/server.js";
import type { AnnotationCategory, AnnotationSeverity } from "./types.js";

function loadVersion(): string {
  try {
    const __dirname = dirname(fileURLToPath(import.meta.url));
    const pkgPath = join(__dirname, "..", "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

const program = new Command();

program
  .name("quill")
  .version(loadVersion())
  .description(
    "Bi-directional AI writing assistant. Annotate documents, let agents respond."
  )
  .option("--json", "Output as JSON (machine-readable)", false)
  .option("-v, --verbose", "Enable debug logging", false)
  .option("-q, --quiet", "Minimal output", false)
  .hook("preAction", (cmd) => {
    const opts = cmd.opts();
    setVerbose(opts.verbose);
  });

// ── quill status ──
program
  .command("status")
  .alias("info")
  .description("Document health check: title, word count, annotations")
  .action(async () => {
    const opts = program.opts();
    try {
      await statusCommand({ json: opts.json, quiet: opts.quiet });
    } catch (err) {
      handleError(err, opts.json);
    }
  });

// ── quill prompt ──
program
  .command("prompt")
  .alias("show")
  .description("Show the revision prompt generated from annotations")
  .option("-c, --copy", "Copy prompt to clipboard instead of printing")
  .action(async (cmdOpts) => {
    const opts = program.opts();
    try {
      await promptCommand({
        json: opts.json,
        quiet: opts.quiet,
        copy: cmdOpts.copy,
      });
    } catch (err) {
      handleError(err, opts.json);
    }
  });

// ── quill annotations ──
program
  .command("annotations")
  .alias("ann")
  .description("List document annotations with filters")
  .option(
    "-s, --severity <level>",
    "Filter by severity (must-fix, should-fix, consider)"
  )
  .option(
    "--category <cat>",
    "Filter by category (VOICE, CLARITY, STRUCTURE, EXPAND, CONDENSE, REPHRASE)"
  )
  .option("--resolved", "Include resolved annotations", false)
  .action(async (cmdOpts) => {
    const opts = program.opts();
    try {
      await annotationsCommand({
        json: opts.json,
        quiet: opts.quiet,
        severity: cmdOpts.severity as AnnotationSeverity | undefined,
        category: cmdOpts.category as AnnotationCategory | undefined,
        resolved: cmdOpts.resolved,
      });
    } catch (err) {
      handleError(err, opts.json);
    }
  });

// ── quill edit ──
program
  .command("edit")
  .alias("claude")
  .description("Open Claude Code with the current prompt")
  .option("--dry-run", "Preview without launching Claude Code", false)
  .action(async (cmdOpts) => {
    const opts = program.opts();
    try {
      await editCommand({
        json: opts.json,
        quiet: opts.quiet,
        dryRun: cmdOpts.dryRun,
      });
    } catch (err) {
      handleError(err, opts.json);
    }
  });

// ── quill watch ──
program
  .command("watch")
  .description("Watch for document changes and emit events")
  .action(async () => {
    const opts = program.opts();
    try {
      await watchCommand({ json: opts.json, quiet: opts.quiet });
    } catch (err) {
      handleError(err, opts.json);
    }
  });

// ── quill learn ──
program
  .command("learn")
  .description("Output comprehensive guide for AI agents")
  .action(async () => {
    const opts = program.opts();
    try {
      await learnCommand({ json: opts.json, quiet: opts.quiet });
    } catch (err) {
      handleError(err, opts.json);
    }
  });

// ── quill mcp serve ──
const mcp = program
  .command("mcp")
  .description("MCP server management");

mcp
  .command("serve")
  .description("Start MCP server (stdio transport)")
  .action(async () => {
    try {
      await startMcpServer();
    } catch (err) {
      // MCP server errors go to stderr (no --json here, it's stdio transport)
      process.stderr.write(
        `[quill-mcp] Fatal: ${err instanceof Error ? err.message : String(err)}\n`
      );
      process.exit(1);
    }
  });

// ── Default command: show status ──
program.action(async () => {
  const opts = program.opts();
  try {
    await statusCommand({ json: opts.json, quiet: opts.quiet });
  } catch (err) {
    handleError(err, opts.json);
  }
});

program.parse();
