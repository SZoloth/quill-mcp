/**
 * quill learn — Agent bootstrap guide.
 *
 * Outputs a comprehensive guide for AI agents to understand Quill's
 * capabilities, tools, and workflows in a single call.
 */

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { OutputOptions } from "../lib/output.js";

export async function learnCommand(opts: OutputOptions): Promise<void> {
  const version = loadVersion();

  const guide = {
    name: "quill",
    version,
    description:
      "Bi-directional AI writing assistant. Agents read annotated documents, " +
      "respond to feedback, and push revisions — all through CLI or MCP.",

    cliCommands: [
      {
        name: "quill status",
        description: "Document health check: title, word count, annotation breakdown",
        flags: ["--json"],
      },
      {
        name: "quill prompt",
        description: "Show the revision prompt generated from annotations",
        flags: ["--json", "--copy"],
      },
      {
        name: "quill annotations",
        description: "List annotations with severity and category filters",
        flags: [
          "--json",
          "--severity <must-fix|should-fix|consider>",
          "--category <VOICE|CLARITY|STRUCTURE|EXPAND|CONDENSE|REPHRASE>",
          "--resolved",
        ],
      },
      {
        name: "quill edit",
        description: "Open Claude Code with the current prompt",
        flags: ["--dry-run"],
      },
      {
        name: "quill watch",
        description: "Watch for document changes, emit events",
        flags: ["--json"],
      },
      {
        name: "quill mcp serve",
        description: "Start MCP server (stdio transport, used by Claude Code / Cursor)",
        flags: [],
      },
    ],

    mcpTools: [
      { name: "quill_get_document", description: "Full document + annotations + prompt" },
      { name: "quill_get_annotations", description: "Filtered annotations list" },
      { name: "quill_get_prompt", description: "Ready-to-use revision prompt" },
      { name: "quill_get_preserved_facts", description: "Facts that must survive revision" },
      { name: "quill_status", description: "Quick health check" },
      { name: "quill_get_agent_responses", description: "Previous agent activity" },
      { name: "quill_respond_to_annotation", description: "Respond: resolve/clarify/suggest/reject" },
      { name: "quill_resolve_annotation", description: "Mark annotation as addressed" },
      { name: "quill_add_annotation", description: "Add agent feedback to document" },
      { name: "quill_update_document", description: "Push revised content back" },
    ],

    workflow: [
      "1. User annotates a draft in Quill (macOS app, TUI, or web)",
      "2. Agent reads annotations: quill status --json → quill annotations --json",
      "3. Agent works on revisions using the prompt",
      "4. Agent pushes changes back via MCP (quill_update_document) or writes to ~/.quill/",
      "5. User reviews agent responses in Quill sidebar with accept/reject controls",
    ],

    stateDirectory: "~/.quill/",
    stateFiles: {
      "document.json": "Export format — app writes, CLI/MCP reads",
      "state.json": "Quill app internal state",
      "agent-response.json": "Agent responses — MCP writes, app reads",
    },

    annotationCategories: [
      "VOICE", "CLARITY", "STRUCTURE", "EXPAND", "CONDENSE", "REPHRASE",
    ],

    severityLevels: ["must-fix", "should-fix", "consider"],

    quickStart: [
      "quill status --json          # Check what's loaded",
      "quill annotations --json     # See all feedback",
      "quill prompt                 # Get the revision prompt",
      "quill edit                   # Open Claude Code with prompt",
    ],
  };

  if (opts.json) {
    console.log(JSON.stringify(guide, null, 2));
    return;
  }

  // Human-readable markdown output
  console.log(`# quill v${guide.version}\n`);
  console.log(`${guide.description}\n`);

  console.log("## CLI commands\n");
  for (const cmd of guide.cliCommands) {
    const flags = cmd.flags.length > 0 ? `  [${cmd.flags.join(", ")}]` : "";
    console.log(`  ${cmd.name}${flags}`);
    console.log(`    ${cmd.description}\n`);
  }

  console.log("## MCP tools\n");
  for (const tool of guide.mcpTools) {
    console.log(`  ${tool.name}`);
    console.log(`    ${tool.description}\n`);
  }

  console.log("## Workflow\n");
  for (const step of guide.workflow) {
    console.log(`  ${step}`);
  }
  console.log();

  console.log("## Quick start\n");
  for (const cmd of guide.quickStart) {
    console.log(`  ${cmd}`);
  }
}

function loadVersion(): string {
  try {
    const __dirname = dirname(fileURLToPath(import.meta.url));
    const pkgPath = join(__dirname, "..", "..", "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}
