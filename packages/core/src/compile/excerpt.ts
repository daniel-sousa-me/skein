import { lexLine } from "../parse/lexer.js";
import type { PartAst, PatternAst } from "../parse/ast.js";
import { Line, parsePartRef, parseRef } from "../parse/parser.js";
import type { Diagnostic } from "../types.js";
import { fail } from "../validate/diagnostics.js";
import { build, type CompileResult } from "./compile.js";
import { resolveParts, resolveRef } from "./refs.js";

/**
 * One part of a pattern as it looks on its own, such as `head`, or as it looks after a row, such as
 * `head.R5`. The pieces it stands on come with it. Throws a DiagnosticError if `ref` does not resolve.
 */
export function excerpt(whole: CompileResult, ref: string): CompileResult {
  const pattern = whole.pattern!, ast = whole.ast!;
  const tokens = lexLine(ref, 1);
  if (!tokens.length) fail("E_SYNTAX", { line: 1, col: 1, endLine: 1, endCol: 1 }, "The reference is empty.", { hint: "Name a part or a row, such as `head` or `head.R4`." });
  const name = new Line(tokens, ref), part = parsePartRef(name);
  let row: number | undefined;
  if (name.peek()) {
    const line = new Line(tokens, ref), parsed = parseRef(line);
    line.end();
    if (parsed.row === undefined || parsed.first !== undefined) fail("E_UNKNOWN_REF", parsed.span, "A picture shows a part or a row, and not a single stitch.", { hint: `Write \`${part.part}\` or \`${part.part}.R4\`.` });
    row = parsed.row;
    const { part: id, row: n } = parsed;
    // Every copy has the same rows.
    resolveRef({ ...parsed, copy: undefined, row: n }, [{ ...resolveParts(parsed, pattern.parts)[0], id }], pattern.stitches);
  } else resolveParts(part, pattern.parts);

  const needed = new Set<string>();
  const need = (id: string) => {
    if (needed.has(id)) return;
    needed.add(id);
    for (const r of ast.parts.find((p) => p.id === id)!.rows) for (const it of r.items) if (it.type === "on") need(it.ref.part);
  };
  need(part.part);
  let open = false;
  const parts = ast.parts.filter((p) => needed.has(p.id)).map((p): PartAst => {
    if (p.id !== part.part) return p;
    // All copies look alike, so one is enough.
    const one = { ...p, copies: 1 };
    if (row === undefined || p.rows[p.rows.length - 1].to === row) return one;
    open = true;
    return { ...one, rows: p.rows.filter((r) => r.from <= row).map((r) => (r.to > row ? { ...r, to: row } : r)), notes: p.notes.filter((n) => n.after <= row), ending: "fasten-off", endingSpan: undefined };
  });
  // Stuffing goes in before the piece is closed, and not while it is worked.
  const cues = ast.cues.filter((c) => !(open && c.type === "stuff"));
  const cut: PatternAst = { ...ast, parts, cues }, diagnostics: Diagnostic[] = [];
  // Cues that belong to the rest of the pattern no longer resolve, and are left out.
  return { ok: true, pattern: build(cut, diagnostics), diagnostics: [], ast: cut };
}
