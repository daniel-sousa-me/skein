import type { Pattern } from "../types.js";

/** Where a round is worked over several pieces of fabric. Everything here follows from the anchors alone. */
export interface Joints {
  /** Per strand, the places its first round is worked into, in work order, if they belong to other strands. */
  floors: Map<number, { stitch: number; site: string }[]>;
  /** Stitches of different strands that lie side by side, because one row or round runs over both. */
  links: [number, number][];
  strandOf: Int32Array;
}

/** The stitch is worked back into a chain of its own row, as in a picot, and not into the row before. */
export function foldsBack(pattern: Pattern, id: number): boolean {
  const s = pattern.stitches[id], base = s.anchors.length ? pattern.stitches[s.anchors[0].stitch] : undefined;
  return s.counted && base !== undefined && base.kind === "ch" && base.part === s.part && base.row === s.row;
}

export function findJoints(pattern: Pattern): Joints {
  const { stitches, strands } = pattern;
  const strandOf = new Int32Array(stitches.length).fill(-1);
  strands.forEach((s, k) => { for (const id of s.stitches) strandOf[id] = k; });
  const floors: Joints["floors"] = new Map(), links: [number, number][] = [];
  strands.forEach((strand, k) => {
    const floor: { stitch: number; site: string }[] = [], seen = new Set<string>();
    for (const id of strand.stitches) for (const a of stitches[id].anchors) {
      if (strandOf[a.stitch] < 0 || strandOf[a.stitch] === k) continue;
      const site = a.site === "underside" ? a.site : "top", key = `${a.stitch} ${site}`;
      if (!seen.has(key)) { seen.add(key); floor.push({ stitch: a.stitch, site }); }
    }
    if (!floor.length) return;
    floors.set(k, floor);
    const round = pattern.parts.find((p) => p.id === strand.part)!.mode !== "rows";
    floor.forEach(({ stitch: a }, i) => {
      if (!round && i === floor.length - 1) return;
      const b = floor[(i + 1) % floor.length].stitch;
      if (strandOf[a] !== strandOf[b] && !links.some(([p, q]) => (p === a && q === b) || (p === b && q === a))) links.push([a, b]);
    });
  });
  return { floors, links, strandOf };
}
