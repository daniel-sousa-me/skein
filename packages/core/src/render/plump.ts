import { findJoints } from "../sim/joints.js";
import { postSide } from "../sim/model.js";
import { add, cross, length, scale, sub, type Vec } from "../sim/place.js";
import type { Pattern } from "../types.js";

/** A strand of yarn as it looks in finished crochet. `r` is its radius in mm. */
export interface Strand { stitch: number; from: Vec; to: Vec; r: number; /** Lies behind the others. */ under: boolean }

/**
 * The finished look of the stitches. The model joins the middle of each stitch to the one below with
 * a single line, but in real crochet the two legs of a stitch open into a V that fills its width.
 */
export function plumpStrands(pattern: Pattern, x: ArrayLike<number>): Strand[] {
  const { stitches } = pattern;
  const at = (i: number): Vec => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
  const out: Strand[] = [];
  const free = (i: number) => stitches[i].kind === "ch" && stitches[i].anchors.length === 0;
  for (const { stitches: y } of pattern.strands) {
    y.forEach((id, p) => {
      const s = stitches[id], w = pattern.contexts[s.context].stitchMm, here = at(id);
      const next = y[p + 1];
      if (next !== undefined) {
        const chain = free(id) || free(next);
        out.push({ stitch: id, from: here, to: at(next), r: (chain ? 0.3 : 0.24) * w, under: !chain });
      }
      if (!s.anchors.length || s.kind === "ring" || s.kind === "cinch") return;
      // The width of a stitch runs along its row.
      const beside = (q: number | undefined): Vec => {
        if (q === undefined) return [0, 0, 0];
        const d = sub(at(q), here), l = length(d);
        return l > 1.8 * w || l < 1e-6 ? [0, 0, 0] : scale(d, 1 / l);
      };
      const d = sub(beside(next), beside(y[p - 1])), l = length(d);
      const side = scale(d, l > 1e-6 ? w / l : 0);
      if (s.legs && s.pops !== undefined) {
        // A ball of legs, on one side of the fabric or through it.
        const foot = at(s.anchors[0].stitch), rise = sub(here, foot), n = cross(rise, side), ln = length(n), normal = scale(n, ln > 1e-6 ? w / ln : 0);
        for (let k = 0; k < s.legs; k++) {
          const t = s.legs === 1 ? 0 : (2 * k) / (s.legs - 1) - 1, swell = s.pops * (0.75 - 0.35 * t * t) + (s.pops === 0 ? (k % 2 ? 0.35 : -0.35) : 0);
          const belly = add(scale(side, 0.55 * t), scale(normal, swell));
          const low = add(add(foot, scale(rise, 0.25)), belly), high = add(add(foot, scale(rise, 0.75)), belly);
          for (const [from, to] of [[foot, low], [low, high], [high, here]] as const) out.push({ stitch: id, from, to, r: 0.27 * w, under: false });
        }
        return;
      }
      if (s.legs) {
        // The legs of a cluster leave one place and meet again at the top, and are fullest between.
        const foot = at(s.anchors[0].stitch), middle = scale(add(foot, here), 0.5);
        for (let k = 0; k < s.legs; k++) {
          const belly = add(middle, scale(side, 0.8 * ((2 * k + 1) / s.legs - 1)));
          out.push({ stitch: id, from: foot, to: belly, r: 0.27 * w, under: false }, { stitch: id, from: belly, to: here, r: 0.27 * w, under: false });
        }
        return;
      }
      const post = postSide(s);
      if (post) {
        // Both legs go around the post below, on its near or far side.
        const n = cross(sub(here, at(s.anchors[0].stitch)), side), ln = length(n), off = scale(n, ln > 1e-6 ? (post * 0.35 * w) / ln : 0);
        s.anchors.forEach((a, k) => {
          const under = stitches[a.stitch].anchors[0]?.stitch, top = at(a.stitch), foot = add(under === undefined ? top : scale(add(top, at(under)), 0.5), off);
          for (const way of s.anchors.length === 1 ? [-1, 1] : [k ? 1 : -1]) out.push({ stitch: id, from: add(foot, scale(side, 0.3 * way)), to: add(add(here, scale(off, 0.6)), scale(side, 0.2 * way)), r: 0.29 * w, under: false });
        });
        return;
      }
      // Stitches worked together have a leg in each stitch they close.
      for (const a of s.anchors.slice(1, -1)) out.push({ stitch: id, from: at(a.stitch), to: here, r: 0.27 * w, under: false });
      const first = at(s.anchors[0].stitch), last = at(s.anchors[s.anchors.length - 1].stitch);
      out.push({ stitch: id, from: add(first, scale(side, -0.08)), to: add(here, scale(side, -0.27)), r: 0.27 * w, under: false });
      out.push({ stitch: id, from: add(last, scale(side, 0.08)), to: add(here, scale(side, 0.27)), r: 0.27 * w, under: false });
    });
  }
  // Chains that bridge two pieces are fastened to both.
  for (const [a, b] of findJoints(pattern).links) out.push({ stitch: a, from: at(a), to: at(b), r: 0.24 * pattern.contexts[stitches[a].context].stitchMm, under: true });
  return out;
}
