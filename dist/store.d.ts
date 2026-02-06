/**
 * QuillStore - Reads and writes the ~/.quill/ filesystem contract.
 *
 * Files:
 *   state.json        - Quill macOS app internal state (written by app)
 *   document.json     - Export format for CLI/agent consumption (written by app)
 *   agent-response.json - Agent responses back to Quill (written by MCP server)
 */
import type { QuillDocument, QuillState, AgentResponseFile, AgentAnnotationResponse, AgentDocumentUpdate } from "./types.js";
export type ChangeCallback = (event: "document" | "state") => void;
export declare class QuillStore {
    private watcher;
    private changeCallbacks;
    private cachedDocument;
    private cachedState;
    private lastDocMtime;
    private lastStateMtime;
    ensureDir(): Promise<void>;
    getDocument(): Promise<QuillDocument | null>;
    getState(): Promise<QuillState | null>;
    getAgentResponses(): Promise<AgentResponseFile | null>;
    private loadOrCreateAgentResponses;
    addAnnotationResponse(response: AgentAnnotationResponse): Promise<void>;
    addDocumentUpdate(update: AgentDocumentUpdate): Promise<void>;
    /**
     * Write updated document content directly to document.json.
     * This allows agents to push revised content that the Quill app
     * can pick up on next read.
     */
    updateDocumentContent(content: string, summary: string, addressedAnnotationIds: string[]): Promise<void>;
    /**
     * Add an annotation from the agent side (agent -> document.json).
     */
    addAnnotation(annotation: {
        text: string;
        startOffset: number;
        endOffset: number;
        category?: string;
        severity: string;
        comment: string;
    }): Promise<string>;
    startWatching(): void;
    stopWatching(): void;
    onChange(callback: ChangeCallback): () => void;
    get paths(): {
        dir: string;
        document: string;
        state: string;
        agentResponse: string;
    };
}
//# sourceMappingURL=store.d.ts.map