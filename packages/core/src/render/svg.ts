import type { SimResult } from "../sim/simulate.js";
import { TUNING } from "../sim/tuning.js";
import type { Pattern } from "../types.js";
import { mix, segments, strainColor, toHex, yarnColor, type Rgb } from "./segments.js";

export type View = "front" | "side" | "top" | "iso";
export const VIEWS: readonly View[] = ["front", "side", "top", "iso"];
export type ColorBy = "yarn" | "strain";
export interface SvgOptions { view: View; colorBy?: ColorBy; width?: number }

type Axis = readonly [number, number, number];
const R2 = 1 / Math.sqrt(2), R3 = 1 / Math.sqrt(3), R6 = 1 / Math.sqrt(6);
/** Screen right, screen up and the direction toward the eye, in the model frame. */
const CAMERAS: Record<View, { right: Axis; up: Axis; eye: Axis }> = {
  front: { right: [1, 0, 0], up: [0, 1, 0], eye: [0, 0, 1] },
  side: { right: [0, 0, -1], up: [0, 1, 0], eye: [1, 0, 0] },
  top: { right: [1, 0, 0], up: [0, 0, -1], eye: [0, 1, 0] },
  iso: { right: [R2, 0, -R2], up: [-R6, 2 * R6, -R6], eye: [R3, R3, R3] },
};

const PAPER: Rgb = [0xfa, 0xf8, 0xf4], INK: Rgb = [0x2b, 0x27, 0x22];

/** Draws the solved model as an orthographic projection. */
export function renderSvg(pattern: Pattern, sim: SimResult, opts: SvgOptions): string {
  const camera = CAMERAS[opts.view];
  if (!camera) throw new Error(`Unknown view "${opts.view}". Use one of ${VIEWS.join(", ")}.`);
  const width = Math.max(64, Math.min(4096, Math.round(opts.width ?? 640)));
  const x = sim.positions, n = pattern.stitches.length;
  const along = (i: number, axis: Axis) => x[3 * i] * axis[0] + x[3 * i + 1] * axis[1] + x[3 * i + 2] * axis[2];

  let left = Infinity, rightmost = -Infinity, bottom = Infinity, top = -Infinity, far = Infinity, near = -Infinity;
  const px = new Float64Array(n), py = new Float64Array(n), depth = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = along(i, camera.right); py[i] = along(i, camera.up); depth[i] = along(i, camera.eye);
    left = Math.min(left, px[i]); rightmost = Math.max(rightmost, px[i]);
    bottom = Math.min(bottom, py[i]); top = Math.max(top, py[i]);
    far = Math.min(far, depth[i]); near = Math.max(near, depth[i]);
  }
  if (n === 0) left = rightmost = bottom = top = far = near = 0;
  const thick = (pattern.contexts[0]?.stitchMm ?? 5) * 0.42;
  const spanX = Math.max(rightmost - left, thick), spanY = Math.max(top - bottom, thick);
  const margin = 24, footer = 40;
  const room = width - 2 * margin;
  // Tall pieces are kept to one and a half times the width.
  const zoom = Math.min(room / (spanX + thick), (1.5 * width) / (spanY + thick));
  const height = Math.round((spanY + thick) * zoom + 2 * margin + footer);
  const sx = (v: number) => width / 2 + (v - (left + rightmost) / 2) * zoom;
  const sy = (v: number) => margin + (thick / 2 + (top - v)) * zoom;

  const strain = opts.colorBy === "strain";
  const lines = segments(pattern).map((s, order) => ({ ...s, order, z: (depth[s.a] + depth[s.b]) / 2 }));
  lines.sort((p, q) => p.z - q.z || p.order - q.order);
  const stroke = f2(thick * zoom), edge = f2(thick * zoom * 1.35);
  const body = lines.map((s) => {
    const base = strain ? strainColor(Math.min(sim.strain[s.a], sim.strain[s.b]), TUNING.strainLimit) : yarnColor(pattern, s.a);
    // What lies further away fades toward the paper, which keeps the near side readable.
    const fade = near - far > thick ? (0.55 * (near - s.z)) / (near - far) : 0;
    const d = `M${f2(sx(px[s.a]))} ${f2(sy(py[s.a]))}L${f2(sx(px[s.b]))} ${f2(sy(py[s.b]))}`;
    return `<path d="${d}" stroke="${toHex(mix(mix(base, INK, 0.45), PAPER, fade))}" stroke-width="${edge}"/>` +
      `<path d="${d}" stroke="${toHex(mix(s.kind === "post" ? mix(base, INK, 0.1) : base, PAPER, fade))}" stroke-width="${stroke}"/>`;
  });

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
    `<title>${escapeXml(pattern.name)}, ${opts.view} view${strain ? ", coloured by strain" : ""}</title>`,
    `<rect width="${width}" height="${height}" fill="${toHex(PAPER)}"/>`,
    `<g fill="none" stroke-linecap="round">`, ...body, `</g>`,
    scaleBar(margin, height - margin, zoom, room),
    `</svg>`, "",
  ].join("\n");
}

function scaleBar(x: number, y: number, zoom: number, room: number): string {
  let cm = 1;
  for (const c of [1, 2, 5, 10, 20, 50, 100, 200, 500]) if (c * 10 * zoom <= Math.max(room / 3, 10 * zoom)) cm = c;
  const w = f2(cm * 10 * zoom);
  return `<g fill="none" stroke="${toHex(INK)}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M${x} ${y - 5}V${y}H${f2(x + w)}V${y - 5}"/><path d="${lettering(`${cm} cm`, x, y - 10)}"/></g>`;
}

/** Strokes on a 4 x 8 grid with the baseline at 0. Drawing the text avoids depending on fonts. */
const GLYPHS: Record<string, string> = {
  "0": "0,6 0,2 1,0 3,0 4,2 4,6 3,8 1,8 0,6", "1": "1,6 2.5,8 2.5,0", "2": "0,7 1,8 3,8 4,7 4,5 0,0 4,0",
  "5": "4,8 0,8 0,5 3,5 4,4 4,1 3,0 0,0", c: "4,4 3,5 1,5 0,4 0,1 1,0 3,0 4,1", m: "0,0 0,5 1.5,5 2,4 2,0|2,4 2.5,5 3.5,5 4,4 4,0", " ": "",
};

function lettering(text: string, x: number, y: number): string {
  let out = "";
  [...text].forEach((c, i) => {
    for (const line of (GLYPHS[c] ?? "").split("|").filter(Boolean))
      line.split(" ").forEach((p, k) => {
        const [gx, gy] = p.split(",").map(Number);
        out += `${k ? "L" : "M"}${f2(x + (i * 6 + gx) * 1.25)} ${f2(y - gy * 1.25)}`;
      });
  });
  return out;
}

function f2(v: number): number { return Math.round(v * 100) / 100 + 0; }
function escapeXml(s: string): string {
  // Control characters are not allowed in XML at all.
  return s.replace(/[\u0000-\u001f\ufffe\uffff]/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
