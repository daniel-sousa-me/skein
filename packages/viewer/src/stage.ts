import { yarnColor, type Pattern } from "@skein/core";
import type { CSSProperties } from "react";

/*
 * Every pattern stands on its own colour: the opposite of its yarn, so that it stands out from it.
 * The colours are worked out in OKLCH, where equal steps look equal.
 */
type Lch = [light: number, chroma: number, hue: number];
const bend = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), unbend = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Reads `#abc`, `#aabbcc`. */
export function rgbOf(hex: string): [number, number, number] {
  const long = hex.length === 4 ? hex.replace(/[^#]/g, "$&$&") : hex, n = [1, 3, 5].map((i) => parseInt(long.slice(i, i + 2), 16));
  return n.every((v) => v >= 0) ? (n as [number, number, number]) : [128, 128, 128];
}
function toLch(rgb: readonly number[]): Lch {
  const [r, g, b] = rgb.map((v) => bend(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const u = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, v = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(u, v), ((Math.atan2(v, u) * 180) / Math.PI + 360) % 360];
}
/** The nearest colour that a screen can show, with less chroma where it must be. */
function toRgb([L, C, H]: Lch): string {
  for (let c = C; ; c -= 0.004) {
    const a = c * Math.cos((H * Math.PI) / 180), b = c * Math.sin((H * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const out = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c <= 0 || out.every((v) => v >= -0.001 && v <= 1.001)) return `rgb(${out.map((v) => Math.round(255 * unbend(Math.min(1, Math.max(0, v))))).join(" ")})`;
  }
}

/** The colour of most of a pattern. */
export function mainYarn(pattern: Pattern): string {
  const n = new Map<string, number>();
  for (const s of pattern.stitches) { const c = yarnColor(pattern, s.id).join(); n.set(c, (n.get(c) ?? 0) + 1); }
  const most = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "138,138,138";
  return `#${most.split(",").map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("")}`;
}

/** The stage for a yarn, by day and by night, as variables for the style sheet. */
export function stageOf(yarn: string): CSSProperties {
  const [L, C, H] = toLch(rgbOf(yarn)), hue = C < 0.012 ? 250 : (H + 180) % 360;
  const pale = L > 0.8, day: Lch = pale ? [0.47, 0.085, hue] : [0.825, 0.072, hue], night: Lch = L < 0.36 ? [0.5, 0.06, hue] : [0.33, 0.06, hue];
  return { "--day": toRgb(day), "--night": toRgb(night), "--on-day": pale ? "#fff" : "#14265c", "--on-night": "#fff" } as CSSProperties;
}

/** Colours for paper: the stage of the pattern, its yarn, and a dark and a warm one that go with any. */
export function paperColors(yarn: string): { name: string; main: string; on: string }[] {
  const [L, C, H] = toLch(rgbOf(yarn)), stage = stageOf(yarn) as Record<string, string>, own: Lch = [Math.max(0.42, Math.min(0.88, L)), C, H];
  return [{ name: "Opposite of the yarn", main: stage["--day"], on: stage["--on-day"] }, { name: "Like the yarn", main: toRgb(own), on: own[0] > 0.66 ? "#14265c" : "#fff" }, { name: "Midnight", main: "#1b2f66", on: "#fff" }, { name: "Cream", main: "#f3dfb8", on: "#4a2c14" }];
}

/** Yarn that hardly shows on the page needs an edge: by day, or by night. */
export function faint(yarn: string): "day" | "night" | undefined {
  const [L] = toLch(yarn.startsWith("rgb") ? yarn.match(/\d+/g)!.map(Number) : rgbOf(yarn));
  return L > 0.66 ? "day" : L < 0.52 ? "night" : undefined;
}
