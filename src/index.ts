/**
 * Library exports — for programmatic use of Quill components.
 */

export { QuillStore } from "./store.js";
export type {
  QuillDocument,
  QuillState,
  Annotation,
  AnnotationCategory,
  AnnotationSeverity,
  AgentAnnotationResponse,
  AgentDocumentUpdate,
  AgentResponseFile,
} from "./types.js";
export { CLIError, EXIT_CODES, handleError } from "./lib/errors.js";
export { startMcpServer } from "./mcp/server.js";
