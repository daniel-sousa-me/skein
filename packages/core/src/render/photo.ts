import { buildModel } from "../sim/model.js";
import { add, cross, dot, length, scale, sub, type Vec } from "../sim/place.js";
import type { SimResult } from "../sim/simulate.js";
import { TUNING } from "../sim/tuning.js";
import type { Pattern } from "../types.js";
import { accessories } from "./accessories.js";
import { cameraFor } from "./camera.js";
import { paint as paintYarn } from "./paint.js";
import { pngBase64 } from "./png.js";
import { fabric, kindColor, mix, segments, strainColor, symbolColors, toHex, yarnColor, type Rgb } from "./segments.js";
import { escapeXml, f2, type SvgOptions } from "./svg.js";
import { tubes } from "./tubes.js";

export const PAPER: Rgb = [0xfa, 0xf8, 0xf4], INK: Rgb = [0x2b, 0x27, 0x22];
const SHADE: Rgb = [0x1e, 0x18, 0x30], LIGHT: Rgb = [0xff, 0xfb, 0xf0];
/** Distance of the eye, in radii of the model. */
const DISTANCE = 4.5;

/**
 * The model on a table: perspective, a light from the upper left, and the shadows it casts.
 * `model` shows the symbol of every stitch in its place. `preview` follows the yarn through the loops.
 */
