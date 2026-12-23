import type { Part, PartRow, Pattern } from "../types.js";

export type Floor = { stitch: number; site: string }[];

/** Where a round is worked over several pieces of fabric. Everything here follows from the anchors alone. */
export interface Joints {
  /** Per strand, the places its first round is worked into, in work order, if they belong to other strands. */
  floors: Map<number, { stitch: number; site: string }[]>;
  /** Stitches of different strands that lie side by side, because one row or round runs over both. */
  links: [number, number][];
  strandOf: Int32Array;
}

/** Places at the edge of a piece, away from the top of the stitch. */
const OWN_SITES = ["underside", "row-start", "row-end"];
export const atRowEnd = (site: string): boolean => site === "row-start" || site === "row-end";

/** The round goes all the way around a flat piece, over the ends of its rows. */
export function isBorder(pattern: Pattern, part: string, floor: Floor | undefined): boolean {
  return floor !== undefined && floor.some((f) => atRowEnd(f.site)) && floor.some((f) => !atRowEnd(f.site)) && pattern.parts.find((p) => p.id === part)!.mode !== "rows";
}

/** The round goes along one edge of a piece worked in rows, which closes into a ring. */
export function isBand(pattern: Pattern, part: string, floor: Floor | undefined): boolean {
  if (!floor || isBorder(pattern, part, floor) || pattern.parts.find((p) => p.id === part)!.mode === "rows") return false;
  const piece = pattern.stitches[floor[0].stitch].part;
  return pattern.parts.find((p) => p.id === piece)!.mode === "rows" && floor.every((f) => pattern.stitches[f.stitch].part === piece);
}

/** The stitch next to the end of a row. In a row of one stitch there is none. */
export function inward(pattern: Pattern, end: { stitch: number; site: string }): number | undefined {
  const s = pattern.stitches[end.stitch];
  const line = pattern.parts.find((p) => p.id === s.part)!.rows.find((r) => r.number === s.row)!.stitches.filter((id) => pattern.stitches[id].counted);
  return end.site === "row-start" ? line[1] : line[line.length - 2];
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
      const site = OWN_SITES.includes(a.site) ? a.site : "top", key = `${a.stitch} ${site}`;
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

/** The stitches that the last round of a part leaves unworked. It stops before them, and is open there. */
export function leftOpen(pattern: Pattern, part: Part): number[] {
  const { stitches } = pattern, counted = (row: PartRow | undefined) => row?.stitches.filter((id) => stitches[id].counted) ?? [];
  const last = part.rows[part.rows.length - 1];
  if (part.mode === "rows" || part.ending === "close" || !last || last.stitches.some((id) => !stitches[id].counted && stitches[id].anchors.length)) return [];
  const line = counted(last), before = counted(part.rows[part.rows.length - 2]), end = stitches[line[line.length - 1]]?.anchors ?? [];
  const stop = end.length ? before.indexOf(end[end.length - 1].stitch) : -1;
  // One stitch may be passed over at the end of a round that closes.
  return stop < 0 || before.length - stop < 3 ? [] : before.slice(stop + 1);
}
