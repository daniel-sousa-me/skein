import { cos, PI, sin } from "../math/trig.js";
import { add, cross, length, scale, sub, type Vec } from "../sim/place.js";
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

function middle(x: ArrayLike<number>, ids: number[]): Vec {
  let c: Vec = [0, 0, 0];
  for (const i of ids) c = add(c, [x[3 * i], x[3 * i + 1], x[3 * i + 2]]);
  return scale(c, 1 / Math.max(1, ids.length));
}
