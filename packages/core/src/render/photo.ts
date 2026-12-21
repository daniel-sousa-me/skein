import { noise } from "../math/random.js";
import { buildModel } from "../sim/model.js";
import { add, cross, dot, length, scale, sub, type Vec } from "../sim/place.js";
import type { SimResult } from "../sim/simulate.js";
import { TUNING } from "../sim/tuning.js";
import type { Pattern } from "../types.js";
import { accessories } from "./accessories.js";
import { cameraFor } from "./camera.js";
import { plumpStrands, type Strand } from "./plump.js";
import { mix, segments, strainColor, toHex, yarnColor, type Rgb } from "./segments.js";
import { escapeXml, f2, type SvgOptions } from "./svg.js";

export const PAPER: Rgb = [0xfa, 0xf8, 0xf4], INK: Rgb = [0x2b, 0x27, 0x22];
const SHADE: Rgb = [0x1e, 0x18, 0x30], LIGHT: Rgb = [0xff, 0xfb, 0xf0];
/** Distance of the eye, in radii of the model. */
const DISTANCE = 4.5;

/**
 * The model on a table: perspective, a light from the upper left, and the shadows it casts.
 * `model` keeps every stitch and gap sharp. `preview` shows plump, fuzzy yarn.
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
  // Large pieces have small stitches in the picture, where single fibres do not show.
  const fibres = n > 3000 ? 2 : 5;
  const strain = opts.colorBy === "strain";
  const base = (a: number, b: number) => (strain ? strainColor(Math.min(sim.strain[a], sim.strain[b]), TUNING.strainLimit) : yarnColor(pattern, a));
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
  // A dark skin behind the yarn, so that dense fabric does not look like a net.
  const loose = (i: number) => pattern.stitches[i].anchors.length === 0 && pattern.stitches[i].kind === "ch";
  for (let t = 0; t < faces.length; t += 3) {
    const f = [faces[t], faces[t + 1], faces[t + 2]];
    if (f.some(loose)) continue;
    const c = scale(add(add(at(f[0]), at(f[1])), at(f[2])), 1 / 3);
    const facing = cross(sub(at(f[1]), at(f[0])), sub(at(f[2]), at(f[0])));
    items.push({ z: dot(c, eye) - middle[2] - (soft ? 1.4 : 0.7) * thick, draw: () => {
      const color = toHex(mix(lit(base(f[0], f[0]), 0.8 * brightness(c, facing)), SHADE, 0.25));
      return `<path d="M${f.map((i) => `${f2(sx(q[i][0]))} ${f2(sy(q[i][1]))}`).join("L")}Z" fill="${color}" stroke="${color}" stroke-width="1"/>`;
    } });
  }
  if (soft) plumpStrands(pattern, x).forEach((s, order) => {
    const a = project(s.from), b = project(s.to), z = (a[2] + b[2]) / 2;
    items.push({ z: z - (s.under ? 1.2 * s.r : 0), draw: () => softStrand(s, a, b, z, order) });
  });
  else for (const s of segments(pattern)) {
    const [a, b] = [q[s.a], q[s.b]], z = (a[2] + b[2]) / 2;
    items.push({ z, draw: () => {
      const p = scale(add(at(s.a), at(s.b)), 0.5), b1 = brightness(p, add(normal[s.a], normal[s.b]));
      const color = base(s.a, s.b), w = s.bulk * thick * zoom * size(z), move = 0.17 * w;
      const line = (dx: number, dy: number) => `M${f2(sx(a[0]) + dx)} ${f2(sy(a[1]) + dy)}L${f2(sx(b[0]) + dx)} ${f2(sy(b[1]) + dy)}`;
      return `<path d="${line(0, 0)}" stroke="${toHex(lit(color, b1 - 0.4))}" stroke-width="${f2(w * 1.18)}"/>` +
        `<path d="${line(-move * 0.4, -move * 0.5)}" stroke="${toHex(lit(color, b1 - 0.06))}" stroke-width="${f2(w * 0.86)}"/>` +
        `<path d="${line(-move * 0.8, -move)}" stroke="${toHex(mix(lit(color, b1), LIGHT, 0.05 + 0.17 * b1))}" stroke-width="${f2(w * 0.36)}"/>`;
    } });
  }
  /** A strand with a soft edge, the twist of its plies, and a few loose fibres. */
  function softStrand(s: Strand, a: Vec, b: Vec, z: number, order: number): string {
    const b1 = brightness(scale(add(s.from, s.to), 0.5), normal[s.stitch]) - (s.under ? 0.12 : 0);
    const color = base(s.stitch, s.stitch), w = 2 * s.r * zoom * size(z);
    const ax = sx(a[0]), ay = sy(a[1]), bx = sx(b[0]), by = sy(b[1]);
    const dx = bx - ax, dy = by - ay, l = Math.max(Math.sqrt(dx * dx + dy * dy), 1e-6), ux = dx / l, uy = dy / l;
    const line = (move: number) => `M${f2(ax - move)} ${f2(ay - 1.2 * move)}L${f2(bx - move)} ${f2(by - 1.2 * move)}`;
    const hex = (light: number) => toHex(lit(color, light));
    let out = `<path d="${line(0)}" stroke="${hex(b1 - 0.34)}" stroke-width="${f2(w * 1.12)}"/>` +
      `<path d="${line(0.05 * w)}" stroke="${hex(b1 - 0.1)}" stroke-width="${f2(w * 0.86)}"/>` +
      `<path d="${line(0.11 * w)}" stroke="${hex(b1 + 0.06)}" stroke-width="${f2(w * 0.5)}"/>`;
    // The plies wind around the strand.
    const step = 0.42 * w;
    let plies = "";
    for (let t = step / 2; t < l; t += step) plies += `M${f2(ax + ux * t - uy * 0.36 * w)} ${f2(ay + uy * t + ux * 0.36 * w)}L${f2(ax + ux * (t + 0.36 * w) + uy * 0.36 * w)} ${f2(ay + uy * (t + 0.36 * w) - ux * 0.36 * w)}`;
    if (plies) out += `<path d="${plies}" stroke="${hex(b1 - 0.3)}" stroke-opacity="0.4" stroke-width="${f2(0.09 * w)}"/>`;
    let hairs = "";
    for (let k = 0; k < fibres; k++) {
      const r = (axis: number) => noise(order * 16 + k, axis);          // from -1 to 1
      const t = (0.5 + 0.5 * r(4)) * l, side = r(5) < 0 ? -1 : 1, out = (0.62 + 0.28 * Math.abs(r(6))) * w * side, lean = r(7) * 0.7 * w;
      const px = ax + ux * t - uy * 0.3 * w * side, py = ay + uy * t + ux * 0.3 * w * side;
      hairs += `M${f2(px)} ${f2(py)}Q${f2(ax + ux * t - uy * out)} ${f2(ay + uy * t + ux * out)} ${f2(ax + ux * (t + lean) - uy * out * 1.05)} ${f2(ay + uy * (t + lean) + ux * out * 1.05)}`;
    }
    return out + `<path d="${hairs}" stroke="${hex(b1 + 0.12)}" stroke-opacity="0.45" stroke-width="${f2(0.055 * w)}"/>`;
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
  if (n === 0) left = rightmost = bottom = top = 0;
  const margin = 0.07 * width, spanX = Math.max(rightmost - left, thick), spanY = Math.max(top - bottom, thick);
  const zoom = Math.min((width - 2 * margin) / spanX, (1.3 * width) / spanY);
  const height = Math.round(spanY * zoom + 2 * margin);
  const sx = (v: number) => width / 2 + (v - (left + rightmost) / 2) * zoom;
  const sy = (v: number) => margin + (top - v) * zoom;
  const cast = shade.map(([a, b]) => `M${f2(sx(a[0]))} ${f2(sy(a[1]))}L${f2(sx(b[0]))} ${f2(sy(b[1]))}`).join("");
  const under = extra.colors.map((_, k) => (shapes.length && facingEye(3 * k) ? `M${[0, 1, 2].map((j) => `${f2(sx(shapes[3 * k + j][0]))} ${f2(sy(shapes[3 * k + j][1]))}`).join("L")}Z` : "")).join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
    `<title>${escapeXml(pattern.name)}${strain ? ", coloured by strain" : ""}</title>`,
    `<defs><filter id="shadow" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><feGaussianBlur stdDeviation="${f2(0.9 * thick * zoom)}"/></filter></defs>`,
    `<rect width="${width}" height="${height}" fill="${toHex(PAPER)}"/>`,
    ...(cast ? [`<g opacity="0.3" filter="url(#shadow)"><path d="${cast}" fill="none" stroke="${toHex(SHADE)}" stroke-width="${f2(1.7 * thick * zoom)}" stroke-linecap="round"/>${under && `<path d="${under}" fill="${toHex(SHADE)}" stroke="${toHex(SHADE)}"/>`}</g>`] : []),
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">`, ...items.map((i) => i.draw()), `</g>`,
    `</svg>`, "",
  ].join("\n");
}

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
