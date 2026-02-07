/**
 * quill prompt — Show or copy the revision prompt.
 *
 * Human output:  Raw prompt text (pipeable)
 * JSON output:   { prompt, wordCount, annotationCount }
 */

import { spawn } from "node:child_process";
import { QuillStore } from "../store.js";
import { CLIError, EXIT_CODES } from "../lib/errors.js";
import { debug } from "../lib/logger.js";
import type { OutputOptions } from "../lib/output.js";

interface PromptOptions extends OutputOptions {
  copy?: boolean;
}

export async function promptCommand(opts: PromptOptions): Promise<void> {
  const store = new QuillStore();
  debug("Loading document for prompt");

  const doc = await store.getDocument();
  if (!doc) {
    throw new CLIError(
      "No document loaded. Open a file in Quill first.",
      EXIT_CODES.NO_DOCUMENT
    );
  }

  if (!doc.prompt) {
    throw new CLIError(
      "No prompt generated. Export from Quill (Cmd+Shift+E) first.",
      EXIT_CODES.NO_DOCUMENT
    );
  }

  if (opts.copy) {
    await copyToClipboard(doc.prompt);
    if (!opts.quiet) {
      process.stderr.write("Prompt copied to clipboard\n");
    }
    return;
  }

  if (opts.json) {
    console.log(
      JSON.stringify({
        prompt: doc.prompt,
        wordCount: doc.wordCount,
        annotationCount: doc.annotations.filter((a) => !a.isResolved).length,
      })
    );
    return;
  }

  console.log(doc.prompt);
}

function copyToClipboard(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const pbcopy = spawn("pbcopy", [], {
      stdio: ["pipe", "inherit", "inherit"],
    });
    pbcopy.stdin.write(text);
    pbcopy.stdin.end();
    pbcopy.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new CLIError("Failed to copy to clipboard"));
    });
    pbcopy.on("error", () =>
      reject(new CLIError("pbcopy not found (macOS only)"))
    );
  });
}
