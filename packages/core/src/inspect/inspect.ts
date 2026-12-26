import { refOf, resolveParts, resolveRef } from "../compile/refs.js";
import { lexLine } from "../parse/lexer.js";
import { Line, parsePartRef, parseRef } from "../parse/parser.js";
import { fail } from "../validate/diagnostics.js";
import type { SimResult, Size } from "../sim/simulate.js";
import type { Cue, Pattern } from "../types.js";

export interface StitchInfo {
  type: "stitch"; ref: string; id: number; kind: string; counted: boolean;
  part: string; row: number; indexInRow: number; line: number; label?: string;
  worksInto: { ref: string; site: string }[];
  /** The stitches worked into this one. */
  holds: string[];
  cues: CueInfo[];
  positionCm?: Size; strain?: number;
}
export interface RowInfo {
  type: "row"; ref: string; part: string; row: number; line: number; count: number;
  kinds: Record<string, number>;
  /** Stitches of this row that nothing is worked into. */
  unused: number;
  stitches: string[]; cues: CueInfo[];
  circumferenceCm?: number; strainMax?: number;
}
export interface PartInfo {
  type: "part"; ref: string; mode: string; ending: string; count: number;
  rows: { row: number; line: number; count: number }[];
  labels: Record<string, string>; cues: CueInfo[];
  boundsCm?: Size; strainMax?: number;
}
export interface CueInfo { type: string; line: number }
export type InspectResult = StitchInfo | RowInfo | PartInfo;

/** Describes a stitch, a row, a range or a part. Throws a DiagnosticError if `ref` does not resolve. */
export function inspect(pattern: Pattern, ref: string, sim?: SimResult): InspectResult {
  const tokens = lexLine(ref, 1);
  if (!tokens.length) fail("E_SYNTAX", { line: 1, col: 1, endLine: 1, endCol: 1 }, "The reference is empty.", { hint: "Name a part, a row or a stitch, such as `head`, `head.R4` or `head.R4[2]`." });
  const name = new Line(tokens, ref), line = new Line(tokens, ref);
  const partRef = parsePartRef(name);
  if (!name.peek()) return partInfo(pattern, resolveParts(partRef, pattern.parts).map((p) => p.id), ref.trim(), sim);
  const parsed = parseRef(line);
  line.end();
  const ids = resolveRef(parsed, pattern.parts, pattern.stitches);
  if (parsed.label !== undefined || (parsed.first !== undefined && parsed.first === parsed.last)) return stitchInfo(pattern, ids[0], sim);
  const part = resolveParts(parsed, pattern.parts)[0];
  const kinds: Record<string, number> = {};
  const used = new Set(pattern.stitches.flatMap((s) => s.anchors.map((a) => a.stitch)));
  for (const id of ids) kinds[pattern.stitches[id].kind] = (kinds[pattern.stitches[id].kind] ?? 0) + 1;
  const whole = parsed.first === undefined;
  return {
    type: "row", ref: ref.trim(), part: part.id, row: parsed.row!, line: rowLine(pattern, part.id, parsed.row!), count: ids.length, kinds,
    unused: ids.filter((id) => !used.has(id)).length, stitches: ids.map((id) => refOf(pattern, id)), cues: cuesOn(pattern, ids, [part.id]),
    ...(sim && {
      ...(whole && { circumferenceCm: sim.measurements.rows.find((r) => r.part === part.id && r.row === parsed.row)?.circumferenceCm }),
      strainMax: worst(sim, ids),
    }),
  };
}

function stitchInfo(pattern: Pattern, id: number, sim?: SimResult): StitchInfo {
  const s = pattern.stitches[id];
  const part = pattern.parts.find((p) => p.id === s.part)!;
  const label = Object.keys(part.labels).find((k) => part.labels[k] === id);
  const p = sim?.positions;
  return {
    type: "stitch", ref: refOf(pattern, id), id, kind: s.kind, counted: s.counted, part: s.part, row: s.row, indexInRow: s.indexInRow, line: s.span.line,
    ...(label !== undefined && { label }),
    worksInto: s.anchors.map((a) => ({ ref: refOf(pattern, a.stitch), site: a.site })),
    holds: pattern.stitches.filter((t) => t.anchors.some((a) => a.stitch === id)).map((t) => refOf(pattern, t.id)),
    cues: cuesOn(pattern, [id], [s.part]),
    ...(sim && p && { positionCm: { x: cm(p[3 * id]), y: cm(p[3 * id + 1]), z: cm(p[3 * id + 2]) }, strain: worst(sim, [id]) }),
  };
}

function partInfo(pattern: Pattern, ids: string[], ref: string, sim?: SimResult): PartInfo {
  // Copies of a part are identical, so the first one speaks for all of them.
  const part = pattern.parts.find((p) => p.id === ids[0])!;
  const rows = part.rows.filter((r) => r.stitches.length).map((r) => ({ row: r.number, line: rowLine(pattern, part.id, r.number), count: r.stitches.filter((id) => pattern.stitches[id].counted).length }));
  const members = pattern.stitches.filter((s) => ids.includes(s.part)).map((s) => s.id);
  return {
    type: "part", ref, mode: part.mode, ending: part.ending, count: rows.reduce((n, r) => n + r.count, 0), rows,
    labels: Object.fromEntries(Object.entries(part.labels).map(([k, id]) => [k, refOf(pattern, id)])),
    cues: cuesOn(pattern, members, ids),
    ...(sim && { boundsCm: sim.measurements.parts.find((p) => p.id === part.id)?.boundsCm, strainMax: worst(sim, members) }),
  };
}

function cuesOn(pattern: Pattern, ids: number[], parts: string[]): CueInfo[] {
  const set = new Set(ids);
  const touches = (c: Cue): boolean => {
    switch (c.type) {
      case "stuff": case "stiff": case "slant": case "lay": return c.parts.some((p) => parts.includes(p));
      case "sew": return c.edge.some((i) => set.has(i)) || c.target.some((i) => set.has(i));
      case "tie": return set.has(c.a) || set.has(c.b);
      case "pin": case "eye": case "bead": case "glue": return set.has(c.stitch);
      case "embroider": return c.stitches.some((i) => set.has(i));
      case "up": return c.from.some((i) => set.has(i)) || c.to.some((i) => set.has(i));
      case "view": return false;
    }
  };
  return pattern.cues.filter(touches).map((c) => ({ type: c.type, line: c.line }));
}

function rowLine(pattern: Pattern, part: string, row: number): number {
  const ids = pattern.parts.find((p) => p.id === part)!.rows.find((r) => r.number === row)!.stitches;
  return ids.length ? pattern.stitches[ids[0]].span.line : 0;
}

function worst(sim: SimResult, ids: number[]): number {
  let max = 0;
  for (const id of ids) max = Math.max(max, sim.strain[id]);
  return Math.round(max * 10000) / 10000;
}
function cm(mm: number): number { return Math.round(mm * 100) / 1000 + 0; }
