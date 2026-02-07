/**
 * quill annotations — List document annotations.
 *
 * Human output:  Numbered list with severity badges
 * JSON output:   Full annotation objects with counts
 */

import { QuillStore } from "../store.js";
import { CLIError, EXIT_CODES } from "../lib/errors.js";
import { debug } from "../lib/logger.js";
import type { OutputOptions } from "../lib/output.js";
import type { AnnotationCategory, AnnotationSeverity } from "../types.js";

interface AnnotationsOptions extends OutputOptions {
  severity?: AnnotationSeverity;
  category?: AnnotationCategory;
  resolved?: boolean;
}

export async function annotationsCommand(
  opts: AnnotationsOptions
): Promise<void> {
  const store = new QuillStore();
  debug("Loading annotations");

  const doc = await store.getDocument();
  if (!doc) {
    throw new CLIError(
      "No document loaded. Open a file in Quill first.",
      EXIT_CODES.NO_DOCUMENT
    );
  }

  let annotations = doc.annotations;

  if (!opts.resolved) {
    annotations = annotations.filter((a) => !a.isResolved);
  }
  if (opts.severity) {
    annotations = annotations.filter((a) => a.severity === opts.severity);
  }
  if (opts.category) {
    annotations = annotations.filter((a) => a.category === opts.category);
  }

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          total: annotations.length,
          bySeverity: {
            "must-fix": annotations.filter((a) => a.severity === "must-fix")
              .length,
            "should-fix": annotations.filter(
              (a) => a.severity === "should-fix"
            ).length,
            consider: annotations.filter((a) => a.severity === "consider")
              .length,
          },
          annotations,
        },
        null,
        2
      )
    );
    return;
  }

  // Human-readable
  if (annotations.length === 0) {
    console.log("No annotations found.");
    return;
  }

  console.log(`${annotations.length} annotation(s):\n`);
  for (const [i, ann] of annotations.entries()) {
    const badge = severityBadge(ann.severity);
    const cat = ann.category ? ` [${ann.category}]` : "";
    const preview =
      ann.text.length > 50 ? ann.text.slice(0, 50) + "..." : ann.text;
    console.log(`  ${i + 1}. ${badge}${cat} "${preview}"`);
    console.log(`     ${ann.comment}`);
  }
}

function severityBadge(severity: string): string {
  switch (severity) {
    case "must-fix":
      return "[MUST]";
    case "should-fix":
      return "[SHOULD]";
    case "consider":
      return "[CONSIDER]";
    default:
      return `[${severity}]`;
  }
}