export function renderPhoto(pattern: Pattern, sim: SimResult, opts: SvgOptions): string {
  const x = sim.positions, n = pattern.stitches.length;
  const soft = opts.view === "preview";
  const camera = cameraFor(pattern, x, opts.view), { right, up, eye, sky } = camera;
  const at = (i: number): Vec => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
  const width = Math.max(64, Math.min(4096, Math.round(opts.width ?? 640)));
  const thick = (pattern.contexts[0]?.stitchMm ?? 5) * 0.56;

  // The light is fixed to the camera, but always comes from above the ground.
  const l = add(add(scale(right, -0.6), sky), scale(cross(right, sky), 0.55));
  const light = scale(l, 1 / length(l));

  const low: Vec = [Infinity, Infinity, Infinity], high: Vec = [-Infinity, -Infinity, -Infinity];
  let ground = Infinity;
  for (let i = 0; i < n; i++) {
    const p = at(i);
    [right, up, eye].forEach((axis, k) => { const v = dot(p, axis); low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
    ground = Math.min(ground, dot(p, sky) - thick / 2);
  }
  const extra = accessories(pattern, x, sky);
  const corner = (i: number): Vec => [extra.positions[3 * i], extra.positions[3 * i + 1], extra.positions[3 * i + 2]];
  const corners = Array.from({ length: extra.positions.length / 3 }, (_, i) => corner(i));
  for (const p of corners) {
    [right, up, eye].forEach((axis, k) => { const v = dot(p, axis); low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
    ground = Math.min(ground, dot(p, sky));
  }
  if (n === 0) { low.fill(0); high.fill(0); ground = 0; }
  const middle = low.map((v, k) => (v + high[k]) / 2);
  const radius = Math.max(thick, length(sub(high, low)) / 2), far = DISTANCE * radius;
  /** Position on the picture before it is fitted to the page, distance toward the eye, and size. */
  const project = (p: Vec): Vec => {
    const z = dot(p, eye) - middle[2], s = far / (far - Math.min(z, 0.8 * far));
    return [(dot(p, right) - middle[0]) * s, (dot(p, up) - middle[1]) * s, z];
  };
  const size = (z: number) => far / (far - z);

  // Which way the fabric faces at each stitch.
  const normal: Vec[] = Array.from({ length: n }, () => [0, 0, 0]);
  const faces = buildModel(pattern).faces;
  for (let t = 0; t < faces.length; t += 3) {
    const [a, b, c] = [faces[t], faces[t + 1], faces[t + 2]];
    const f = cross(sub(at(b), at(a)), sub(at(c), at(a)));
    for (const i of [a, b, c]) normal[i] = add(normal[i], f);
  }
  const shadowed = shadowMap(pattern, at, corners, light, right, sky, thick);
  const paint = opts.colorBy ?? "yarn";
  const base = (id: number) => (paint === "strain" ? strainColor(sim.strain[id], TUNING.strainLimit) : paint === "stitch" ? kindColor(pattern.stitches[id].kind) : yarnColor(pattern, id));
  /** The symbols of the stitches, and the plain fabric behind them. */
  const pair = (id: number) => (paint === "yarn" ? symbolColors(base(id)) : { sign: base(id), fabric: mix(base(id), [0xff, 0xff, 0xff], 0.7) });
  /** From 0 in the dark to 1 in full light. */
  const brightness = (p: Vec, facing: Vec): number => {
    const l = length(facing);
    // Fabric seen from behind faces the other way.
    const side = l < 1e-9 ? 0 : (dot(facing, eye) < 0 ? -1 : 1) / l;
    const direct = side === 0 ? 0.7 : Math.max(0, 0.25 + 0.75 * side * dot(facing, light));
    return 0.3 + 0.7 * direct * (1 - 0.75 * shadowed(p, scale(facing, side)));
  };
  const lit = (c: Rgb, b: number) => mix(mix(c, SHADE, 0.72 * (1 - b)), LIGHT, 0.16 * Math.max(0, b - 0.7) / 0.3);

  const q = Array.from({ length: n }, (_, i) => project(at(i)));
  const items: { z: number; draw: () => string }[] = [];
  // Light fabric behind the symbols.
  const skin = fabric(pattern, faces, soft);
  for (let t = 0; t < skin.length; t += 3) {
    const f = [skin[t], skin[t + 1], skin[t + 2]];
    const c = scale(add(add(at(f[0]), at(f[1])), at(f[2])), 1 / 3);
    const facing = cross(sub(at(f[1]), at(f[0])), sub(at(f[2]), at(f[0])));
    items.push({ z: dot(c, eye) - middle[2] - 0.7 * thick, draw: () => {
      const color = toHex(lit(pair(f[0]).fabric, 0.12 + 0.88 * brightness(c, facing)));
      return `<path d="M${f.map((i) => `${f2(sx(q[i][0]))} ${f2(sy(q[i][1]))}`).join("L")}Z" fill="${color}" stroke="${color}" stroke-width="1" opacity="0.9"/>`;
    } });
  }
  const covered = hiding(skin.map((i) => q[i]), 0.6 * thick);
  const yarn = soft ? tubes(pattern, "yarn")(x) : undefined;
  const { at: line, open, stitch, joined, count } = yarn ?? tubes(pattern, "symbols")(x);
  const spot = (i: number): Vec => [line[4 * i], line[4 * i + 1], line[4 * i + 2]];
  for (let start = 0; !soft && start < count - 1;) {
    // A short length at a time, so that what lies in front is drawn over it.
    let end = start + 1;
    while (joined[end] && end - start < 3 && stitch[end] === stitch[start]) end++;
    const from = start, to = end, mid = spot(Math.floor((from + to) / 2)), z = dot(mid, eye) - middle[2];
    start = joined[end] ? end : end + 1;
    // Yarn behind closed fabric cannot be seen. Leaving it out keeps the picture small.
    if (covered(project(mid), 1.3 * thick)) continue;
    items.push({ z: z + 0.4 * thick, draw: () => strand(from, to, mid, z) });
  }
  /** A stroke of a symbol, or the line between two of them. */
  function strand(from: number, to: number, mid: Vec, z: number): string {
    const id = stitch[from], half = Math.floor((from + to) / 2), b1 = brightness(mid, normal[id]), { sign, fabric } = pair(id);
    const w = 2 * line[4 * half + 3] * zoom * size(z), p: [number, number][] = [];
    for (let i = from; i <= to; i++) { const [a, b] = project(spot(i)); p.push([sx(a), sy(b)]); }
    const path = (dx: number, dy: number) => "M" + p.map(([a, b]) => `${f1(a + dx)} ${f1(b + dy)}`).join("L");
    if (open[half] === 0) return `<path d="${path(0, 0)}" stroke="${toHex(lit(mix(fabric, sign, 0.5), b1))}" stroke-width="${f2(w)}"/>`;
    return `<path d="${path(0, 0)}" stroke="${toHex(lit(sign, b1 - 0.4))}" stroke-width="${f2(w * 1.14)}"/>` +
      `<path d="${path(-0.04 * w, -0.05 * w)}" stroke="${toHex(lit(sign, b1 - 0.04))}" stroke-width="${f2(w * 0.86)}"/>` +
      `<path d="${path(-0.13 * w, -0.16 * w)}" stroke="${toHex(mix(lit(sign, b1), LIGHT, 0.05 + 0.17 * Math.max(0, b1)))}" stroke-width="${f2(w * 0.36)}"/>`;
  }
  const spots = corners.map(project);
  const facingEye = (t: number) => { const [a, b, c] = [spots[t], spots[t + 1], spots[t + 2]]; return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0; };
  extra.colors.forEach((color, k) => {
    const t = 3 * k;
    if (!facingEye(t)) return;
    items.push({ z: (spots[t][2] + spots[t + 1][2] + spots[t + 2][2]) / 3 + (extra.painted[k] ? 1.2 : 0.45) * thick, draw: () => {
      const m = [0, 1, 2].reduce<Vec>((sum, j) => add(sum, [extra.normals[3 * (t + j)], extra.normals[3 * (t + j) + 1], extra.normals[3 * (t + j) + 2]]), [0, 0, 0]);
      const c = scale(add(add(corners[t], corners[t + 1]), corners[t + 2]), 1 / 3);
      let fill = lit(color, brightness(c, m));
      if (extra.glossy[k]) {
        // The light mirrored on plastic, brightest halfway between the light and the eye.
        const h = add(light, eye), s = Math.max(0, dot(m, h) / (length(m) * length(h))), q = s * s * s * s, shine = q * q * q * q;
        fill = mix(fill, LIGHT, 0.85 * shine * shine * shine);
      }
      const hex = toHex(fill);
      return `<path d="M${[0, 1, 2].map((j) => `${f2(sx(spots[t + j][0]))} ${f2(sy(spots[t + j][1]))}`).join("L")}Z" fill="${hex}" stroke="${hex}" stroke-width="0.7"/>`;
    } });
  });
  items.sort((p, r) => p.z - r.z);

  // The shadow on the ground, when it is seen from above.
  const drop = (p: Vec) => project(sub(p, scale(light, (dot(p, sky) - ground) / dot(light, sky))));
  const shade = dot(eye, sky) > 0.05 ? segments(pattern).map((s) => [drop(at(s.a)), drop(at(s.b))]) : [];
  const shapes = dot(eye, sky) > 0.05 ? corners.map(drop) : [];

  let left = Infinity, rightmost = -Infinity, bottom = Infinity, top = -Infinity;
  for (const [u, v, z] of [...q, ...shade.flat(), ...spots, ...shapes]) {
    const r = (thick / 2) * size(Math.min(z, 0.8 * far));
    left = Math.min(left, u - r); rightmost = Math.max(rightmost, u + r); bottom = Math.min(bottom, v - r); top = Math.max(top, v + r);
  }
  // Loops and bobbles may stand further out than the stitches they belong to.
  for (let i = 0; i < count; i++) { const [u, v] = project(spot(i)); left = Math.min(left, u); rightmost = Math.max(rightmost, u); bottom = Math.min(bottom, v); top = Math.max(top, v); }
  if (n === 0) left = rightmost = bottom = top = 0;
  const margin = 0.07 * width, spanX = Math.max(rightmost - left, thick), spanY = Math.max(top - bottom, thick);
  const zoom = Math.min((width - 2 * margin) / spanX, (1.3 * width) / spanY);
  const height = Math.round(spanY * zoom + 2 * margin);
  const sx = (v: number) => width / 2 + (v - (left + rightmost) / 2) * zoom;
  const sy = (v: number) => margin + (top - v) * zoom;
  const title = `${escapeXml(pattern.name)}${paint === "strain" ? ", coloured by strain" : paint === "stitch" ? ", coloured by stitch" : ""}`;
  if (soft) {
    const seen = dot(eye, sky) > 0.05;
    const rgb = paintYarn({
      width, height, right, up, eye, sky, light, ground: seen ? ground : undefined, yarn: yarn!, colorOf: base, skin: skin.map(at), skinOf: skin.filter((_, i) => i % 3 === 0), extra, paper: PAPER,
      look: (p) => { const [u, v, z] = project(p); return [sx(u), sy(v), z, zoom * size(Math.min(z, 0.8 * far))]; },
      thick: 0.225 * (pattern.contexts[0]?.stitchMm ?? 5),
    });
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
      `<title>${title}</title>`,
      `<image width="${width}" height="${height}" xlink:href="data:image/png;base64,${pngBase64(rgb, width, height)}"/>`, `</svg>`, "",
    ].join("\n");
  }
  const cast = shade.map(([a, b]) => `M${f2(sx(a[0]))} ${f2(sy(a[1]))}L${f2(sx(b[0]))} ${f2(sy(b[1]))}`).join("");
  const under = extra.colors.map((_, k) => (shapes.length && facingEye(3 * k) ? `M${[0, 1, 2].map((j) => `${f2(sx(shapes[3 * k + j][0]))} ${f2(sy(shapes[3 * k + j][1]))}`).join("L")}Z` : "")).join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
    `<title>${title}</title>`,
    `<defs><filter id="shadow" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><feGaussianBlur stdDeviation="${f2(0.9 * thick * zoom)}"/></filter></defs>`,
    `<rect width="${width}" height="${height}" fill="${toHex(PAPER)}"/>`,
    ...(cast ? [`<g opacity="0.3" filter="url(#shadow)"><path d="${cast}" fill="none" stroke="${toHex(SHADE)}" stroke-width="${f2(1.7 * thick * zoom)}" stroke-linecap="round"/>${under && `<path d="${under}" fill="${toHex(SHADE)}" stroke="${toHex(SHADE)}"/>`}</g>`] : []),
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">`, ...items.map((i) => i.draw()), `</g>`,
    `</svg>`, "",
  ].join("\n");
}

/** Tells whether closed fabric lies in front of a point of the picture, by more than a margin and on all sides of it. */
function hiding(corners: Vec[], cell: number): (p: Vec, margin: number) => boolean {
  const front = new Map<string, number>();
  for (let t = 0; t < corners.length; t += 3) {
    const [a, b, c] = [corners[t], corners[t + 1], corners[t + 2]], area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) continue;
    const range = (k: number) => [Math.floor(Math.min(a[k], b[k], c[k]) / cell), Math.floor(Math.max(a[k], b[k], c[k]) / cell)];
    const [i0, i1] = range(0), [j0, j1] = range(1);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x = (i + 0.5) * cell, y = (j + 0.5) * cell;
      const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
      const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]), key = `${i} ${j}`;
      if (z > (front.get(key) ?? -Infinity)) front.set(key, z);
    }
  }
  return ([x, y, z], margin) => {
    const i = Math.floor(x / cell), j = Math.floor(y / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!((front.get(`${i + a} ${j + b}`) ?? -Infinity) > z + margin)) return false;
    return true;
  };
}

