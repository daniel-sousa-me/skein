import { cos, sin, TAU } from "../math/trig.js";
import type { Stitch } from "../types.js";
import type { Sign, Spot } from "./layout.js";

/** Something to draw: a line of ink, or a filled shape. */
export interface Stroke { points: Spot[]; closed?: boolean; filled?: boolean; /** Compared with the usual line. */ bold?: number }

/** What the look of a sign depends on. Two stitches with the same traits have the same sign. */
export interface Traits { kind: string; over: number; legs: number; form?: "bobble" | "popcorn" | "puff" | "cluster"; post?: "front" | "back"; loop?: "front" | "back" }

export function traits(s: Stitch): Traits {
  const site = s.anchors[0]?.site, legs = s.legs ?? 0;
  return {
    kind: s.kind, over: legs ? 1 : s.anchors.length || 1, legs,
    form: !legs ? undefined : s.popcorn ? "popcorn" : s.pops === undefined ? "cluster" : s.pops === 0 ? "puff" : "bobble",
    post: site === "front-post" ? "front" : site === "back-post" ? "back" : undefined,
    loop: site === "front-loop" ? "front" : site === "back-loop" ? "back" : undefined,
  };
}

/** Bars across the stem: one for each yarn over before the hook goes in, except the one of an hdc. */
export const BARS: Record<string, number> = { dc: 1, tr: 2, dtr: 3, edc: 1 };

/**
 * The signs of the Craft Yarn Council and of most charts: an oval for a chain, a dot for a slip stitch,
 * a cross for sc, a T for hdc, and a T with a bar for each further yarn over. Stitches closed together
 * meet at the top, and those worked into one place at the foot. A hook at the foot goes around a post:
 * it opens to the left for the front and to the right for the back. An arc under the foot stands for the
 * loop that is worked: it opens upwards for the front loop and downwards for the back loop. A small oval
 * at the foot is the extra chain of an extended stitch, and a wave over a cross says that it goes backwards.
 */
