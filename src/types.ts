/**
 * Shared types for the Quill MCP server.
 * Matches the JSON schema used by Quill macOS app, quill-tui, and quill-web.
 */

// ── Annotation types ──

export type AnnotationCategory =
  | "VOICE"
  | "CLARITY"
  | "STRUCTURE"
  | "EXPAND"
  | "CONDENSE"
  | "REPHRASE";

export type AnnotationSeverity = "must-fix" | "should-fix" | "consider";

export interface TextRange {
  startOffset: number;
  endOffset: number;
}

export interface Annotation {
  id: string;
  text: string;
  category?: AnnotationCategory;
  severity: AnnotationSeverity;
  comment: string;
  startOffset: number;
  endOffset: number;
  isResolved?: boolean;
  /** Agent-generated response attached to this annotation */
  agentResponse?: AgentAnnotationResponse;
}

// ── Document types ──

export interface QuillDocument {
  filepath?: string;
  filename?: string;
  title: string;
  content: string;
  wordCount: number;
  annotations: Annotation[];
  prompt?: string;
  /** Rubric score from AI analysis */
  rubricScore?: Record<string, unknown>;
  /** Facts that must be preserved during revision */
  preservedFacts?: string[];
}

// ── State file (Quill macOS app internal state) ──

export interface QuillState {
  id: string;
  title: string;
  content: string;
  filename?: string;
  filepath?: string;
  annotations: StateAnnotation[];
  createdAt: number;
  updatedAt: number;
}

export interface StateAnnotation {
  id: string;
  selectedText: string;
  category?: AnnotationCategory;
  severity: AnnotationSeverity;
  comment: string;
  isResolved: boolean;
  range: TextRange;
  createdAt: number;
  updatedAt: number;
}

// ── Agent response types (new: agent -> Quill) ──

export interface AgentAnnotationResponse {
  annotationId: string;
  action: "resolve" | "clarify" | "suggest" | "reject";
  message: string;
  /** If action is "suggest", this holds the replacement text */
  suggestedText?: string;
  timestamp: string;
}

export interface AgentDocumentUpdate {
  content: string;
  /** Brief description of what changed */
  summary: string;
  /** Which annotations this update addresses */
  addressedAnnotationIds: string[];
  timestamp: string;
}

export interface AgentResponseFile {
  /** Version for forward compatibility */
  version: 1;
  /** Responses to individual annotations */
  annotationResponses: AgentAnnotationResponse[];
  /** Full document updates from agent */
  documentUpdates: AgentDocumentUpdate[];
  /** Timestamp of last agent action */
  lastUpdated: string;
}
