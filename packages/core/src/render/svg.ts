import type { SimResult } from "../sim/simulate.js";
import { TUNING } from "../sim/tuning.js";
import type { Vec } from "../sim/place.js";
import type { Pattern } from "../types.js";
import { accessories } from "./accessories.js";
import { cameraFor, VIEWS, type View } from "./camera.js";
import { INK, PAPER, renderPhoto } from "./photo.js";
import { kindColor, mix, segments, strainColor, toHex, yarnColor } from "./segments.js";

export type ColorBy = "yarn" | "stitch" | "strain";
export interface SvgOptions { view: View; colorBy?: ColorBy; width?: number }

/** Draws the solved model: `model` and `preview` lit and in perspective, and the other views to scale. */
export function renderSvg(pattern: Pattern, sim: SimResult, opts: SvgOptions): string {
  if (!VIEWS.includes(opts.view)) throw new Error(`Unknown view "${opts.view}". Use one of ${VIEWS.join(", ")}.`);
  if (opts.view === "model" || opts.view === "preview") return renderPhoto(pattern, sim, opts);
  const camera = cameraFor(pattern, sim.positions, opts.view);
  const width = Math.max(64, Math.min(4096, Math.round(opts.width ?? 640)));
  const x = sim.positions, n = pattern.stitches.length;
  const along = (i: number, axis: Vec) => x[3 * i] * axis[0] + x[3 * i + 1] * axis[1] + x[3 * i + 2] * axis[2];

  let left = Infinity, rightmost = -Infinity, bottom = Infinity, top = -Infinity, far = Infinity, near = -Infinity;
  const px = new Float64Array(n), py = new Float64Array(n), depth = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = along(i, camera.right); py[i] = along(i, camera.up); depth[i] = along(i, camera.eye);
    left = Math.min(left, px[i]); rightmost = Math.max(rightmost, px[i]);
    bottom = Math.min(bottom, py[i]); top = Math.max(top, py[i]);
    far = Math.min(far, depth[i]); near = Math.max(near, depth[i]);
  }
  const extra = accessories(pattern, x, camera.sky);
  const spots = Array.from({ length: extra.positions.length / 3 }, (_, i) => [camera.right, camera.up, camera.eye].map((axis) => extra.positions[3 * i] * axis[0] + extra.positions[3 * i + 1] * axis[1] + extra.positions[3 * i + 2] * axis[2]));
  for (const [u, v] of spots) { left = Math.min(left, u); rightmost = Math.max(rightmost, u); bottom = Math.min(bottom, v); top = Math.max(top, v); }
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
  const body = lines.map((s) => ({ z: s.z, draw: () => {
    const base = strain ? strainColor(Math.min(sim.strain[s.a], sim.strain[s.b]), TUNING.strainLimit) : opts.colorBy === "stitch" ? kindColor(pattern.stitches[s.a].kind) : yarnColor(pattern, s.a);
    // What lies further away fades toward the paper, which keeps the near side readable.
    const fade = near - far > thick ? (0.55 * (near - s.z)) / (near - far) : 0;
    const d = `M${f2(sx(px[s.a]))} ${f2(sy(py[s.a]))}L${f2(sx(px[s.b]))} ${f2(sy(py[s.b]))}`;
    return `<path d="${d}" stroke="${toHex(mix(mix(base, INK, 0.45), PAPER, fade))}" stroke-width="${edge}"/>` +
      `<path d="${d}" stroke="${toHex(mix(s.kind === "post" ? mix(base, INK, 0.1) : base, PAPER, fade))}" stroke-width="${stroke}"/>`;
  } }));
  extra.colors.forEach((color, k) => {
    const [a, b, c] = [spots[3 * k], spots[3 * k + 1], spots[3 * k + 2]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0) return;
    const z = (a[2] + b[2] + c[2]) / 3, normal = [0, 1, 2].map((i) => extra.normals[9 * k + i] + extra.normals[9 * k + 3 + i] + extra.normals[9 * k + 6 + i]) as Vec;
    const facing = (normal[0] * camera.eye[0] + normal[1] * camera.eye[1] + normal[2] * camera.eye[2]) / 3;
    const fade = near - far > thick ? Math.max(0, (0.55 * (near - z)) / (near - far)) : 0;
    const fill = toHex(mix(mix(color, INK, 0.3 * (1 - Math.max(0, facing))), PAPER, fade));
    body.push({ z: z + (extra.painted[k] ? 1.4 : 0.6) * thick, draw: () => `<path d="M${[a, b, c].map((p) => `${f2(sx(p[0]))} ${f2(sy(p[1]))}`).join("L")}Z" fill="${fill}" stroke="${fill}" stroke-width="0.7"/>` });
  });
  if (extra.colors.length) body.sort((p, q) => p.z - q.z);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
    `<title>${escapeXml(pattern.name)}, ${opts.view} view${strain ? ", coloured by strain" : opts.colorBy === "stitch" ? ", coloured by stitch" : ""}</title>`,
    `<rect width="${width}" height="${height}" fill="${toHex(PAPER)}"/>`,
    `<g fill="none" stroke-linecap="round">`, ...body.map((b) => b.draw()), `</g>`,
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

export function f2(v: number): number { return Math.round(v * 100) / 100 + 0; }
export function escapeXml(s: string): string {
  // Control characters are not allowed in XML at all.
  return s.replace(/[\u0000-\u001f\ufffe\uffff]/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
