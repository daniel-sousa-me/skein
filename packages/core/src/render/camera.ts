import { cos, PI, sin } from "../math/trig.js";
import { add, cross, dot, length, scale, sub, type Vec } from "../sim/place.js";
import type { Part, Pattern } from "../types.js";

export type View = "model" | "preview" | "front" | "side" | "top" | "iso";
export const VIEWS: readonly View[] = ["model", "preview", "front", "side", "top", "iso"];

/** Screen right, screen up, the direction toward the eye, and the direction away from the ground. */
export interface Camera { right: Vec; up: Vec; eye: Vec; sky: Vec }

/** Degrees around the model from the front, and above it. A `view` cue replaces those of `model` and `preview`. */
const ANGLES: Record<View, readonly [number, number]> = { model: [30, 25], preview: [30, 25], front: [0, 0], side: [90, 0], top: [0, 90], iso: [45, 35.264389682754654] };

/**
 * The first part grows downward, as a toy does from the top of its head. A flat piece in rows is shown
 * the other way up, as in charts and photos: with its foundation at the bottom.
 */
function uprightRows(pattern: Pattern, x: ArrayLike<number>): boolean {
  const { rows } = pattern.parts[0] ?? {};
  if (!rows || rows.length < 2 || pattern.parts.some((p) => p.mode !== "rows")) return false;
  const d = sub(middle(x, rows[rows.length - 1].stitches), middle(x, rows[0].stitches));
  return d[1] < 0 && d[1] * d[1] > 0.8 * dot(d, d);
}

/**
 * Whether a flat piece shows its right side only when turned over. Colour pictures, cables and raised
 * stitches are made on the right side, and bobbles on the wrong one. Plain rows begin on it.
 */
export function facesAway(pattern: Pattern, part: Part = pattern.parts[0]): boolean {
  const { rows } = part, at = (id: number) => pattern.stitches[id];
  for (const r of rows) {
    const line = r.stitches.map(at).filter((s) => s.counted);
    if (line.some((s) => s.pops === -1)) return r.direction === 1;
    if (line.some((s) => s.lap !== undefined || s.below || s.anchors[0]?.site === "front-post" || s.context !== line[0].context)) return r.direction === -1;
  }
  return (rows[1] ?? rows[0])?.direction === -1;
}

/** Where a picture is taken from, in the model frame. Cues choose the angle and which way is up. */
export function cameraFor(pattern: Pattern, positions: ArrayLike<number>, view: View): Camera {
  let [around, above] = ANGLES[view];
  const upright = uprightRows(pattern, positions), turned = upright && facesAway(pattern);
  let sky: Vec = [0, upright ? -1 : 1, 0];
  for (const c of pattern.cues) {
    if (c.type === "view" && (view === "model" || view === "preview")) { around = c.around; above = c.above; }
    if (c.type === "up") {
      const d = sub(middle(positions, c.to), middle(positions, c.from)), l = length(d);
      if (l > 1e-6) sky = scale(d, 1 / l);
    }
  }
  const a = (around * PI) / 180, b = (above * PI) / 180;
  const eye: Vec = [sin(a) * cos(b), sin(b), cos(a) * cos(b)], right: Vec = [cos(a), 0, -sin(a)];
  // The shortest turn that takes +Y to the sky. A model that stands on its head is first turned over
  // the horizontal axis, because the shortest half turn would go any way that a small lean says.
  const over = sky[1] < -0.5, axis = cross([0, over ? -1 : 1, 0], sky);
  const tilt = (w: Vec): Vec => {
    const v: Vec = !over ? w : turned ? [-w[0], -w[1], w[2]] : [w[0], -w[1], -w[2]], once = cross(axis, v);
    return add(add(v, once), scale(cross(axis, once), 1 / (1 + (over ? -sky[1] : sky[1]))));
  };
  return { right: tilt(right), up: tilt(cross(eye, right)), eye: tilt(eye), sky };
}

