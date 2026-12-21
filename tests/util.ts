import { readdirSync, readFileSync } from "node:fs";
import { compile, type Pattern } from "@skein/core";

export const HEAD = 'pattern "T"\nyarn main: worsted #c8553d\nhook 3.5mm\ngauge 20 sc x 22 rows = 10cm\n';
export const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
export const names = (dir: string) => readdirSync(new URL(`../${dir}`, import.meta.url)).filter((f) => f.endsWith(".skein")).map((f) => f.slice(0, -6)).sort();

/** Compiles rows of one part and fails loudly if there is any diagnostic. */
export function rows(mode: string, ...lines: string[]): Pattern {
  const r = compile(`${HEAD}part p (${mode}):\n${lines.join("\n")}\n`);
  if (!r.pattern || r.diagnostics.length) throw new Error(JSON.stringify(r.diagnostics, null, 1));
  return r.pattern;
}
export const codes = (source: string) => compile(source).diagnostics.map((d) => `${d.code}:${d.span.line}`);
export const problems = (mode: string, ...lines: string[]) => compile(`${HEAD}part p (${mode}):\n${lines.join("\n")}\n`).diagnostics;
/** The 1-based positions in their row that stitch `i` of a row is worked into. */
export function into(p: Pattern, row: number, i: number): number[] {
  return p.stitches.find((s) => s.row === row && s.indexInRow === i)!.anchors.map((a) => p.stitches[a.stitch].indexInRow);
}
