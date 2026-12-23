import { noise } from "../math/random.js";
import { add, cross, dot, length, scale, sub, type Vec } from "../sim/place.js";
import type { Accessories } from "./accessories.js";
import type { Rgb } from "./segments.js";
import type { Tubes } from "./tubes.js";

/** Everything the painter needs to know. Vectors are in the space of the model, in mm. */
export interface Scene {
  width: number; height: number;
  /** x and y in the picture, distance toward the eye in mm, and pixels per mm there. */
  look(p: Vec): [number, number, number, number];
  right: Vec; up: Vec; eye: Vec; sky: Vec; light: Vec;
  /** Height of the table along `sky`, if it is seen from above. */
  ground: number | undefined;
  yarn: Tubes; colorOf(stitch: number): Rgb;
  /** Corners of closed fabric, three for each triangle, and the stitch that gives it its colour. */
  skin: Vec[]; skinOf: number[];
  extra: Accessories;
  /** Radius of the yarn in mm. */
  thick: number;
  paper: Rgb;
}

/** How far pressed yarn reaches in the direction `a` along the first of its eight directions and `b` along the third. */
function reachAt(pressed: Float32Array, from: number, a: number, b: number): number {
  const p = Math.abs(a), q = Math.abs(b), most = Math.max(p, q);
  if (most < 1e-9) return 1;
  // In eighths of a turn. Within one, the slope is close enough to the angle.
  const part = Math.min(p, q) / most, turn = p >= q ? part : 2 - part, k = a >= 0 ? (b >= 0 ? turn : 8 - turn) : b >= 0 ? 4 - turn : 4 + turn;
  const low = Math.floor(k), f = k - low;
  return pressed[from + (low % 8)] * (1 - f) + pressed[from + ((low + 1) % 8)] * f;
}

const square = (v: number) => (v / 255) * (v / 255);

/**
 * Paints yarn as strands of three plies, flat where they press on each other, with soft shadows and the dark between the
 * loops. A strand is drawn piece by piece into a map of what is nearest, and then each spot is lit once.
 */
