import { findJoints } from "../sim/joints.js";
import type { Pattern } from "../types.js";

/** A visible length of yarn between two stitches. */
export interface Segment { a: number; b: number; kind: "yarn" | "post"; /** How much thicker than one strand it looks. */ bulk: number }

/** The yarn path and the posts, which is what both the snapshots and the viewer draw. */
export function segments(pattern: Pattern): Segment[] {
  const out: Segment[] = [];
  for (const s of pattern.strands) for (let i = 0; i + 1 < s.stitches.length; i++) out.push({ a: s.stitches[i], b: s.stitches[i + 1], kind: "yarn", bulk: 1 });
  // Chains that bridge two pieces are fastened to both.
  for (const [a, b] of findJoints(pattern).links) out.push({ a, b, kind: "yarn", bulk: 1 });
  const seen = new Set<string>();
  for (const s of pattern.stitches) for (const a of s.anchors) {
    const key = `${s.id} ${a.stitch}`;
    if (a.stitch === s.id || seen.has(key)) continue;
    seen.add(key);
    out.push({ a: s.id, b: a.stitch, kind: "post", bulk: 1 + 0.25 * ((s.legs ?? 1) - 1) });
  }
  return out;
}

export type Rgb = [number, number, number];

export function parseColor(text: string): Rgb {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)?.[1];
  if (!hex) return [0xb0, 0xa8, 0x9c];
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return a.map((v, k) => Math.round(v + (b[k] - v) * t)) as Rgb;
}

export function toHex(c: Rgb): string {
  return "#" + c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
}

const NEUTRAL: Rgb = [0xd8, 0xd3, 0xc8], RED: Rgb = [0xd0, 0x1f, 0x1f];

/** Neutral at rest, red at the strain limit and above. */
export function strainColor(strain: number, limit: number): Rgb {
  return mix(NEUTRAL, RED, Math.max(0, Math.min(1, strain / limit)));
}

export function yarnColor(pattern: Pattern, stitch: number): Rgb {
  const yarn = pattern.contexts[pattern.stitches[stitch].context]?.yarns[0];
  return parseColor(pattern.yarns[yarn]?.color ?? "");
}
