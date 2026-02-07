/**
 * Quill MCP Server — extracted from index.ts for CLI-first architecture.
 *
 * Called via `quill mcp serve` or directly by the supervisor wrapper.
 * Transport: stdio (launched by Claude Code, Cursor, etc.)
 * State: ~/.quill/ directory (shared with Quill macOS app, quill-tui, quill-web)
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { QuillStore } from "../store.js";

export async function startMcpServer(): Promise<void> {
  const store = new QuillStore();

  const server = new McpServer({
    name: "quill",
    version: "1.0.0",
  });

  // ════════════════════════════════════════════════════════════════
  // READ TOOLS — Agent reads from Quill
  // ════════════════════════════════════════════════════════════════

  server.tool(
    "quill_get_document",
    "Get the current document from Quill including content, annotations, and revision prompt. " +
      "This is the primary tool for understanding what the user is working on and what feedback they've given.",
    {},
    async () => {
      const doc = await store.getDocument();
      if (!doc) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No document is currently loaded in Quill. Ask the user to open a file in Quill first.",
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(doc, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    "quill_get_annotations",
    "Get annotations from the current Quill document, optionally filtered by severity or category. " +
      "Use this to see what feedback the user has marked up.",
    {
      severity: z
        .enum(["must-fix", "should-fix", "consider"])
        .optional()
        .describe("Filter by severity level"),
      category: z
        .enum([
          "VOICE",
          "CLARITY",
          "STRUCTURE",
          "EXPAND",
          "CONDENSE",
          "REPHRASE",
        ])
        .optional()
        .describe("Filter by annotation category"),
      includeResolved: z
        .boolean()
        .optional()
        .default(false)
        .describe("Include resolved annotations"),
    },
    async ({ severity, category, includeResolved }) => {
      const doc = await store.getDocument();
      if (!doc) {
        return {
          content: [
            { type: "text" as const, text: "No document loaded in Quill." },
          ],
        };
      }

      let annotations = doc.annotations;

      if (!includeResolved) {
        annotations = annotations.filter((a) => !a.isResolved);
      }
      if (severity) {
        annotations = annotations.filter((a) => a.severity === severity);
      }
      if (category) {
        annotations = annotations.filter((a) => a.category === category);
      }

      const summary = {
        total: annotations.length,
        bySeverity: {
          "must-fix": annotations.filter((a) => a.severity === "must-fix")
            .length,
          "should-fix": annotations.filter(
            (a) => a.severity === "should-fix"
          ).length,
          consider: annotations.filter((a) => a.severity === "consider").length,
        },
        annotations,
      };

      return {
        content: [
          { type: "text" as const, text: JSON.stringify(summary, null, 2) },
        ],
      };
    }
  );

  server.tool(
    "quill_get_prompt",
    "Get the generated revision prompt from Quill. This is a ready-to-use prompt " +
      "that includes the document text and all unresolved annotations formatted for revision.",
    {},
    async () => {
      const doc = await store.getDocument();
      if (!doc) {
        return {
          content: [
            { type: "text" as const, text: "No document loaded in Quill." },
          ],
        };
      }

      if (!doc.prompt) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Document has no generated prompt. The user may need to export from Quill (Cmd+Shift+E).",
            },
          ],
        };
      }

      return {
        content: [{ type: "text" as const, text: doc.prompt }],
      };
    }
  );

  server.tool(
    "quill_get_preserved_facts",
    "Get the list of facts that must be preserved during any revision. " +
      "These are specific numbers, names, dates, and claims that should not be changed.",
    {},
    async () => {
      const doc = await store.getDocument();
      if (!doc || !doc.preservedFacts?.length) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No preserved facts found. The document may not have been analyzed yet.",
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `## Preserved facts (DO NOT modify these during revision)\n\n${doc.preservedFacts.map((f) => `- ${f}`).join("\n")}`,
          },
        ],
      };
    }
  );

  server.tool(
    "quill_status",
    "Quick status check: is Quill running? Is a document loaded? How many annotations?",
    {},
    async () => {
      const doc = await store.getDocument();
      const agentResponses = await store.getAgentResponses();

      if (!doc) {
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  status: "no_document",
                  message:
                    "No document loaded in Quill. The user needs to open a file.",
                  paths: store.paths,
                },
                null,
                2
              ),
            },
          ],
        };
      }

      const unresolved = doc.annotations.filter((a) => !a.isResolved);
      const resolved = doc.annotations.filter((a) => a.isResolved);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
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
                    "must-fix": unresolved.filter(
                      (a) => a.severity === "must-fix"
                    ).length,
                    "should-fix": unresolved.filter(
                      (a) => a.severity === "should-fix"
                    ).length,
                    consider: unresolved.filter(
                      (a) => a.severity === "consider"
                    ).length,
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
            ),
          },
        ],
      };
    }
  );

  // ════════════════════════════════════════════════════════════════
  // WRITE TOOLS — Agent writes back to Quill
  // ════════════════════════════════════════════════════════════════

  server.tool(
    "quill_respond_to_annotation",
    "Respond to a specific annotation. Use this to acknowledge feedback, ask for clarification, " +
      "or suggest a replacement. The user will see your response in Quill.",
    {
      annotationId: z.string().describe("The annotation ID to respond to"),
      action: z
        .enum(["resolve", "clarify", "suggest", "reject", "acknowledge"])
        .describe(
          "resolve: mark as addressed. clarify: ask the user a question. suggest: propose replacement text. reject: explain why you disagree. acknowledge: mark as seen, working on it."
        ),
      message: z
        .string()
        .describe(
          "Your response message (what you did, what you need, etc.)"
        ),
      suggestedText: z
        .string()
        .optional()
        .describe(
          "When action is 'suggest', provide the replacement text for the annotated passage"
        ),
    },
    async ({ annotationId, action, message, suggestedText }) => {
      try {
        await store.addAnnotationResponse({
          annotationId,
          action: action as any,
          message,
          suggestedText,
          timestamp: new Date().toISOString(),
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Response recorded for annotation ${annotationId}: [${action}] ${message}`,
            },
          ],
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Failed to respond: ${err.message}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "quill_resolve_annotation",
    "Mark an annotation as resolved (addressed). Use after you've made the change the annotation requested.",
    {
      annotationId: z.string().describe("The annotation ID to resolve"),
      message: z
        .string()
        .optional()
        .default("Addressed")
        .describe("Brief note about what was done"),
    },
    async ({ annotationId, message }) => {
      try {
        await store.addAnnotationResponse({
          annotationId,
          action: "resolve",
          message,
          timestamp: new Date().toISOString(),
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Annotation ${annotationId} marked as resolved: ${message}`,
            },
          ],
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Failed to resolve: ${err.message}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "quill_add_annotation",
    "Add a new annotation to the document. Use this to point out issues you've noticed " +
      "or to suggest improvements the user should consider.",
    {
      startOffset: z
        .number()
        .describe("Character offset where the issue starts"),
      endOffset: z
        .number()
        .describe("Character offset where the issue ends"),
      text: z.string().describe("The text being annotated (for display)"),
      category: z
        .enum([
          "VOICE",
          "CLARITY",
          "STRUCTURE",
          "EXPAND",
          "CONDENSE",
          "REPHRASE",
        ])
        .optional()
        .describe("Category of the feedback"),
      severity: z
        .enum(["must-fix", "should-fix", "consider"])
        .default("should-fix")
        .describe("How important is this feedback"),
      comment: z.string().describe("Your feedback or suggestion"),
    },
    async ({ startOffset, endOffset, text, category, severity, comment }) => {
      try {
        const id = await store.addAnnotation({
          text,
          startOffset,
          endOffset,
          category,
          severity,
          comment,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Annotation added (${id}): [${severity}] ${comment}`,
            },
          ],
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Failed to add annotation: ${err.message}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "quill_update_document",
    "Push revised document content back to Quill. Use this after making edits " +
      "to send the updated text back. Specify which annotations your changes address.",
    {
      content: z.string().describe("The full revised document content"),
      summary: z
        .string()
        .describe("Brief summary of what was changed (shown to user)"),
      addressedAnnotationIds: z
        .array(z.string())
        .default([])
        .describe("IDs of annotations this revision addresses"),
    },
    async ({ content, summary, addressedAnnotationIds }) => {
      try {
        await store.updateDocumentContent(
          content,
          summary,
          addressedAnnotationIds
        );

        return {
          content: [
            {
              type: "text" as const,
              text: `Document updated. ${summary}\nAddressed ${addressedAnnotationIds.length} annotation(s).`,
            },
          ],
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Failed to update document: ${err.message}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "quill_get_agent_responses",
    "View all previous agent responses and document updates. Useful for seeing " +
      "what's already been addressed in this editing session.",
    {},
    async () => {
      const responses = await store.getAgentResponses();

      if (!responses) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No agent responses recorded yet for this document.",
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(responses, null, 2),
          },
        ],
      };
    }
  );

  // ════════════════════════════════════════════════════════════════
  // REAL-TIME SYNC — Watch mode, acknowledge, threaded replies
  // ════════════════════════════════════════════════════════════════

  server.tool(
    "quill_watch_annotations",
    "Block until new annotations appear in Quill, then return the batch. " +
      "Use in a loop for hands-free feedback processing — the agent automatically " +
      "picks up new annotations as the user creates them. After detecting the first " +
      "new annotation, waits for a batch window to collect more before returning.",
    {
      timeoutSeconds: z
        .number()
        .min(5)
        .max(300)
        .optional()
        .default(120)
        .describe("Max seconds to wait before returning empty (default 120)"),
      batchWindowSeconds: z
        .number()
        .min(1)
        .max(60)
        .optional()
        .default(5)
        .describe(
          "After first new annotation, wait this many seconds for more (default 5)"
        ),
    },
    async ({ timeoutSeconds, batchWindowSeconds }) => {
      const newAnnotations = await store.waitForAnnotations(
        timeoutSeconds * 1000,
        batchWindowSeconds * 1000
      );

      if (newAnnotations.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify({
                status: "timeout",
                message: `No new annotations after ${timeoutSeconds}s`,
                count: 0,
                annotations: [],
              }),
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                status: "new_annotations",
                count: newAnnotations.length,
                annotations: newAnnotations,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "quill_acknowledge",
    "Mark an annotation as acknowledged — tells the user you've seen their feedback " +
      "and will address it. Use this before starting work on an annotation.",
    {
      annotationId: z.string().describe("The annotation ID to acknowledge"),
      message: z
        .string()
        .optional()
        .default("Acknowledged — working on it")
        .describe("Brief note (shown to user)"),
    },
    async ({ annotationId, message }) => {
      try {
        await store.addAnnotationResponse({
          annotationId,
          action: "acknowledge",
          message,
          timestamp: new Date().toISOString(),
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Acknowledged annotation ${annotationId}: ${message}`,
            },
          ],
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Failed to acknowledge: ${err.message}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "quill_reply",
    "Add a reply to an annotation's conversation thread. Use this to ask clarifying " +
      "questions or provide updates. The user can reply back, creating a multi-turn " +
      "conversation anchored to the specific text passage.",
    {
      annotationId: z.string().describe("The annotation ID to reply on"),
      message: z.string().describe("Your reply message"),
    },
    async ({ annotationId, message }) => {
      try {
        const msgId = await store.addThreadMessage(annotationId, {
          role: "agent",
          message,
        });

        // Also record as a clarify response so the macOS app picks it up
        await store.addAnnotationResponse({
          annotationId,
          action: "clarify",
          message,
          timestamp: new Date().toISOString(),
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Reply added to annotation ${annotationId} (thread message ${msgId}): ${message}`,
            },
          ],
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Failed to reply: ${err.message}`,
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "quill_get_thread",
    "Get the full conversation thread for an annotation. Returns all messages " +
      "from both the human and agent in chronological order.",
    {
      annotationId: z
        .string()
        .describe("The annotation ID to get the thread for"),
    },
    async ({ annotationId }) => {
      const thread = await store.getThread(annotationId);

      if (!thread || thread.messages.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No conversation thread for annotation ${annotationId}.`,
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(thread, null, 2),
          },
        ],
      };
    }
  );

  // ════════════════════════════════════════════════════════════════
  // RESOURCES
  // ════════════════════════════════════════════════════════════════

  server.resource(
    "quill-document",
    "quill://document",
    { description: "Current Quill document content and annotations" },
    async () => {
      const doc = await store.getDocument();
      return {
        contents: [
          {
            uri: "quill://document",
            mimeType: "application/json",
            text: doc
              ? JSON.stringify(doc, null, 2)
              : '{"status": "no_document"}',
          },
        ],
      };
    }
  );

  server.resource(
    "quill-agent-responses",
    "quill://agent-responses",
    { description: "Agent responses to annotations and document updates" },
    async () => {
      const responses = await store.getAgentResponses();
      return {
        contents: [
          {
            uri: "quill://agent-responses",
            mimeType: "application/json",
            text: responses
              ? JSON.stringify(responses, null, 2)
              : '{"status": "no_responses"}',
          },
        ],
      };
    }
  );

  // ════════════════════════════════════════════════════════════════
  // PROMPTS
  // ════════════════════════════════════════════════════════════════

  server.prompt(
    "quill-revise",
    "Generate a revision prompt from the current Quill annotations",
    {},
    async () => {
      const doc = await store.getDocument();
      if (!doc) {
        return {
          messages: [
            {
              role: "user" as const,
              content: {
                type: "text" as const,
                text: "No document is loaded in Quill.",
              },
            },
          ],
        };
      }

      const unresolved = doc.annotations.filter((a) => !a.isResolved);
      const prompt =
        doc.prompt ??
        `Revise the following document based on ${unresolved.length} annotation(s).`;

      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `${prompt}\n\n## Document Content\n\n${doc.content}\n\n## Annotations\n\n${JSON.stringify(unresolved, null, 2)}${doc.preservedFacts?.length ? `\n\n## Preserved Facts (DO NOT change)\n\n${doc.preservedFacts.map((f) => `- ${f}`).join("\n")}` : ""}`,
            },
          },
        ],
      };
    }
  );

  server.prompt(
    "quill-humanize",
    "Analyze and humanize the current document, addressing annotations",
    {},
    async () => {
      const doc = await store.getDocument();
      if (!doc) {
        return {
          messages: [
            {
              role: "user" as const,
              content: {
                type: "text" as const,
                text: "No document is loaded in Quill.",
              },
            },
          ],
        };
      }

      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `You are a writing editor. The author has annotated their draft in Quill with specific feedback. Your job is to revise the document addressing each annotation while preserving the author's voice and all factual content.

## Document: ${doc.title ?? doc.filename ?? "Untitled"}
Word count: ${doc.wordCount}

## Author's Annotations

${doc.annotations
  .filter((a) => !a.isResolved)
  .map(
    (a, i) =>
      `${i + 1}. [${a.severity}]${a.category ? ` [${a.category}]` : ""} "${a.text.slice(0, 60)}${a.text.length > 60 ? "..." : ""}"
   Feedback: ${a.comment}`
  )
  .join("\n\n")}

${doc.preservedFacts?.length ? `## Preserved Facts (DO NOT change these)\n\n${doc.preservedFacts.map((f) => `- ${f}`).join("\n")}` : ""}

## Full Document

${doc.content}

## Instructions

1. Address each annotation in order of severity (must-fix first)
2. Preserve the author's voice — don't make it sound more "professional" unless asked
3. Keep all facts, numbers, and names exactly as they are
4. For each change, note what you modified and which annotation it addresses
5. After revising, use quill_update_document to push the revised content back to Quill
6. Use quill_resolve_annotation for each annotation you've addressed`,
            },
          },
        ],
      };
    }
  );

  // ════════════════════════════════════════════════════════════════
  // START SERVER
  // ════════════════════════════════════════════════════════════════

  store.startWatching();
  store.onChange((event) => {
    process.stderr.write(
      `[quill-mcp] ${event} changed at ${new Date().toISOString()}\n`
    );
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.stderr.write("[quill-mcp] Server started. Watching ~/.quill/\n");

  process.on("SIGINT", () => {
    store.stopWatching();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    store.stopWatching();
    process.exit(0);
  });
}