export function paint(s: Scene): Uint8Array {
  const fine = s.width > 1500 ? 1 : 2, W = s.width * fine, H = s.height * fine;
  const { right, up, eye, light, yarn } = s;
  const near = new Float32Array(W * H).fill(-1e9), what = new Int32Array(W * H).fill(-1), part = new Float32Array(W * H), part2 = new Float32Array(W * H), normals = new Float32Array(3 * W * H);

  // The pieces: two ends in the model, a radius, a colour, and what they are.
  const pieces: { a: Vec; b: Vec; r: number; color: Vec; from: number }[] = [];
  const spot = (i: number): Vec => [yarn.at[4 * i], yarn.at[4 * i + 1], yarn.at[4 * i + 2]];
  /** Which way the strand runs at a sample, from its neighbours on both sides. */
  const tangents: (Vec | undefined)[] = [];
  const tangent = (i: number): Vec => (tangents[i] ??= unit(sub(spot(yarn.joined[i] ? i + 1 : i), spot(i > 0 && yarn.joined[i - 1] ? i - 1 : i))));
  const colors = new Map<number, Vec>();
  const colorOf = (id: number): Vec => {
    let c = colors.get(id);
    if (!c) {
      // No two stitches take the light quite alike.
      const v = 1 + 0.05 * noise(id, 3), [r, g, b] = s.colorOf(id);
      colors.set(id, (c = [square(r) * v, square(g) * v, square(b) * v]));
    }
    return c;
  };
  for (let i = 0; i + 1 < yarn.count; i++) if (yarn.joined[i]) pieces.push({ a: spot(i), b: spot(i + 1), r: (yarn.at[4 * i + 3] + yarn.at[4 * i + 7]) / 2, color: colorOf(yarn.stitch[i]), from: i });
  const strands = pieces.length, pressed = yarn.room?.pressed;

  pieces.forEach((p, k) => {
    const [ax, ay, az, scaleA] = s.look(p.a), [bx, by, bz, scaleB] = s.look(p.b), px = ((scaleA + scaleB) / 2) * fine;
    const r = Math.max(p.r * px, 0.8), X = ax * fine, Y = ay * fine, dx = bx * fine - X, dy = by * fine - Y, l2 = dx * dx + dy * dy, l = Math.sqrt(l2);
    // Across the strand in the picture, and out of the picture square to both.
    const t = unit(sub(p.b, p.a)), tx = dot(t, right), ty = dot(t, up), tz = dot(t, eye), flat = Math.sqrt(tx * tx + ty * ty);
    const cx = flat > 1e-4 ? -ty / flat : 1, cy = flat > 1e-4 ? tx / flat : 0;
    let qx = -tz * cy, qy = tz * cx, qz = tx * cy - ty * cx;
    if (qz < 0) { qx = -qx; qy = -qy; qz = -qz; }
    // The two directions across it that its form is given in, as seen in the picture.
    const at = 4 * p.from, side = unit([yarn.across[at], yarn.across[at + 1], yarn.across[at + 2]]), over = cross(t, side);
    const sx = dot(side, right), sy = dot(side, up), sz = dot(side, eye), wx = dot(over, right), wy = dot(over, up), wz = dot(over, eye);
    const x0 = Math.max(0, Math.floor(Math.min(X, X + dx) - r)), x1 = Math.min(W - 1, Math.floor(Math.max(X, X + dx) + r) + 1);
    const y0 = Math.max(0, Math.floor(Math.min(Y, Y + dy) - r)), y1 = Math.min(H - 1, Math.floor(Math.max(Y, Y + dy) + r) + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const vx = x + 0.5 - X, vy = y + 0.5 - Y, f = l2 > 1e-6 ? Math.max(0, Math.min(1, (vx * dx + vy * dy) / l2)) : 0;
      const ox = vx - f * dx, oy = vy - f * dy, d2 = (ox * ox + oy * oy) / (r * r);
      if (d2 >= 1) continue;
      // The picture's y points down.
      let c = l > 1e-3 ? Math.max(-1, Math.min(1, (ox * cx - oy * cy) / r)) : 0, h = Math.sqrt(1 - c * c), rise = Math.sqrt(1 - d2);
      if (pressed) {
        const nx = c * cx + h * qx, ny = c * cy + h * qy, nz = h * qz, reach = reachAt(pressed, 8 * p.from, nx * sx + ny * sy + nz * sz, nx * wx + ny * wy + nz * wz);
        if (d2 >= reach * reach) continue;
        rise = Math.sqrt(reach * reach - d2); c = Math.max(-1, Math.min(1, c / reach)); h = Math.sqrt(1 - c * c);
      }
      const z = az + (bz - az) * f + p.r * rise, i = y * W + x;
      if (z <= near[i]) continue;
      near[i] = z; what[i] = k; part[i] = f;
      normals[3 * i] = c * cx + h * qx; normals[3 * i + 1] = c * cy + h * qy; normals[3 * i + 2] = h * qz;
    }
  });

  // Fabric behind the yarn, and things of other stuff.
  const SKIN = 1 << 28, STUFF = 1 << 29;
  const triangle = (a: Vec, b: Vec, c: Vec, na: Vec, nb: Vec, nc: Vec, tag: number, back: number) => {
    const [ax, ay, az] = s.look(a), [bx, by, bz] = s.look(b), [cx, cy, cz] = s.look(c), area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) * fine)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) * fine) + 1), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) * fine)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) * fine) + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = (x + 0.5) / fine - ax, py = (y + 0.5) / fine - ay;
      const u = (px * (cy - ay) - py * (cx - ax)) / area, v = ((bx - ax) * py - (by - ay) * px) / area;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const z = az + u * (bz - az) + v * (cz - az) - back, i = y * W + x;
      if (z <= near[i]) continue;
      const n = unit(add(add(scale(na, 1 - u - v), scale(nb, u)), scale(nc, v)));
      near[i] = z; what[i] = tag; part[i] = u; part2[i] = v;
      normals[3 * i] = dot(n, right); normals[3 * i + 1] = dot(n, up); normals[3 * i + 2] = dot(n, eye);
    }
  };
  for (let t = 0; t < s.skin.length; t += 3) {
    let n = unit(cross(sub(s.skin[t + 1], s.skin[t]), sub(s.skin[t + 2], s.skin[t])));
    if (dot(n, eye) < 0) n = scale(n, -1);
    triangle(s.skin[t], s.skin[t + 1], s.skin[t + 2], n, n, n, SKIN + t / 3, 0.4 * s.thick);
  }
  const { positions, normals: outward, colors: paints, glossy } = s.extra;
  const take = (a: ArrayLike<number>, i: number): Vec => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
  paints.forEach((_, k) => triangle(take(positions, 3 * k), take(positions, 3 * k + 1), take(positions, 3 * k + 2), take(outward, 3 * k), take(outward, 3 * k + 1), take(outward, 3 * k + 2), STUFF + k, -1.2 * s.thick));

  // The same pieces seen from the light. What it does not see is in shadow.
  const lu = unit(length(cross(s.sky, light)) < 1e-6 ? right : cross(s.sky, light)), lv = cross(light, lu);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  const seen = (p: Vec): Vec => [dot(p, lu), dot(p, lv), dot(p, light)];
  const casts: [Vec, Vec, number][] = [];
  for (let k = 0; k < strands; k++) casts.push([seen(pieces[k].a), seen(pieces[k].b), pieces[k].r]);
  for (let i = 0; i < positions.length / 3; i++) { const p = seen(take(positions, i)); casts.push([p, p, s.thick]); }
  for (const [p] of casts) { u0 = Math.min(u0, p[0]); u1 = Math.max(u1, p[0]); v0 = Math.min(v0, p[1]); v1 = Math.max(v1, p[1]); }
  const cell = Math.max(s.thick / 3.2, Math.max(u1 - u0, v1 - v0) / 1400), pad = 2 * s.thick;
  const LW = Math.max(1, Math.floor((u1 - u0 + 2 * pad) / cell) + 1), LH = Math.max(1, Math.floor((v1 - v0 + 2 * pad) / cell) + 1), lamp = new Float32Array(LW * LH).fill(-1e9);
  for (const [a, b, r] of casts) {
    const steps = Math.floor(length(sub(b, a)) / (0.7 * r)) + 1, reach = Math.floor(r / cell) + 1;
    for (let k = 0; k < steps; k++) {
      const p = add(a, scale(sub(b, a), k / steps)), ci = Math.floor((p[0] - u0 + pad) / cell), cj = Math.floor((p[1] - v0 + pad) / cell);
      for (let j = Math.max(0, cj - reach); j <= Math.min(LH - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(LW - 1, ci + reach); i++) {
        const x = (i - ci) * cell, y = (j - cj) * cell, h = r * r - x * x - y * y;
        if (h > 0) { const z = p[2] + Math.sqrt(h); if (z > lamp[j * LW + i]) lamp[j * LW + i] = z; }
      }
    }
  }
  /** From 0 in shadow to 1 in the light. The edge is softer further from what casts it. */
  const sunlit = (p: Vec, seed: number): number => {
    const x = (dot(p, lu) - u0 + pad) / cell, y = (dot(p, lv) - v0 + pad) / cell, z = dot(p, light) + 0.9 * s.thick;
    let open = 0;
    for (let k = 0; k < 9; k++) {
      const spread = 2.6, i = Math.floor(x + ((k % 3) - 1 + 0.5 * noise(seed, k)) * spread), j = Math.floor(y + (Math.floor(k / 3) - 1 + 0.5 * noise(seed, k + 9)) * spread);
      if (i < 0 || j < 0 || i >= LW || j >= LH) { open++; continue; }
      open += 1 - Math.max(0, Math.min(1, (lamp[j * LW + i] - z) / (0.6 * s.thick)));
    }
    return open / 9;
  };

  const sum = new Float32Array(3 * s.width * s.height), floor = table(s, casts, lu, lv);
  const sun: Vec = [dot(light, right), dot(light, up), dot(light, eye)], sky: Vec = [dot(s.sky, right), dot(s.sky, up), dot(s.sky, eye)];
  const half = unit(add(sun, [0, 0, 1])), middle = s.look([0, 0, 0])[3];
  const ring = Array.from({ length: 16 }, (_, k) => { const t = k * 0.6180339887 - Math.floor(k * 0.6180339887), r = 0.6 + 3.4 * ((k + 0.5) / 16); return [t, r]; }).map(([t, r]) => { const [c, q] = circle(t); return [c * r, q * r]; });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, k = what[i], o = 3 * (Math.floor(y / fine) * s.width + Math.floor(x / fine));
    if (k < 0) { const g = 3 * (Math.floor(y / fine) * s.width + Math.floor(x / fine)); for (let c = 0; c < 3; c++) sum[o + c] += floor[g + c]; continue; }
    let nx = normals[3 * i], ny = normals[3 * i + 1], nz = normals[3 * i + 2], deep = 1, tone = 1, color: Vec, at: Vec, shine = 0, edge = 0;
    const seed = Math.imul(y, 7919) + x;
    if (k >= STUFF) {
      const [r, g, b] = paints[k - STUFF];
      color = [square(r), square(g), square(b)];
      const t = 3 * (k - STUFF); at = within(take(positions, t), take(positions, t + 1), take(positions, t + 2), part[i], part2[i]);
      if (glossy[k - STUFF]) { const h = Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]), h2 = h * h, h4 = h2 * h2, h8 = h4 * h4, h32 = h8 * h8 * h8 * h8; shine = 0.75 * h32 * h32; }
    } else if (k >= SKIN) {
      const t = k - SKIN;
      color = scale(colorOf(s.skinOf[t]), 0.3); at = within(s.skin[3 * t], s.skin[3 * t + 1], s.skin[3 * t + 2], part[i], part2[i]); deep = 0.5;
    } else {
      const p = pieces[k], f = part[i], j = p.from;
      color = p.color; at = add(p.a, scale(sub(p.b, p.a), f));
      deep = yarn.open[j] + (yarn.open[j + 1] - yarn.open[j]) * f;
      // Between two pieces the strand bends, and the light on it should as well.
      const t = unit(add(scale(tangent(j), 1 - f), scale(tangent(j + 1), f))), raw = add(add(scale(right, nx), scale(up, ny)), scale(eye, nz)), n = unit(sub(raw, scale(t, dot(raw, t))));
      at = add(at, scale(n, p.r));
      const side: Vec = [yarn.across[4 * j], yarn.across[4 * j + 1], yarn.across[4 * j + 2]], other = cross(t, side);
      const run = (yarn.across[4 * j + 3] + (yarn.across[4 * j + 7] - yarn.across[4 * j + 3]) * f) / s.thick;
      // Three plies wind around the strand. `turns` counts them past this spot.
      const turns = angle(dot(n, side), dot(n, other)) * 3 + run * 0.24, ply = turns - Math.floor(turns), bulge = 2 * ply - 1, round = 1 - bulge * bulge;
      const w = Math.floor(turns), fibre = grain(ply * 7 + 0.9 * run + 13 * (w % 3), run * 0.8 - ply * 2) * 0.6 + grain(ply * 15 - run, run * 2.2 + 31) * 0.4;
      tone = (0.5 + 0.56 * Math.sqrt(round)) * (0.84 + 0.34 * fibre);
      const lean = 0.62 * bulge * Math.abs(bulge) + 0.24 * (fibre - 0.5), b = cross(t, n), m = unit(add(n, scale(add(scale(b, 0.93), scale(t, 0.36)), lean)));
      nx = dot(m, right); ny = dot(m, up); nz = dot(m, eye);
      edge = 1 - Math.max(0, dot(n, eye));
    }
    // Yarn that stands higher all around leaves less sky to see.
    let dark = 0;
    const px = s.thick * middle * fine;
    for (let q = 0; q < ring.length; q++) {
      const X = Math.floor(x + ring[q][0] * px), Y = Math.floor(y + ring[q][1] * px);
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const over = (near[Y * W + X] - near[i]) / s.thick;
      if (over > 0.25) dark += Math.min(1, (over - 0.25) * 0.8) / (1 + 0.12 * over * over);
    }
    const air = Math.max(0, 1 - 1.4 * (dark / ring.length)) * (0.35 + 0.65 * deep);
    const face = nx * sun[0] + ny * sun[1] + nz * sun[2], direct = Math.max(0, 0.18 + 0.82 * face) * sunlit(at, seed) * (0.4 + 0.6 * deep);
    const above = 0.5 + 0.5 * (nx * sky[0] + ny * sky[1] + nz * sky[2]), front = Math.max(0, nz);
    const rim = 0.2 * edge * edge * edge * air;
    for (let c = 0; c < 3; c++) {
      const warm = [1.12, 1.07, 0.98][c] * direct, cool = [0.4, 0.43, 0.52][c] * (0.35 + 0.65 * above) * air + [0.16, 0.15, 0.15][c] * front * air;
      sum[o + c] += roll(color[c] * tone * (warm + cool + rim) + shine);
    }
  }
  const out = new Uint8Array(3 * s.width * s.height), share = 1 / (fine * fine);
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.round(255 * Math.sqrt(Math.min(1, sum[i] * share)));
  }
  return out;
}

