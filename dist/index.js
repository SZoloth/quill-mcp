#!/usr/bin/env node
/**
 * Quill MCP Server
 *
 * Bi-directional MCP server for the Quill writing environment.
 * Agents can read documents and annotations, respond to feedback,
 * push revised content, and add their own annotations — all without
 * the user needing an API key.
 *
 * Transport: stdio (launched by Claude Code, Cursor, etc.)
 * State: ~/.quill/ directory (shared with Quill macOS app, quill-tui, quill-web)
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { QuillStore } from "./store.js";
const store = new QuillStore();
const server = new McpServer({
    name: "quill",
    version: "1.0.0",
});
// ════════════════════════════════════════════════════════════════
// READ TOOLS — Agent reads from Quill
// ════════════════════════════════════════════════════════════════
server.tool("quill_get_document", "Get the current document from Quill including content, annotations, and revision prompt. " +
    "This is the primary tool for understanding what the user is working on and what feedback they've given.", {}, async () => {
    const doc = await store.getDocument();
    if (!doc) {
        return {
            content: [
                {
                    type: "text",
                    text: "No document is currently loaded in Quill. Ask the user to open a file in Quill first.",
                },
            ],
        };
    }
    return {
        content: [
            {
                type: "text",
                text: JSON.stringify(doc, null, 2),
            },
        ],
    };
});
server.tool("quill_get_annotations", "Get annotations from the current Quill document, optionally filtered by severity or category. " +
    "Use this to see what feedback the user has marked up.", {
    severity: z
        .enum(["must-fix", "should-fix", "consider"])
        .optional()
        .describe("Filter by severity level"),
    category: z
        .enum(["VOICE", "CLARITY", "STRUCTURE", "EXPAND", "CONDENSE", "REPHRASE"])
        .optional()
        .describe("Filter by annotation category"),
    includeResolved: z
        .boolean()
        .optional()
        .default(false)
        .describe("Include resolved annotations"),
}, async ({ severity, category, includeResolved }) => {
    const doc = await store.getDocument();
    if (!doc) {
        return {
            content: [
                { type: "text", text: "No document loaded in Quill." },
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
            "must-fix": annotations.filter((a) => a.severity === "must-fix").length,
            "should-fix": annotations.filter((a) => a.severity === "should-fix")
                .length,
            consider: annotations.filter((a) => a.severity === "consider").length,
        },
        annotations,
    };
    return {
        content: [
            { type: "text", text: JSON.stringify(summary, null, 2) },
        ],
    };
});
server.tool("quill_get_prompt", "Get the generated revision prompt from Quill. This is a ready-to-use prompt " +
    "that includes the document text and all unresolved annotations formatted for revision.", {}, async () => {
    const doc = await store.getDocument();
    if (!doc) {
        return {
            content: [
                { type: "text", text: "No document loaded in Quill." },
            ],
        };
    }
    if (!doc.prompt) {
        return {
            content: [
                {
                    type: "text",
                    text: "Document has no generated prompt. The user may need to export from Quill (Cmd+Shift+E).",
                },
            ],
        };
    }
    return {
        content: [{ type: "text", text: doc.prompt }],
    };
});
server.tool("quill_get_preserved_facts", "Get the list of facts that must be preserved during any revision. " +
    "These are specific numbers, names, dates, and claims that should not be changed.", {}, async () => {
    const doc = await store.getDocument();
    if (!doc || !doc.preservedFacts?.length) {
        return {
            content: [
                {
                    type: "text",
                    text: "No preserved facts found. The document may not have been analyzed yet.",
                },
            ],
        };
    }
    return {
        content: [
            {
                type: "text",
                text: `## Preserved facts (DO NOT modify these during revision)\n\n${doc.preservedFacts.map((f) => `- ${f}`).join("\n")}`,
            },
        ],
    };
});
server.tool("quill_status", "Quick status check: is Quill running? Is a document loaded? How many annotations?", {}, async () => {
    const doc = await store.getDocument();
    const agentResponses = await store.getAgentResponses();
    if (!doc) {
        return {
            content: [
                {
                    type: "text",
                    text: JSON.stringify({
                        status: "no_document",
                        message: "No document loaded in Quill. The user needs to open a file.",
                        paths: store.paths,
                    }, null, 2),
                },
            ],
        };
    }
    const unresolved = doc.annotations.filter((a) => !a.isResolved);
    const resolved = doc.annotations.filter((a) => a.isResolved);
    return {
        content: [
            {
                type: "text",
                text: JSON.stringify({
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
                            "must-fix": unresolved.filter((a) => a.severity === "must-fix").length,
                            "should-fix": unresolved.filter((a) => a.severity === "should-fix").length,
                            consider: unresolved.filter((a) => a.severity === "consider")
                                .length,
                        },
                    },
                    agentActivity: {
                        hasResponses: !!agentResponses,
                        responseCount: agentResponses?.annotationResponses.length ?? 0,
                        documentUpdateCount: agentResponses?.documentUpdates.length ?? 0,
                        lastUpdated: agentResponses?.lastUpdated ?? null,
                    },
                }, null, 2),
            },
        ],
    };
});
// ════════════════════════════════════════════════════════════════
// WRITE TOOLS — Agent writes back to Quill
// ════════════════════════════════════════════════════════════════
server.tool("quill_respond_to_annotation", "Respond to a specific annotation. Use this to acknowledge feedback, ask for clarification, " +
    "or suggest a replacement. The user will see your response in Quill.", {
    annotationId: z.string().describe("The annotation ID to respond to"),
    action: z
        .enum(["resolve", "clarify", "suggest", "reject"])
        .describe("resolve: mark as addressed. clarify: ask the user a question. suggest: propose replacement text. reject: explain why you disagree."),
    message: z
        .string()
        .describe("Your response message (what you did, what you need, etc.)"),
    suggestedText: z
        .string()
        .optional()
        .describe("When action is 'suggest', provide the replacement text for the annotated passage"),
}, async ({ annotationId, action, message, suggestedText }) => {
    try {
        await store.addAnnotationResponse({
            annotationId,
            action: action,
            message,
            suggestedText,
            timestamp: new Date().toISOString(),
        });
        return {
            content: [
                {
                    type: "text",
                    text: `Response recorded for annotation ${annotationId}: [${action}] ${message}`,
                },
            ],
        };
    }
    catch (err) {
        return {
            content: [
                {
                    type: "text",
                    text: `Failed to respond: ${err.message}`,
                },
            ],
            isError: true,
        };
    }
});
server.tool("quill_resolve_annotation", "Mark an annotation as resolved (addressed). Use after you've made the change the annotation requested.", {
    annotationId: z.string().describe("The annotation ID to resolve"),
    message: z
        .string()
        .optional()
        .default("Addressed")
        .describe("Brief note about what was done"),
}, async ({ annotationId, message }) => {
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
                    type: "text",
                    text: `Annotation ${annotationId} marked as resolved: ${message}`,
                },
            ],
        };
    }
    catch (err) {
        return {
            content: [
                {
                    type: "text",
                    text: `Failed to resolve: ${err.message}`,
                },
            ],
            isError: true,
        };
    }
});
server.tool("quill_add_annotation", "Add a new annotation to the document. Use this to point out issues you've noticed " +
    "or to suggest improvements the user should consider.", {
    startOffset: z.number().describe("Character offset where the issue starts"),
    endOffset: z.number().describe("Character offset where the issue ends"),
    text: z.string().describe("The text being annotated (for display)"),
    category: z
        .enum(["VOICE", "CLARITY", "STRUCTURE", "EXPAND", "CONDENSE", "REPHRASE"])
        .optional()
        .describe("Category of the feedback"),
    severity: z
        .enum(["must-fix", "should-fix", "consider"])
        .default("should-fix")
        .describe("How important is this feedback"),
    comment: z.string().describe("Your feedback or suggestion"),
}, async ({ startOffset, endOffset, text, category, severity, comment }) => {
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
                    type: "text",
                    text: `Annotation added (${id}): [${severity}] ${comment}`,
                },
            ],
        };
    }
    catch (err) {
        return {
            content: [
                {
                    type: "text",
                    text: `Failed to add annotation: ${err.message}`,
                },
            ],
            isError: true,
        };
    }
});
server.tool("quill_update_document", "Push revised document content back to Quill. Use this after making edits " +
    "to send the updated text back. Specify which annotations your changes address.", {
    content: z.string().describe("The full revised document content"),
    summary: z
        .string()
        .describe("Brief summary of what was changed (shown to user)"),
    addressedAnnotationIds: z
        .array(z.string())
        .default([])
        .describe("IDs of annotations this revision addresses"),
}, async ({ content, summary, addressedAnnotationIds }) => {
    try {
        await store.updateDocumentContent(content, summary, addressedAnnotationIds);
        return {
            content: [
                {
                    type: "text",
                    text: `Document updated. ${summary}\nAddressed ${addressedAnnotationIds.length} annotation(s).`,
                },
            ],
        };
    }
    catch (err) {
        return {
            content: [
                {
                    type: "text",
                    text: `Failed to update document: ${err.message}`,
                },
            ],
            isError: true,
        };
    }
});
server.tool("quill_get_agent_responses", "View all previous agent responses and document updates. Useful for seeing " +
    "what's already been addressed in this editing session.", {}, async () => {
    const responses = await store.getAgentResponses();
    if (!responses) {
        return {
            content: [
                {
                    type: "text",
                    text: "No agent responses recorded yet for this document.",
                },
            ],
        };
    }
    return {
        content: [
            { type: "text", text: JSON.stringify(responses, null, 2) },
        ],
    };
});
// ════════════════════════════════════════════════════════════════
// RESOURCES — Expose document as readable resource
// ════════════════════════════════════════════════════════════════
server.resource("quill-document", "quill://document", { description: "Current Quill document content and annotations" }, async () => {
    const doc = await store.getDocument();
    return {
        contents: [
            {
                uri: "quill://document",
                mimeType: "application/json",
                text: doc ? JSON.stringify(doc, null, 2) : '{"status": "no_document"}',
            },
        ],
    };
});
server.resource("quill-agent-responses", "quill://agent-responses", { description: "Agent responses to annotations and document updates" }, async () => {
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
});
// ════════════════════════════════════════════════════════════════
// PROMPTS — Reusable prompt templates
// ════════════════════════════════════════════════════════════════
server.prompt("quill-revise", "Generate a revision prompt from the current Quill annotations", {}, async () => {
    const doc = await store.getDocument();
    if (!doc) {
        return {
            messages: [
                {
                    role: "user",
                    content: {
                        type: "text",
                        text: "No document is loaded in Quill.",
                    },
                },
            ],
        };
    }
    const unresolved = doc.annotations.filter((a) => !a.isResolved);
    const prompt = doc.prompt ??
        `Revise the following document based on ${unresolved.length} annotation(s).`;
    return {
        messages: [
            {
                role: "user",
                content: {
                    type: "text",
                    text: `${prompt}\n\n## Document Content\n\n${doc.content}\n\n## Annotations\n\n${JSON.stringify(unresolved, null, 2)}${doc.preservedFacts?.length ? `\n\n## Preserved Facts (DO NOT change)\n\n${doc.preservedFacts.map((f) => `- ${f}`).join("\n")}` : ""}`,
                },
            },
        ],
    };
});
server.prompt("quill-humanize", "Analyze and humanize the current document, addressing annotations", {}, async () => {
    const doc = await store.getDocument();
    if (!doc) {
        return {
            messages: [
                {
                    role: "user",
                    content: {
                        type: "text",
                        text: "No document is loaded in Quill.",
                    },
                },
            ],
        };
    }
    return {
        messages: [
            {
                role: "user",
                content: {
                    type: "text",
                    text: `You are a writing editor. The author has annotated their draft in Quill with specific feedback. Your job is to revise the document addressing each annotation while preserving the author's voice and all factual content.

## Document: ${doc.title ?? doc.filename ?? "Untitled"}
Word count: ${doc.wordCount}

## Author's Annotations

${doc.annotations
                        .filter((a) => !a.isResolved)
                        .map((a, i) => `${i + 1}. [${a.severity}]${a.category ? ` [${a.category}]` : ""} "${a.text.slice(0, 60)}${a.text.length > 60 ? "..." : ""}"
   Feedback: ${a.comment}`)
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
});
// ════════════════════════════════════════════════════════════════
// START SERVER
// ════════════════════════════════════════════════════════════════
async function main() {
    // Start file watcher for change detection
    store.startWatching();
    store.onChange((event) => {
        // Log to stderr so it doesn't interfere with MCP stdio transport
        process.stderr.write(`[quill-mcp] ${event} changed at ${new Date().toISOString()}\n`);
    });
    const transport = new StdioServerTransport();
    await server.connect(transport);
    process.stderr.write("[quill-mcp] Server started. Watching ~/.quill/\n");
    // Graceful shutdown
    process.on("SIGINT", () => {
        store.stopWatching();
        process.exit(0);
    });
    process.on("SIGTERM", () => {
        store.stopWatching();
        process.exit(0);
    });
}
main().catch((err) => {
    process.stderr.write(`[quill-mcp] Fatal error: ${err.message}\n`);
    process.exit(1);
});
//# sourceMappingURL=index.js.map