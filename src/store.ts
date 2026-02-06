/**
 * QuillStore - Reads and writes the ~/.quill/ filesystem contract.
 *
 * Files:
 *   state.json        - Quill macOS app internal state (written by app)
 *   document.json     - Export format for CLI/agent consumption (written by app)
 *   agent-response.json - Agent responses back to Quill (written by MCP server)
 */

import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { watch } from "chokidar";
import type {
  QuillDocument,
  QuillState,
  AgentResponseFile,
  AgentAnnotationResponse,
  AgentDocumentUpdate,
} from "./types.js";

const QUILL_DIR = join(homedir(), ".quill");
const DOCUMENT_PATH = join(QUILL_DIR, "document.json");
const STATE_PATH = join(QUILL_DIR, "state.json");
const AGENT_RESPONSE_PATH = join(QUILL_DIR, "agent-response.json");

export type ChangeCallback = (event: "document" | "state") => void;

export class QuillStore {
  private watcher: ReturnType<typeof watch> | null = null;
  private changeCallbacks: ChangeCallback[] = [];
  private cachedDocument: QuillDocument | null = null;
  private cachedState: QuillState | null = null;
  private lastDocMtime = 0;
  private lastStateMtime = 0;

  async ensureDir(): Promise<void> {
    await mkdir(QUILL_DIR, { recursive: true });
  }

  // ── Reading ──

  async getDocument(): Promise<QuillDocument | null> {
    try {
      const s = await stat(DOCUMENT_PATH);
      const mtime = s.mtimeMs;

      if (this.cachedDocument && mtime === this.lastDocMtime) {
        return this.cachedDocument;
      }

      const data = await readFile(DOCUMENT_PATH, "utf-8");
      this.cachedDocument = JSON.parse(data) as QuillDocument;
      this.lastDocMtime = mtime;
      return this.cachedDocument;
    } catch {
      return null;
    }
  }

  async getState(): Promise<QuillState | null> {
    try {
      const s = await stat(STATE_PATH);
      const mtime = s.mtimeMs;

      if (this.cachedState && mtime === this.lastStateMtime) {
        return this.cachedState;
      }

      const data = await readFile(STATE_PATH, "utf-8");
      this.cachedState = JSON.parse(data) as QuillState;
      this.lastStateMtime = mtime;
      return this.cachedState;
    } catch {
      return null;
    }
  }

  async getAgentResponses(): Promise<AgentResponseFile | null> {
    try {
      const data = await readFile(AGENT_RESPONSE_PATH, "utf-8");
      return JSON.parse(data) as AgentResponseFile;
    } catch {
      return null;
    }
  }

  // ── Writing (agent -> Quill) ──

  private async loadOrCreateAgentResponses(): Promise<AgentResponseFile> {
    const existing = await this.getAgentResponses();
    return (
      existing ?? {
        version: 1,
        annotationResponses: [],
        documentUpdates: [],
        lastUpdated: new Date().toISOString(),
      }
    );
  }

  async addAnnotationResponse(
    response: AgentAnnotationResponse
  ): Promise<void> {
    await this.ensureDir();
    const file = await this.loadOrCreateAgentResponses();

    // Replace existing response for this annotation, or add new
    const idx = file.annotationResponses.findIndex(
      (r) => r.annotationId === response.annotationId
    );
    if (idx >= 0) {
      file.annotationResponses[idx] = response;
    } else {
      file.annotationResponses.push(response);
    }

    file.lastUpdated = new Date().toISOString();
    await writeFile(AGENT_RESPONSE_PATH, JSON.stringify(file, null, 2));
  }

  async addDocumentUpdate(update: AgentDocumentUpdate): Promise<void> {
    await this.ensureDir();
    const file = await this.loadOrCreateAgentResponses();
    file.documentUpdates.push(update);
    file.lastUpdated = new Date().toISOString();
    await writeFile(AGENT_RESPONSE_PATH, JSON.stringify(file, null, 2));
  }

  /**
   * Write updated document content directly to document.json.
   * This allows agents to push revised content that the Quill app
   * can pick up on next read.
   */
  async updateDocumentContent(
    content: string,
    summary: string,
    addressedAnnotationIds: string[]
  ): Promise<void> {
    await this.ensureDir();
    const doc = await this.getDocument();
    if (!doc) {
      throw new Error("No document loaded in Quill");
    }

    // Update the document content
    doc.content = content;
    doc.wordCount = content.split(/\s+/).filter(Boolean).length;

    // Mark addressed annotations as resolved
    for (const ann of doc.annotations) {
      if (addressedAnnotationIds.includes(ann.id)) {
        ann.isResolved = true;
      }
    }

    // Write updated document
    await writeFile(DOCUMENT_PATH, JSON.stringify(doc, null, 2));
    this.cachedDocument = null; // Invalidate cache

    // Also record in agent responses for audit trail
    await this.addDocumentUpdate({
      content,
      summary,
      addressedAnnotationIds,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Add an annotation from the agent side (agent -> document.json).
   */
  async addAnnotation(annotation: {
    text: string;
    startOffset: number;
    endOffset: number;
    category?: string;
    severity: string;
    comment: string;
  }): Promise<string> {
    await this.ensureDir();
    const doc = await this.getDocument();
    if (!doc) {
      throw new Error("No document loaded in Quill");
    }

    const id = crypto.randomUUID();
    doc.annotations.push({
      id,
      text: annotation.text,
      startOffset: annotation.startOffset,
      endOffset: annotation.endOffset,
      category: annotation.category as any,
      severity: annotation.severity as any,
      comment: annotation.comment,
      isResolved: false,
    });

    await writeFile(DOCUMENT_PATH, JSON.stringify(doc, null, 2));
    this.cachedDocument = null;
    return id;
  }

  // ── File watching ──

  startWatching(): void {
    if (this.watcher) return;

    this.watcher = watch([DOCUMENT_PATH, STATE_PATH], {
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
    });

    this.watcher.on("change", (path: string) => {
      const event = path.endsWith("state.json") ? "state" : "document";

      // Invalidate cache
      if (event === "document") this.cachedDocument = null;
      if (event === "state") this.cachedState = null;

      for (const cb of this.changeCallbacks) {
        cb(event);
      }
    });
  }

  stopWatching(): void {
    this.watcher?.close();
    this.watcher = null;
  }

  onChange(callback: ChangeCallback): () => void {
    this.changeCallbacks.push(callback);
    return () => {
      this.changeCallbacks = this.changeCallbacks.filter(
        (cb) => cb !== callback
      );
    };
  }

  // ── Paths (for debugging) ──

  get paths() {
    return {
      dir: QUILL_DIR,
      document: DOCUMENT_PATH,
      state: STATE_PATH,
      agentResponse: AGENT_RESPONSE_PATH,
    };
  }
}
