import type { PartAst, PatternAst } from "../parse/ast.js";
import type { Diagnostic } from "../types.js";
import { build, type CompileResult } from "./compile.js";

/** What a pattern with errors holds without them. */
export interface Salvage {
  result: CompileResult;
  /** The parts that are cut short before a row, or left out. */
  missing: { part: string; fromRow?: number }[];
}

/**
 * The part of a pattern that can be made as it stands: each part up to its first row with an error,
 * without the parts that stand on what is missing.
 */
export function salvage(broken: CompileResult): Salvage | undefined {
  // Just below the size limit, a pattern is still far too large to draw.
  if (broken.ok || !broken.ast || broken.diagnostics.some((d) => d.code === "E_LIMIT")) return undefined;
  let ast = broken.ast, errors = broken.diagnostics.filter((d) => d.severity === "error");
  // Without any yarn line, the pieces still have a shape.
  if (!ast.yarns.length) ast = { ...ast, yarns: [{ id: "main", yarn: { weight: "worsted", color: "#b9b2a5" }, span: { line: 1, col: 1, endLine: 1, endCol: 1 } }] };
  // Every turn removes a row or a part, unless an error cannot be placed.
  for (let size = sizeOf(ast) + 1; size > sizeOf(ast) && ast.parts.length;) {
    size = sizeOf(ast);
    ast = cut(ast, errors);
    if (!ast.parts.length) break;
    const diagnostics: Diagnostic[] = [], pattern = build(ast, diagnostics);
    errors = diagnostics.filter((d) => d.severity === "error");
    if (errors.length) continue;
    const missing = broken.ast.parts.flatMap((p): Salvage["missing"] => {
      const kept = ast.parts.find((q) => q.span.line === p.span.line);
      if (!kept) return [{ part: p.id }];
      const last = kept.rows[kept.rows.length - 1].to;
      return kept.rows.length < p.rows.length || last < p.rows[p.rows.length - 1].to || p.damaged ? [{ part: p.id, fromRow: last + 1 }] : [];
    });
    return { result: { ok: false, pattern, diagnostics: broken.diagnostics, ast }, missing };
  }
  return undefined;
}

function sizeOf(ast: PatternAst): number {
  return ast.parts.reduce((n, p) => n + 1 + p.rows.reduce((m, r) => m + r.to - r.from + 1, 0), 0);
}

function cut(ast: PatternAst, errors: Diagnostic[]): PatternAst {
  const parts = ast.parts.flatMap((p, i): PartAst[] => {
    const end = ast.parts[i + 1]?.span.line ?? Infinity, last = p.rows[p.rows.length - 1]?.span.line ?? p.span.line;
    // A cue below the last part is not a mistake in it, and neither is a header line that is missing above the first.
    const mine = errors.filter((d) => (d.span.line > p.span.line || (d.span.line === p.span.line && d.part !== undefined)) && d.span.line < end && (p.damaged || d.span.line <= Math.max(last, p.endingSpan?.line ?? 0)));
    if (!mine.length && !p.rows.some((r) => r.broken)) return p.rows.length ? [p] : [];
    const line = Math.min(...mine.map((d) => d.span.line), ...p.rows.filter((r) => r.broken).map((r) => r.span.line));
    const rows = p.rows.filter((r) => r.span.line < line);
    // Only some of the rows on one line may be wrong.
    const at = p.rows.find((r) => r.span.line === line), wrong = mine.find((d) => d.span.line === line)?.row;
    if (at && !at.broken && wrong !== undefined && wrong > at.from && wrong <= at.to) rows.push({ ...at, to: wrong - 1 });
    return rows.length ? [{ ...p, rows, ending: "fasten-off", endingSpan: undefined, damaged: false }] : [];
  });
  return { ...ast, parts };
}

/** Says what is missing, such as `head from R5, and ear`. */
export function missingText(missing: Salvage["missing"]): string {
  const all = missing.map((m) => (m.fromRow === undefined ? m.part : `${m.part} from R${m.fromRow}`));
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}` : all[0] ?? "";
}
