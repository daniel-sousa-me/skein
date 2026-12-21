import type { Diagnostic, Span } from "../types.js";

/** Every diagnostic code, with the condition that raises it. The reference is checked against this list. */
export const CODES: Record<string, string> = {
  E_SYNTAX: "The line does not parse. The message names what was expected.",
  E_VERSION: "The file asks for a newer format than this tool understands.",
  E_UNKNOWN_STITCH: "A stitch kind is not in the stitch table.",
  E_UNSUPPORTED: "A known crochet technique that is not implemented yet.",
  E_COUNT_MISMATCH: "A `(N)` assertion differs from the stitches made.",
  E_ROW_OVERRUN: "A row needs more targets than the previous row offers.",
  E_ROW_UNDERRUN: "Targets are left over at the end of a row without `leave`.",
  E_REPEAT_INDIVISIBLE: "An `around` repeat does not divide the remaining targets.",
  E_NO_TARGET: "`in sp` finds no chain space ahead, `in ring` has no ring, or a first row has nothing to work into.",
  E_ROW_NUMBER: "Row numbers are not consecutive.",
  E_MODE: "An item does not fit the part's mode or its place in the row.",
  E_UNKNOWN_REF: "A reference names a part, row, stitch, label or yarn that does not exist.",
  E_DUPLICATE: "A part id, yarn or label is defined twice.",
  E_LIMIT: "The pattern is larger than the engine accepts.",
  W_UNSEWN_PART: "A file has several parts and one is not sewn to anything.",
  W_UNKNOWN_SITE: "A stitch is worked into a place the simulator does not know. It is treated as the top.",
  W_STRAIN: "After simulation, strain exceeds 15% somewhere.",
  W_NOT_CONVERGED: "The simulator hit its step limit before settling.",
};

export class DiagnosticError extends Error {
  constructor(public diagnostic: Diagnostic) { super(diagnostic.message); }
}

type Extra = Partial<Omit<Diagnostic, "code" | "message" | "span">>;

export function diagnostic(code: string, span: Span, message: string, extra: Extra = {}): Diagnostic {
  return { code, severity: code.startsWith("W_") ? "warning" : "error", message, span, ...extra };
}

export function fail(code: string, span: Span, message: string, extra: Extra = {}): never {
  throw new DiagnosticError(diagnostic(code, span, message, extra));
}

export function joinSpans(a: Span, b: Span): Span {
  return { line: a.line, col: a.col, endLine: b.endLine, endCol: b.endCol };
}

export function plural(n: number, one: string, many = one.endsWith("ch") ? one + "es" : one + "s"): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** One diagnostic as people read it in a terminal. */
export function formatDiagnostic(d: Diagnostic): string {
  let where = `line ${d.span.line}`;
  if (d.row !== undefined) where += `, row ${d.row}`;
  if (d.part !== undefined) where += ` of part "${d.part}"`;
  return `${d.code}  ${where}\n${d.message}${d.hint ? `\nHint: ${d.hint}` : ""}`;
}

/** The closest name within a small edit distance, or undefined. */
export function closest(name: string, candidates: string[]): string | undefined {
  let best: string | undefined, bestDistance = Math.min(name.length, name.length <= 3 ? 2 : 3);
  for (const c of candidates) {
    const d = editDistance(name.toLowerCase(), c.toLowerCase());
    if (d < bestDistance) { best = c; bestDistance = d; }
  }
  return best;
}

function editDistance(a: string, b: string): number {
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}
