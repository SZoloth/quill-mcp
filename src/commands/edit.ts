/**
 * quill edit — Open Claude Code with the current Quill prompt.
 */

import { spawn } from "node:child_process";
import { QuillStore } from "../store.js";
import { CLIError, EXIT_CODES } from "../lib/errors.js";
import { debug } from "../lib/logger.js";
import type { OutputOptions } from "../lib/output.js";

interface EditOptions extends OutputOptions {
  dryRun?: boolean;
}

export async function editCommand(opts: EditOptions): Promise<void> {
  const store = new QuillStore();
  debug("Loading document for Claude Code handoff");

  const doc = await store.getDocument();
  if (!doc) {
    throw new CLIError(
      "No document loaded. Open a file in Quill first.",
      EXIT_CODES.NO_DOCUMENT
    );
  }

  const unresolvedCount = doc.annotations.filter((a) => !a.isResolved).length;
  if (unresolvedCount === 0) {
    if (opts.json) {
      console.log(JSON.stringify({ status: "no_annotations" }));
      return;
    }
    console.log("No unresolved annotations to process.");
    return;
  }

  const prompt = `${doc.prompt ?? "Revise this document."}\n\n## Full Document Content\n\n\`\`\`\n${doc.content}\n\`\`\``;

  if (opts.dryRun) {
    if (opts.json) {
      console.log(
        JSON.stringify({
          command: "claude",
          args: ["-p", "(prompt text)"],
          promptLength: prompt.length,
          annotationCount: unresolvedCount,
        })
      );
    } else {
      console.log(`Would open Claude Code with ${unresolvedCount} annotation(s)`);
      console.log(`Prompt length: ${prompt.length} chars`);
    }
    return;
  }

  if (!opts.quiet) {
    process.stderr.write(
      `Opening Claude Code with ${unresolvedCount} annotation(s)...\n`
    );
  }

  const claude = spawn("claude", ["-p", prompt], { stdio: "inherit" });

  claude.on("error", () => {
    throw new CLIError(
      "Failed to launch Claude Code. Make sure 'claude' is in your PATH."
    );
  });
}
