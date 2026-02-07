#!/usr/bin/env node

/**
 * Quill MCP Supervisor — crash-resilient wrapper for the MCP server.
 *
 * Spawns `quill mcp serve` and restarts on crash with exponential backoff.
 * Rate-limited to MAX_RESTARTS within RESTART_WINDOW_MS to prevent runaway loops.
 *
 * Usage:
 *   In Claude Code config:  { "command": "node", "args": ["/path/to/bin/quill-mcp.js"] }
 *   In Cursor MCP settings: same
 */

import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(__dirname, "..", "dist", "cli.js");

const MAX_RESTARTS = 5;
const RESTART_WINDOW_MS = 60_000;
const INITIAL_DELAY_MS = 1000;
const MAX_DELAY_MS = 30_000;

class MCPWrapper {
  constructor() {
    this.restartTimestamps = [];
    this.delay = INITIAL_DELAY_MS;
    this.child = null;
    this.shuttingDown = false;
  }

  start() {
    const now = Date.now();
    this.restartTimestamps = this.restartTimestamps.filter(
      (ts) => now - ts < RESTART_WINDOW_MS
    );

    if (this.restartTimestamps.length >= MAX_RESTARTS) {
      process.stderr.write(
        `[quill-mcp] Aborting: ${MAX_RESTARTS} restarts in ${RESTART_WINDOW_MS / 1000}s\n`
      );
      process.exit(1);
    }

    process.stderr.write("[quill-mcp] Starting server...\n");

    this.child = spawn("node", [CLI_PATH, "mcp", "serve"], {
      stdio: "inherit",
      env: { ...process.env, QUILL_MCP_WRAPPER: "true" },
    });

    this.child.on("exit", (code, signal) => {
      if (this.shuttingDown) return process.exit(code || 0);
      if (code === 0 || signal === "SIGINT" || signal === "SIGTERM") {
        process.exit(code || 0);
      }
      this.handleCrash(code, signal);
    });

    this.child.on("error", (err) => {
      process.stderr.write(`[quill-mcp] Launch failed: ${err.message}\n`);
      this.handleCrash(1);
    });
  }

  handleCrash(code, signal) {
    process.stderr.write(
      `[quill-mcp] Crashed (code ${code}${signal ? `, signal ${signal}` : ""}). ` +
        `Restarting in ${this.delay}ms...\n`
    );
    this.restartTimestamps.push(Date.now());
    setTimeout(() => {
      this.delay = Math.min(this.delay * 2, MAX_DELAY_MS);
      this.start();
    }, this.delay);
  }

  shutdown() {
    this.shuttingDown = true;
    if (this.child && !this.child.killed) {
      this.child.kill("SIGTERM");
    }
  }
}

const wrapper = new MCPWrapper();
wrapper.start();

process.on("SIGINT", () => wrapper.shutdown());
process.on("SIGTERM", () => wrapper.shutdown());