export function strokes(sign: Sign, crowd = 1): Stroke[] {
  const t = traits(sign.stitch), { top } = sign, out: Stroke[] = [];
  const line = (...points: Spot[]) => out.push({ points });
  if (sign.stitch.chains && sign.feet.length) {
    // A turning chain that counts as a stitch is still made of chains.
    const [a, b] = [sign.feet[0], top], n = sign.stitch.chains, l = dist(a, b), u: Spot = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    for (let i = 0; i < n; i++) { const k = 0.08 + ((i + 0.5) * 0.92) / n; out.push(oval([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], u, Math.min(0.4, (0.44 * l) / n), 0.19)); }
    return out;
  }
  if (t.kind === "ch") return [oval(top, sign.along, 0.39, 0.19)];
  if (t.kind === "slst") {
    out.push({ ...oval(top, sign.along, 0.17, 0.17), filled: true });
    if (sign.feet.length && dist(sign.feet[0], top) > 0.9) line(sign.feet[0], top);
    return out;
  }
  const feet = sign.feet.length ? sign.feet : [[top[0], top[1] - 1] as Spot];
  const meet: Spot = [feet.reduce((n, f) => n + f[0], 0) / feet.length, feet.reduce((n, f) => n + f[1], 0) / feet.length];
  const L = dist(meet, top) || 1, up: Spot = [(top[0] - meet[0]) / L, (top[1] - meet[1]) / L], right: Spot = [up[1], -up[0]];
  const at = (from: Spot, r: number, u: number): Spot => [from[0] + right[0] * r + up[0] * u, from[1] + right[1] * r + up[1] * u];
  const cross = t.kind === "sc" || t.kind === "esc" || t.kind === "rsc", extended = t.kind.startsWith("e");
  const bars = BARS[t.kind] ?? 0, joined = feet.length > 1;
  /** Bars slant up to the right, across a line from `a` to `b`. */
  const slash = (a: Spot, b: Spot, k: number, wide: number, slant: number) => {
    const l = dist(a, b) || 1, u: Spot = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], r: Spot = [u[1], -u[0]], m: Spot = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    line([m[0] - r[0] * wide - u[0] * slant, m[1] - r[1] * wide - u[1] * slant], [m[0] + r[0] * wide + u[0] * slant, m[1] + r[1] * wide + u[1] * slant]);
  };

  if (t.legs) {
    const foot = at(feet[0], 0, 0.12), head = at(top, 0, t.form === "popcorn" ? -0.2 : -0.04), H = dist(foot, head);
    for (let i = 0; i < t.legs; i++) {
      const side = t.legs === 1 ? 0 : (2 * i) / (t.legs - 1) - 1, wide = Math.min(0.62, 0.16 * t.legs + 0.1);
      // Those of a cluster are straight and spread at the top of the stem, the others swell in the middle.
      const leg = Array.from({ length: 13 }, (_, j): Spot => { const k = j / 12; return at(foot, side * wide * 4 * k * (1 - k), k * H); });
      line(...leg);
      for (let b = 0; b < Math.max(bars, cross ? 1 : 0); b++) slash(leg[6], leg[8], (b - (bars - 1) / 2) * 1.1, 0.1, 0.05);
    }
    if (t.form === "popcorn") out.push(oval(at(top, 0, -0.06), right, 0.34, 0.14));
    else line(at(top, -0.3, 0), at(top, 0.3, 0));
    return out;
  }

  for (const f of feet) {
    const l = dist(f, top) || 1, u: Spot = [(top[0] - f[0]) / l, (top[1] - f[1]) / l];
    const start: Spot = t.post ? f : extended ? [f[0] + u[0] * 0.38, f[1] + u[1] * 0.38] : [f[0] + u[0] * 0.14, f[1] + u[1] * 0.14];
    if (extended && !t.post) out.push(oval([f[0] + u[0] * 0.24, f[1] + u[1] * 0.24], u, 0.14, 0.1));
    if (cross && !joined && !t.post) {
      // Crosses that share a place come together at the foot.
      const wide = crowd > 1 ? 0.19 : 0.28, low = crowd > 1 ? 0.13 : 0.28, from = Math.max(L - 0.95, (crowd > 1 ? 0.2 : 0.14) * L, extended ? 0.4 : 0), high = t.kind === "rsc" ? 0.68 : 0.86;
      // Into a row further down, a long stem leads to the cross.
      if (sign.stitch.below) line(start, at(f, 0, from + (0.86 * L - from) / 2));
      if (t.kind === "rsc") line(...Array.from({ length: 13 }, (_, i): Spot => at(f, (i / 12 - 0.5) * 0.66, 0.88 * L + 0.07 * sin((i * TAU) / 12))));
      line(at(f, -low, from), at(f, wide, high * L)); line(at(f, low, from), at(f, -wide, high * L));
    } else {
      if (t.post) {
        const way = t.post === "front" ? -1 : 1;
        line(top, at(f, 0, 0.18), at(f, 0.03 * way, 0.02), at(f, 0.12 * way, -0.09), at(f, 0.25 * way, -0.1), at(f, 0.35 * way, 0), at(f, 0.36 * way, 0.14));
      } else line(start, top);
      for (let b = 0; b < bars; b++) slash(start, top, (sign.crossed ? 0.78 : 0.56) + (b - (bars - 1) / 2) * (0.34 / Math.max(1, l - 0.2)), 0.22, 0.09);
      if (cross) slash(start, top, 0.55, 0.22, 0);
    }
    if (t.loop) {
      const way = t.loop === "front" ? -1 : 1;
      out.push({ points: Array.from({ length: 9 }, (_, i): Spot => { const k = i / 4 - 1; return at(f, 0.32 * k, (way > 0 ? 0.13 : -0.02) - way * 0.17 * k * k); }), bold: 0.85 });
    }
  }
  if (!cross) line(at(top, -0.33, 0), at(top, 0.33, 0));
  return out;
}

function dist(a: Spot, b: Spot): number { const x = b[0] - a[0], y = b[1] - a[1]; return Math.sqrt(x * x + y * y); }
export function oval(c: Spot, u: Spot, a: number, b: number): Stroke {
  return { closed: true, points: Array.from({ length: 20 }, (_, i): Spot => { const x = a * cos((i * TAU) / 20), y = b * sin((i * TAU) / 20); return [c[0] + u[0] * x - u[1] * y, c[1] + u[1] * x + u[0] * y]; }) };
}