/** Bright parts roll off instead of burning out. */
function roll(v: number): number { return v < 0.6 ? v : 0.6 + (0.4 * (v - 0.6)) / (v - 0.2); }

/** The empty table, lighter in the middle, with the soft shadow of the model on it. */
function table(s: Scene, casts: [Vec, Vec, number][], lu: Vec, lv: Vec): Float32Array {
  const { width, height } = s, out = new Float32Array(3 * width * height), step = 4, w = Math.floor(width / step) + 1, h = Math.floor(height / step) + 1;
  let wide = new Float32Array(w * h), close = new Float32Array(w * h);
  if (s.ground !== undefined) {
    const back = dot(s.light, s.sky);
    for (const [a, b, r] of casts) for (const p of [a, scale(add(a, b), 0.5)]) {
      const q = add(add(scale(lu, p[0]), scale(lv, p[1])), scale(s.light, p[2])), high = dot(q, s.sky) - s.ground;
      for (const [map, spot, size] of [[wide, sub(q, scale(s.light, high / back)), 1.3], [close, sub(q, scale(s.sky, high)), high < 6 * s.thick ? 1.2 : 0]] as const) {
        if (!size) continue;
        const [x, y, , px] = s.look(spot), rr = Math.max(1, (size * r * px) / step), i0 = Math.floor(x / step - rr), j0 = Math.floor(y / step - rr);
        for (let j = Math.max(0, j0); j <= Math.min(h - 1, j0 + 2 * rr + 1); j++) for (let i = Math.max(0, i0); i <= Math.min(w - 1, i0 + 2 * rr + 1); i++) map[j * w + i] = 1;
      }
    }
    const px = s.look([0, 0, 0])[3];
    for (let k = 0; k < 3; k++) { wide = blur(wide, w, h, Math.max(1, Math.floor((1.6 * s.thick * px) / step + 0.5))); close = blur(close, w, h, Math.max(1, Math.floor((0.9 * s.thick * px) / step + 0.5))); }
  }
  const [r, g, b] = s.paper, paper = [square(r), square(g), square(b)], tint = [0.62, 0.66, 0.6];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const fx = x / step, fy = y / step, i = Math.floor(fx), j = Math.floor(fy), i1 = Math.min(w - 1, i + 1), j1 = Math.min(h - 1, j + 1), u = fx - i, v = fy - j;
    const read = (m: Float32Array) => (m[j * w + i] * (1 - u) + m[j * w + i1] * u) * (1 - v) + (m[j1 * w + i] * (1 - u) + m[j1 * w + i1] * u) * v;
    const dx = (2 * x) / width - 1, dy = (2 * y) / height - 1, away = 1 - 0.06 * (dx * dx + dy * dy), a = read(wide), c = read(close);
    for (let k = 0; k < 3; k++) out[3 * (y * width + x) + k] = paper[k] * away * (1 - tint[k] * a) * (1 - 0.45 * c);
  }
  return out;
}

