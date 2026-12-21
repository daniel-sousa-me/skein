import { cos, PI, sin } from "../math/trig.js";
import { add, cross, dot, length, scale, sub, type Vec } from "../sim/place.js";
import type { Pattern } from "../types.js";

export type View = "model" | "preview" | "front" | "side" | "top" | "iso";
export const VIEWS: readonly View[] = ["model", "preview", "front", "side", "top", "iso"];

/** Screen right, screen up, the direction toward the eye, and the direction away from the ground. */
export interface Camera { right: Vec; up: Vec; eye: Vec; sky: Vec }

/** Degrees around the model from the front, and above it. A `view` cue replaces those of `model` and `preview`. */
const ANGLES: Record<View, readonly [number, number]> = { model: [30, 25], preview: [30, 25], front: [0, 0], side: [90, 0], top: [0, 90], iso: [45, 35.264389682754654] };

/** Where a picture is taken from, in the model frame. Cues choose the angle and which way is up. */
export function cameraFor(pattern: Pattern, positions: ArrayLike<number>, view: View): Camera {
  let [around, above] = ANGLES[view];
  let sky: Vec = [0, 1, 0];
  for (const c of pattern.cues) {
    if (c.type === "view" && (view === "model" || view === "preview")) { around = c.around; above = c.above; }
    if (c.type === "up") {
      const d = sub(middle(positions, c.to), middle(positions, c.from)), l = length(d);
      if (l > 1e-6) sky = scale(d, 1 / l);
    }
  }
  const a = (around * PI) / 180, b = (above * PI) / 180;
  const eye: Vec = [sin(a) * cos(b), sin(b), cos(a) * cos(b)], right: Vec = [cos(a), 0, -sin(a)];
  // The shortest turn that takes +Y to the sky.
  const axis = cross([0, 1, 0], sky);
  const tilt = (v: Vec): Vec => {
    if (sky[1] < -0.999999) return [v[0], -v[1], -v[2]];
    const once = cross(axis, v);
    return add(add(v, once), scale(cross(axis, once), 1 / (1 + sky[1])));
  };
  return { right: tilt(right), up: tilt(cross(eye, right)), eye: tilt(eye), sky };
}

/**
 * How the work is held while making a stitch: the row on top with the finished fabric below it, and the
 * hook moving from right to left. In rows this turns the piece over after each one, as the hands do.
 */
export function workView(pattern: Pattern, x: ArrayLike<number>, stitch: number): Camera {
  const s = pattern.stitches[stitch], part = pattern.parts.find((p) => p.id === s.part)!;
  const at = (i: number): Vec => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
  const all = part.rows.find((r) => r.number === s.row)!.stitches, line = all.filter((i) => pattern.stitches[i].counted), n = line.length;
  const fallback = cameraFor(pattern, x, "model");
  if (n < 2) return fallback;
  // Turning chains and joins stand beside the nearest counted stitch.
  let here = line.findIndex((i) => i >= stitch);
  if (here < 0) here = n - 1;
  const loop = part.mode !== "rows", reach = Math.min(3, Math.max(1, Math.floor(n / 8)));
  const above = new Map<number, number[]>();
  for (const q of pattern.stitches) for (const a of q.anchors) if (a.stitch !== q.id && q.part === s.part) above.set(a.stitch, [...(above.get(a.stitch) ?? []), q.id]);
  let along: Vec = [0, 0, 0], grow: Vec = [0, 0, 0];
  for (let k = here - reach; k <= here + reach; k++) {
    const pick = (i: number) => line[loop ? (i + 2 * n) % n : Math.max(0, Math.min(n - 1, i))];
    if (!loop && (k < 0 || k >= n)) continue;
    const id = pick(k), base = pattern.stitches[id].anchors.map((a) => a.stitch).filter((i) => i !== id), next = above.get(id) ?? [];
    along = add(along, sub(at(pick(k + 1)), at(pick(k - 1))));
    if (base.length) grow = add(grow, sub(at(id), middle(x, base)));
    else if (next.length) grow = add(grow, sub(middle(x, next), at(id)));   // a foundation chain
  }
  const la = length(along);
  if (la < 1e-6) return fallback;
  const right = scale(along, -1 / la);
  grow = sub(grow, scale(right, dot(grow, right)));
  const lg = length(grow);
  if (lg < 1e-6) return fallback;
  // Growing alone would put a closing round upside down, so the way out from the finished fabric counts as much.
  let out = sub(at(line[here]), middle(x, pattern.stitches.filter((q) => q.part === s.part && q.row <= s.row).map((q) => q.id)));
  out = sub(out, scale(right, dot(out, right)));
  const lo = length(out), both = add(scale(grow, 1 / lg), scale(out, 1 / Math.max(lo, 1e-6))), lb = length(both);
  const top = lb < 0.1 ? scale(grow, 1 / lg) : scale(both, 1 / lb), front = cross(right, top);
  // From a little above, so that the tops of the stitches show.
  const c = cos(PI / 7), k = sin(PI / 7);
  return { right, up: sub(scale(top, c), scale(front, k)), eye: add(scale(front, c), scale(top, k)), sky: top };
}

function middle(x: ArrayLike<number>, ids: number[]): Vec {
  let c: Vec = [0, 0, 0];
  for (const i of ids) c = add(c, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]);
  return scale(c, 1 / Math.max(1, ids.length));
}