/**
 * How the work is held while making a stitch: the row on top with the finished fabric below it, and the
 * hook moving from right to left. In rows this turns the piece over after each one, as the hands do.
 * A flat circle faces the eye. As its edge curls away, the piece tips over with it, until a round with
 * a wall is seen from above, a little into the opening.
 */
export function workView(pattern: Pattern, x: ArrayLike<number>, stitch: number): Camera {
  const s = pattern.stitches[stitch], part = pattern.parts.find((p) => p.id === s.part)!;
  const at = (i: number): Vec => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
  const line = part.rows.find((r) => r.number === s.row)!.stitches.filter((i) => pattern.stitches[i].counted), n = line.length;
  const fallback = cameraFor(pattern, x, "model");
  if (n < 2) return fallback;
  // A row is seen over half of its length: fans and points turn single stitches every way.
  // Turning chains and joins stand beside the nearest counted stitch.
  let here = line.findIndex((i) => i >= stitch);
  if (here < 0) here = n - 1;
  const loop = part.mode !== "rows" && part.rows.find((r) => r.number === s.row)!.offers === undefined, reach = loop ? Math.min(5, Math.max(1, Math.floor(n / 8))) : Math.max(1, Math.floor(n / 4));
  const pick = (i: number) => line[loop ? (i + 2 * n) % n : Math.max(0, Math.min(n - 1, i))];

  // At its ends too, where the edge stitches lean out.
  if (!loop) here = Math.min(Math.max(here, reach), Math.max(reach, n - 1 - reach));
  /** Stitches further off weigh less in a row, so that the view follows it without jumps. */
  const near = (k: number) => loop ? 1 : 1 - Math.abs(k - here) / (reach + 1);

  let along: Vec = [0, 0, 0];
  for (let k = here - reach; k <= here + reach; k++) if (loop || (k >= 0 && k < n)) along = add(along, scale(sub(at(pick(k + 1)), at(pick(k - 1))), near(k)));
  // The rows below run the same way, and lie smoother than a row of fans that is still loose.
  if (!loop) along = add(along, scale(sub(middle(x, foot(pattern, pick(here + reach))), middle(x, foot(pattern, pick(here - reach)))), reach));
  const la = length(along);
  if (la < 1e-6) return fallback;
  const right = scale(along, -1 / la);
  /** The part of a direction that is not along the row, with length 1. */
  const across = (v: Vec): Vec | undefined => { const w = sub(v, scale(right, dot(v, right))), l = length(w); return l < 1e-6 ? undefined : scale(w, 1 / l); };

  // What is made so far: this part up to the row, and the pieces it stands on.
  const under = new Set([s.part]);
  for (const id of under) for (const q of pattern.stitches) if (q.part === id) for (const a of q.anchors) under.add(pattern.stitches[a.stitch].part);
  const made = pattern.stitches.filter((q) => under.has(q.part) && (q.part !== s.part || q.row <= s.row)).map((q) => q.id);

  let top: Vec | undefined, lift = PI / 9;
  if (loop && n > 2) {
    const c = middle(x, line);
    let axis: Vec = [0, 0, 0], radius = 0, inward = 0;
    for (let i = 0; i < n; i++) { axis = add(axis, cross(sub(at(line[i]), c), sub(at(pick(i + 1)), c))); radius += length(sub(at(line[i]), c)) / n; }
    // A round that folds over, as a ruffle does, has no opening to look into.
    const open = ease((length(axis) / Math.max(2 * PI * radius * radius, 1e-9) - 0.3) / 0.3);
    axis = scale(axis, 1 / Math.max(length(axis), 1e-9));
    // The finished fabric lies below.
    const rise = sub(c, middle(x, made));
    if (dot(axis, rise) < 0) axis = scale(axis, -1);
    // The deepest tenth counts, as a wavy edge has single stitches that hang down.
    const depths = made.map((id) => dot(axis, sub(c, at(id)))).sort((a, b) => b - a), depth = depths[Math.floor(depths.length / 10)] / Math.max(radius, 1e-9);
    // A piece that leans is held halfway between its own way up and that of the row.
    const tall = length(rise), lean = add(scale(axis, tall), scale(rise, Math.max(0, Math.min(1, depth - 0.8)))), sky = scale(lean, 1 / Math.max(length(lean), 1e-9));
    for (const id of line) for (const a of pattern.stitches[id].anchors) {
      const g = sub(at(id), at(a.stitch)), o = sub(at(id), c), flat = sub(o, scale(axis, dot(o, axis)));
      inward -= dot(g, flat) / Math.max(length(flat) * length(g) * n, 1e-9);
    }
    // Closing rounds narrow toward the middle, and hide behind their own front unless seen from higher up.
    const closing = Math.max(0, Math.min(1, inward));
    const wall = open * (closing > 0.25 ? 1 : ease((depth - 0.3) / 0.5)), out = across(sub(at(line[here]), c));
    if (!out) return fallback;
    top = across(add(scale(out, cos((wall * PI) / 2)), scale(sky, sin((wall * PI) / 2))));
    lift += wall * (PI / 14 + (PI / 7) * closing);
  } else {
    let grow: Vec = [0, 0, 0];
    for (let k = here - reach; k <= here + reach; k++) if (k >= 0 && k < n) grow = add(grow, scale(sub(at(pick(k)), middle(x, foot(pattern, pick(k)))), near(k)));
    // The foundation chain has nothing below it, and grows toward what is worked into it.
    // One between pieces is held as they are, with their open ends on top.
    const between = part.rows.find((r) => r.number === s.row)!.offers !== undefined;
    if (length(grow) < 1e-6 && !between) for (let k = here - reach; k <= here + reach; k++) grow = add(grow, growth(pattern, x, pick(k)));
    top = across(grow);
    // A chain that nothing is worked into yet lies on top of the pieces it joins, or anywhere.
    const edges = pattern.parts.filter((p) => p.id !== s.part && under.has(p.id)).flatMap((p) => p.rows[p.rows.length - 1].stitches.filter((i) => pattern.stitches[i].counted));
    if (!top && edges.length) top = across(edges.reduce<Vec>((v, i) => add(v, growth(pattern, x, i)), [0, 0, 0]));
    top ??= across([0, 1, 0]) ?? across([1, 0, 0]);
  }
  if (!top) return fallback;
  const front = cross(right, top), c = cos(lift), k = sin(lift);
  return { right, up: sub(scale(top, c), scale(front, k)), eye: add(scale(front, c), scale(top, k)), sky: top };
}

const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/** What a stitch stands on, up to four rows down: enough to see past stitches that lean or fold. */
function foot(pattern: Pattern, id: number): number[] {
  let ids = [id];
  for (let k = 0; k < 4; k++) {
    const below = [...new Set(ids.flatMap((i) => pattern.stitches[i].anchors.map((a) => a.stitch).filter((a) => a !== i)))];
    if (!below.length) break;
    ids = below;
  }
  return ids;
}

/** From the foot of a stitch to its top. */
function growth(pattern: Pattern, x: ArrayLike<number>, id: number): Vec {
  const s = pattern.stitches[id], base = s.anchors.map((a) => a.stitch).filter((i) => i !== id);
  if (base.length) return sub(middle(x, [id]), middle(x, base));
  // A foundation chain grows toward what is worked into it.
  const next = pattern.stitches.filter((q) => q.part === s.part && q.anchors.some((a) => a.stitch === id)).map((q) => q.id);
  return next.length ? sub(middle(x, next), middle(x, [id])) : [0, 0, 0];
}

function middle(x: ArrayLike<number>, ids: number[]): Vec {
  let c: Vec = [0, 0, 0];
  for (const i of ids) c = add(c, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]);
  return scale(c, 1 / Math.max(1, ids.length));
}