/** A tenth of a pixel is enough for yarn. */
const f1 = (v: number) => String(Math.round(v * 10) / 10);

/**
 * How much of the light is blocked at a point, from 0 to 1. Keeps the yarn nearest to the light in
 * every cell of a grid across the light, and averages a few cells for a soft edge.
 */
function shadowMap(pattern: Pattern, at: (i: number) => Vec, others: Vec[], light: Vec, right: Vec, sky: Vec, thick: number): (p: Vec, facing: Vec) => number {
  let u = cross(sky, light);
  if (length(u) < 1e-6) u = right;
  u = scale(u, 1 / length(u));
  const v = cross(light, u), cell = thick;
  const nearest = new Map<string, number>();
  const spot = (p: Vec): [number, number] => [Math.floor(dot(p, u) / cell), Math.floor(dot(p, v) / cell)];
  for (const s of segments(pattern)) {
    const a = at(s.a), b = at(s.b), steps = Math.floor(length(sub(b, a)) / cell) + 1;
    for (let k = 0; k <= steps; k++) {
      const p = add(a, scale(sub(b, a), k / steps)), [i, j] = spot(p), key = `${i} ${j}`, d = dot(p, light);
      if (d > (nearest.get(key) ?? -Infinity)) nearest.set(key, d);
    }
  }
  for (const p of others) {
    const [i, j] = spot(p), key = `${i} ${j}`, d = dot(p, light);
    if (d > (nearest.get(key) ?? -Infinity)) nearest.set(key, d);
  }
  return (p, facing) => {
    // Starting a little above the fabric keeps it from shading itself.
    const from = add(p, scale(facing, 1.5 * thick)), [i, j] = spot(from), d = dot(from, light) + 1.5 * thick;
    let blocked = 0;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if ((nearest.get(`${i + a} ${j + b}`) ?? -Infinity) > d) blocked++;
    return blocked / 25;
  };
}
