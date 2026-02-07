/**
 * quill watch — Watch ~/.quill/document.json for changes.
 *
 * Emits JSON events in --json mode, macOS notifications otherwise.
 */

import { statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { QuillStore } from "../store.js";
import { debug, info } from "../lib/logger.js";
import type { OutputOptions } from "../lib/output.js";

export async function watchCommand(opts: OutputOptions): Promise<void> {
  const store = new QuillStore();
  const docPath = store.paths.document;

  if (!opts.quiet) {
    info(`Watching ${docPath} for changes...`);
    info("Press Ctrl+C to stop\n");
  }

  let lastMtime = 0;

  const check = async () => {
    try {
      const s = statSync(docPath);
      const mtime = s.mtimeMs;

      if (lastMtime > 0 && mtime !== lastMtime) {
        debug("Document changed, reloading");
        const doc = await store.getDocument();
        const count = doc?.annotations.filter((a) => !a.isResolved).length ?? 0;
        const title = doc?.title ?? doc?.filename ?? "Untitled";

        if (opts.json) {
          console.log(
            JSON.stringify({
              event: "document_changed",
              timestamp: new Date().toISOString(),
              title,
              wordCount: doc?.wordCount ?? 0,
              unresolvedAnnotations: count,
            })
          );
        } else {
          const time = new Date().toLocaleTimeString();
          console.log(`[${time}] Updated: "${title}" — ${count} annotation(s)`);

          // macOS notification
          try {
            execFileSync("osascript", [
              "-e",
              `display notification "${count} annotation(s) ready" with title "Quill Updated"`,
            ]);
          } catch {
            // osascript may fail in non-GUI environments
          }
        }
      }

      lastMtime = mtime;
    } catch {
      // File may not exist yet
    }
  };

  // Check every 2 seconds
  setInterval(check, 2000);
  await check();
}
