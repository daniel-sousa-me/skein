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
  if (!found) known.set(pattern, (found = work(forwards(pattern))));
  return found;
}

/** A round of crab stitch goes backwards. The fabric is that of the same round made forwards. */
function forwards(pattern: Pattern): Pattern {
  const turned = new Set<number>(), { stitches } = pattern;
  const flip = (ids: number[]) => {
    const at = ids.map((id, i) => (stitches[id].counted ? i : -1)).filter((i) => i >= 0), out = ids.slice();
    at.forEach((i, k) => { out[i] = ids[at[at.length - 1 - k]]; });
    return out;
  };
  const parts = pattern.parts.map((p) => (p.mode === "rows" || !p.rows.some((r) => r.direction === -1) ? p : { ...p, rows: p.rows.map((r) => {
    if (r.direction === 1) return r;
    for (const id of r.stitches) turned.add(id);
    return { ...r, direction: 1 as const, stitches: flip(r.stitches) };
  }) }));
  if (!turned.size) return pattern;
  const strands = pattern.strands.map((s) => ({ ...s, stitches: [...s.stitches.filter((id) => !turned.has(id)), ...flip(s.stitches.filter((id) => turned.has(id)))] }));
  return { ...pattern, parts, strands };
}

function work(pattern: Pattern): Uncrossed {
  const legs = new Map<number, Leg[]>();
  if (!pattern.stitches.some((s) => s.lap !== undefined || s.below)) return { pattern, legs };
  // A stitch into a row further down stands in the fabric where it covers the row before.
  const stitches = pattern.stitches.map((s) => (s.below ? { ...s, anchors: s.below.map((stitch) => ({ stitch, site: "top" })) } : s)), place = new Int32Array(stitches.length).fill(-1);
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
