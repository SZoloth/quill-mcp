/**
 * quill status — Quick document health check.
 *
 * Human output:  Title, word count, annotation breakdown
 * JSON output:   Full status object with counts and severity breakdown
 */

import { QuillStore } from "../store.js";
import { CLIError, EXIT_CODES } from "../lib/errors.js";
import { debug } from "../lib/logger.js";
import type { OutputOptions } from "../lib/output.js";

export async function statusCommand(opts: OutputOptions): Promise<void> {
  const store = new QuillStore();
  debug("Reading document from", store.paths.document);

  const doc = await store.getDocument();
  const agentResponses = await store.getAgentResponses();

  if (!doc) {
    if (opts.json) {
      console.log(
        JSON.stringify({
          status: "no_document",
          message: "No document loaded. Open a file in Quill first.",
          paths: store.paths,
        })
      );
      return;
    }
    throw new CLIError(
      "No document loaded. Open a file in Quill first.",
      EXIT_CODES.NO_DOCUMENT
    );
  }

  const unresolved = doc.annotations.filter((a) => !a.isResolved);
  const resolved = doc.annotations.filter((a) => a.isResolved);

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          status: "active",
          document: {
            title: doc.title,
            filename: doc.filename,
            filepath: doc.filepath,
            wordCount: doc.wordCount,
          },
          annotations: {
            total: doc.annotations.length,
            unresolved: unresolved.length,
            resolved: resolved.length,
            bySeverity: {
              "must-fix": unresolved.filter((a) => a.severity === "must-fix")
                .length,
              "should-fix": unresolved.filter(
                (a) => a.severity === "should-fix"
              ).length,
              consider: unresolved.filter((a) => a.severity === "consider")
                .length,
            },
          },
          agentActivity: {
            hasResponses: !!agentResponses,
            responseCount:
              agentResponses?.annotationResponses.length ?? 0,
            documentUpdateCount:
              agentResponses?.documentUpdates.length ?? 0,
            lastUpdated: agentResponses?.lastUpdated ?? null,
          },
        },
        null,
        2
      )
    );
    return;
  }

  // Human-readable output
  const title = doc.title || doc.filename || "Untitled";
  console.log(`${title}`);
  console.log(`  ${doc.wordCount} words`);

  if (doc.filepath) {
    console.log(`  ${doc.filepath}`);
  }

  if (unresolved.length === 0 && resolved.length === 0) {
    console.log(`  No annotations`);
  } else {
    const parts: string[] = [];
    if (unresolved.length > 0) parts.push(`${unresolved.length} unresolved`);
    if (resolved.length > 0) parts.push(`${resolved.length} resolved`);
    console.log(`  ${parts.join(", ")}`);

    const mustFix = unresolved.filter((a) => a.severity === "must-fix").length;
    const shouldFix = unresolved.filter(
      (a) => a.severity === "should-fix"
    ).length;
    const consider = unresolved.filter(
      (a) => a.severity === "consider"
    ).length;

    if (mustFix > 0 || shouldFix > 0 || consider > 0) {
      const severity: string[] = [];
      if (mustFix > 0) severity.push(`${mustFix} must-fix`);
      if (shouldFix > 0) severity.push(`${shouldFix} should-fix`);
      if (consider > 0) severity.push(`${consider} consider`);
      console.log(`  Severity: ${severity.join(", ")}`);
    }
  }

  if (agentResponses && agentResponses.annotationResponses.length > 0) {
    console.log(
      `  Agent: ${agentResponses.annotationResponses.length} response(s)`
    );
  }
}
