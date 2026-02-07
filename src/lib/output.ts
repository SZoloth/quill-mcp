/**
 * Output formatting — supports --json and human-readable modes.
 */

export interface OutputOptions {
  json: boolean;
  quiet: boolean;
}

export function output(data: unknown, opts: OutputOptions): void {
  if (opts.json) {
    console.log(JSON.stringify(data, null, 2));
  } else if (!opts.quiet && typeof data === "string") {
    console.log(data);
  } else if (!opts.quiet && typeof data === "object" && data !== null) {
    // Human-readable fallback — let commands handle their own formatting
    console.log(JSON.stringify(data, null, 2));
  }
}