/** Averages over a box, along the rows and then down the columns. */
function blur(from: Float32Array, w: number, h: number, r: number): Float32Array<ArrayBuffer> {
  const pass = (a: Float32Array, n: number, lines: number, step: number, next: number) => {
    const out = new Float32Array(a.length);
    for (let l = 0; l < lines; l++) {
      let sum = 0;
      const v = (i: number) => (i < 0 || i >= n ? 0 : a[l * next + i * step]);
      for (let i = -r; i <= r; i++) sum += v(i);
      for (let i = 0; i < n; i++) { out[l * next + i * step] = Math.max(0, sum) / (2 * r + 1); sum += v(i + r + 1) - v(i - r); }
    }
    return out;
  };
  return pass(pass(from, w, h, 1, w), h, w, w, 1);
}

/** Smooth noise from 0 to 1. */
function grain(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u *= u * (3 - 2 * u); v *= v * (3 - 2 * v);
  const n = (a: number, b: number) => 0.5 + 0.5 * noise(i + a, j + b);
  return (n(0, 0) * (1 - u) + n(1, 0) * u) * (1 - v) + (n(0, 1) * (1 - u) + n(1, 1) * u) * v;
}

function within(a: Vec, b: Vec, c: Vec, u: number, v: number): Vec { return add(add(scale(a, 1 - u - v), scale(b, u)), scale(c, v)); }

function unit(v: Vec): Vec { const l = length(v); return l < 1e-9 ? [0, 0, 1] : scale(v, 1 / l); }

/** The angle of a direction, in turns from 0 to 1. Close enough for the look of a ply. */
function angle(x: number, y: number): number {
  const a = Math.abs(x), b = Math.abs(y), m = Math.max(a, b);
  if (m < 1e-9) return 0;
  const q = Math.min(a, b) / m, t = q * (0.1591549 - q * q * (0.0520 - q * q * 0.0179));
  const e = a >= b ? t : 0.25 - t, f = x >= 0 ? e : 0.5 - e;
  return y >= 0 ? f : 1 - f;
}

/** The point on a circle after so many turns. */
function circle(t: number): [number, number] {
  // Halfway points of a square, pushed out to the circle.
  const q = 4 * t, k = Math.floor(q), f = q - k, a = 1 - f, l = Math.sqrt(a * a + f * f), c = a / l, s = f / l;
  return k === 0 ? [c, s] : k === 1 ? [-s, c] : k === 2 ? [-c, -s] : [s, -c];
}
