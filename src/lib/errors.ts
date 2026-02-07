/**
 * Structured error handling following steipete CLI patterns.
 * Errors go to stderr, structured output goes to stdout.
 */

export class CLIError extends Error {
  constructor(
    message: string,
    public exitCode: number = 1,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "CLIError";
  }
}

export const EXIT_CODES = {
  SUCCESS: 0,
  GENERAL_ERROR: 1,
  INVALID_ARGS: 2,
  NO_DOCUMENT: 3,
  FILE_NOT_FOUND: 4,
  WRITE_FAILED: 5,
  INTERRUPTED: 130,
} as const;

export function handleError(err: unknown, jsonMode: boolean): never {
  const message = err instanceof Error ? err.message : String(err);
  const code = err instanceof CLIError ? err.exitCode : 1;
  const details = err instanceof CLIError ? err.details : undefined;

  if (jsonMode) {
    console.error(JSON.stringify({ error: message, code, ...details }));
  } else {
    console.error(`Error: ${message}`);
  }

  process.exit(code);
}
