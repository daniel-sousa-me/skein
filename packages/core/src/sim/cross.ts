import type { Pattern } from "../types.js";

/** A leg of a crossed stitch: where it really goes, and how many stitches that lies ahead of the place under its top. */
export interface Leg { stitch: number; ahead: number }

/**
 * Crossed stitches, as in cables. Their tops stand in a row like any others, and only the posts
 * cross. So the fabric is that of the same stitches uncrossed, held together by posts that lean.
 */
export interface Uncrossed { pattern: Pattern; legs: Map<number, Leg[]> }

const known = new WeakMap<Pattern, Uncrossed>();

export function uncross(pattern: Pattern): Uncrossed {
  let found = known.get(pattern);
  if (!found) known.set(pattern, (found = work(pattern)));
  return found;
}

function work(pattern: Pattern): Uncrossed {
  const legs = new Map<number, Leg[]>();
  if (!pattern.stitches.some((s) => s.lap !== undefined)) return { pattern, legs };
  const stitches = pattern.stitches.slice(), place = new Int32Array(stitches.length).fill(-1);
  for (const { stitches: y } of pattern.strands) y.filter((id) => stitches[id].counted).forEach((id, i) => { place[id] = i; });
  for (const part of pattern.parts) for (const row of part.rows) {
    if (!row.stitches.some((id) => stitches[id].lap !== undefined)) continue;
    const way = part.mode === "rows" ? -1 : 1, line = row.stitches.filter((id) => stitches[id].counted && stitches[id].anchors.length);
    const feet = line.map((id) => stitches[id].anchors.map((a) => way * place[a.stitch]));
    // A run of stitches is a cross when nothing outside it reaches into it.
    const least = feet.map((f) => Math.min(...f));
    for (let i = least.length - 2; i >= 0; i--) least[i] = Math.min(least[i], least[i + 1]);
    for (let from = 0, i = 0, most = -Infinity; i < line.length; i++) {
      most = Math.max(most, ...feet[i]);
      if (i + 1 < line.length && least[i + 1] < most) continue;
      const block = line.slice(from, i + 1);
      if (block.some((id) => stitches[id].lap !== undefined)) {
        const bases = block.flatMap((id) => pattern.stitches[id].anchors.map((a) => a.stitch)).sort((a, b) => way * (place[a] - place[b]));
        let k = 0;
        for (const id of block) {
          const s = pattern.stitches[id], under = s.anchors.map((a) => ({ ...a, stitch: bases[k++] }));
          const own = s.anchors.map((a, j) => ({ stitch: a.stitch, ahead: way * (place[a.stitch] - place[under[j].stitch]) }));
          if (own.every((l) => l.ahead === 0)) continue;
          legs.set(id, own);
          stitches[id] = { ...s, anchors: under };
        }
      }
      from = i + 1; most = -Infinity;
    }
  }
  return { pattern: { ...pattern, stitches }, legs };
}
