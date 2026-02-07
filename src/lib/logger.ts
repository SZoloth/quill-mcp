/**
 * Verbose logging — writes to stderr so it never pollutes stdout JSON output.
 */

let _verbose = false;

export function setVerbose(enabled: boolean): void {
  _verbose = enabled;
}

export function isVerbose(): boolean {
  return _verbose;
}

export function debug(...args: unknown[]): void {
  if (_verbose) {
    process.stderr.write(`[quill] ${args.map(String).join(" ")}\n`);
  }
}

export function info(...args: unknown[]): void {
  process.stderr.write(`${args.map(String).join(" ")}\n`);
}
