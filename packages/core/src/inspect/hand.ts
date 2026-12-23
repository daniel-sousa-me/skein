import type { CompileResult } from "../compile/compile.js";
import { excerpt } from "../compile/excerpt.js";
import type { WorkStep } from "../export/written.js";

/** The piece in the hands during one step: open and not sewn to anything yet. */
export interface InHand {
  /** What `excerpt` takes to make it. */
  of: string;
  result: CompileResult;
  /** The number a stitch of the whole pattern has here, if it is there. */
  id(stitch: number): number | undefined;
}

/** Leaves out all that is not made yet, or lies beside. The finishing has the whole model in hand. */
export function inHand(whole: CompileResult, step: WorkStep): InHand | undefined {
  if (!step.parts?.length) return undefined;
  const [own, ...under] = step.parts, name = own.replace(/\[\d+\]$/, ""), row = /\.R(\d+)(?:\.note\d+)?$/.exec(step.id)?.[1];
  // Pieces that are being joined lie where the next row will hold them, as nothing holds them yet.
  const rows = whole.pattern!.parts.find((p) => p.id === own)!.rows, at = rows.findIndex((r) => String(r.number) === row), shown = rows[at]?.offers !== undefined && rows[at + 1] ? rows[at + 1].number : row;
  const of = row === undefined ? name : `${name}.R${shown}`, result = excerpt(whole, of);
  const from = whole.pattern!, to = result.pattern!, ids = new Map<number, number>();
  // Both have the stitches of a part in the same order, and here it may end sooner.
  const pair = (a: string, b: string) => { const there = to.stitches.filter((s) => s.part === b); from.stitches.filter((s) => s.part === a).slice(0, there.length).forEach((s, i) => ids.set(s.id, there[i].id)); };
  // Of a part with copies, one is left.
  pair(own, to.parts.find((p) => p.id.replace(/\[\d+\]$/, "") === name)!.id);
  for (const p of under) pair(p, p);
  return { of, result, id: (stitch) => ids.get(stitch) };
}
