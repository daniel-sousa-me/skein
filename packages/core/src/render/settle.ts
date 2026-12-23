/** Yarn that lies where a drawing of the loops puts it runs through itself. This moves it apart, as far as there is room. */
export interface Thread {
  /** x, y, z of each knot. */
  p: Float64Array;
  /** Radius of the yarn at each knot, where nothing presses on it. */
  r: Float64Array;
  /** 1 where a knot goes on to the next one. */
  joined: Uint8Array;
}

/** Pieces of yarn this close along it bend around each other, and cannot be moved apart. */
const NEXT = 3;
/** Yarn is soft: strands only push each other away when they are nearer than this part of their thickness, and are pressed flat before that. */
const SOFT = 0.4;
/** How far yarn can be pressed in, as a part of its radius. */
const THIN = 0.35;
/** Directions around the yarn in which its thickness is known. */
export const SIDES = 8;

export function settle({ p, r, joined }: Thread, rounds: number): void {
  const n = r.length;
  if (n < 2) return;
  const rest = p.slice(), size = r, off = new Float64Array(3 * n);
  /** What `apart` found last: how far along each piece the two are closest, how far apart, and which way. */
  let s = 0, t = 0, gap = 0, dx = 0, dy = 0, dz = 0;
  const apart = (a: number, b: number) => {
    const i = 3 * a, j = 3 * b;
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[j + 3] - p[j], vy = p[j + 4] - p[j + 1], vz = p[j + 5] - p[j + 2];
    const wx = p[i] - p[j], wy = p[i + 1] - p[j + 1], wz = p[i + 2] - p[j + 2];
    const A = ux * ux + uy * uy + uz * uz + 1e-12, B = ux * vx + uy * vy + uz * vz, C = vx * vx + vy * vy + vz * vz + 1e-12, D = ux * wx + uy * wy + uz * wz, E = vx * wx + vy * wy + vz * wz, F = A * C - B * B;
    s = F > 1e-6 * A * C ? Math.max(0, Math.min(1, (B * E - C * D) / F)) : 0.5;
    t = Math.max(0, Math.min(1, (B * s + E) / C));
    s = Math.max(0, Math.min(1, (B * t - D) / A));
    dx = wx + s * ux - t * vx; dy = wy + s * uy - t * vy; dz = wz + s * uz - t * vz;
    gap = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let l = gap;
    if (gap < 1e-6) {
      // They cross in one point, and one goes over the other.
      dx = uy * vz - uz * vy; dy = uz * vx - ux * vz; dz = ux * vy - uy * vx;
      l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    }
    dx /= l; dy /= l; dz /= l;
  };
  /** Pieces that touch, or could after a few more rounds. */
  const touching = (reach: number) => {
    const pairs = near(p, size, joined, reach);
    let m = 0;
    for (let k = 0; k < pairs.length; k += 2) {
      apart(pairs[k], pairs[k + 1]);
      if (gap < reach * (size[pairs[k]] + size[pairs[k + 1]])) { pairs[m++] = pairs[k]; pairs[m++] = pairs[k + 1]; }
    }
    pairs.length = m;
    return Int32Array.from(pairs);
  };
  let pairs = new Int32Array(0);
  for (let round = 0; round < rounds; round++) {
    if (round % 8 === 0) pairs = touching(1.4 * SOFT);
    for (let k = 0; k < pairs.length; k += 2) {
      const a = pairs[k], b = pairs[k + 1];
      apart(a, b);
      const want = SOFT * (size[a] + size[b]) - gap;
      if (want <= 0) continue;
      const i = 3 * a, j = 3 * b, f = 0.4 * want / ((1 - s) * (1 - s) + s * s), g = 0.4 * want / ((1 - t) * (1 - t) + t * t);
      const f0 = f * (1 - s), f1 = f * s, g0 = g * (1 - t), g1 = g * t;
      p[i] += f0 * dx; p[i + 1] += f0 * dy; p[i + 2] += f0 * dz; p[i + 3] += f1 * dx; p[i + 4] += f1 * dy; p[i + 5] += f1 * dz;
      p[j] -= g0 * dx; p[j + 1] -= g0 * dy; p[j + 2] -= g0 * dz; p[j + 3] -= g1 * dx; p[j + 4] -= g1 * dy; p[j + 5] -= g1 * dz;
    }
    // The loops keep their form: neighbours move together, and all of it stays near its place.
    for (let c = 0; c < 3 * n; c++) off[c] = p[c] - rest[c];
    for (let i = 0; i < n; i++) for (let c = 3 * i; c < 3 * i + 3; c++) {
      const back = i > 0 && joined[i - 1] ? off[c - 3] : off[c], on = joined[i] ? off[c + 3] : off[c];
      p[c] += 0.3 * ((back + on) / 2 - off[c]) - 0.1 * off[c];
    }
  }
}

const HALF = Math.sqrt(0.5), COS = [1, HALF, 0, -HALF, -1, -HALF, 0, HALF], SIN = [0, HALF, 1, HALF, 0, -HALF, -1, -HALF];

/**
 * How far the yarn reaches in each direction around it, as a part of its radius. Two strands that touch are
 * pressed flat against each other, halfway between them, and stay full where nothing is in the way.
 * `at` and `across` are those of the finished tubes, and `run` says which tube a sample is of.
 */
export function press(at: Float32Array, across: Float32Array, joined: Uint8Array, run: Int32Array, out: Float32Array): void {
  const n = joined.length;
  out.fill(1);
  let widest = 0, step = 0;
  for (let i = 0; i < n; i++) widest = Math.max(widest, at[4 * i + 3]);
  if (!(widest > 0)) return;
  // What presses on a sample is taken in longer pieces where samples lie close together.
  const next = new Int32Array(n).fill(-1);
  for (let i = 0; i < n - 1;) {
    if (!joined[i]) { i++; continue; }
    let to = i + 1;
    while (joined[to] && across[4 * to + 7] - across[4 * i + 3] < 0.6 * widest) to++;
    next[i] = to; step = Math.max(step, across[4 * to + 3] - across[4 * i + 3]); i = to;
  }
  // Their first samples by the cell they are in, one list after the other.
  const cell = 2 * widest + Math.min(widest, step), size = 1 << 16, first = new Int32Array(size + 1), order = new Int32Array(n), home = new Int32Array(n);
  const hash = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
  const spot = (i: number, k: number) => Math.floor(at[4 * i + k] / cell);
  for (let i = 0; i < n; i++) if (next[i] >= 0) { home[i] = hash(spot(i, 0), spot(i, 1), spot(i, 2)); first[home[i] + 1]++; }
  for (let c = 0; c < size; c++) first[c + 1] += first[c];
  const fill = first.slice();
  for (let i = 0; i < n; i++) if (next[i] >= 0) order[fill[home[i]]++] = i;
  const e = new Float64Array(3 * SIDES), seen = new Int32Array(27);
  for (let i = 0; i < n; i++) {
    const px = at[4 * i], py = at[4 * i + 1], pz = at[4 * i + 2], r = at[4 * i + 3];
    if (r < 0.75 * widest) continue;                     // the rounded end of a tube, or thin yarn
    const a = i > 0 && joined[i - 1] ? i - 1 : i, b = joined[i] ? i + 1 : i;
    let tx = at[4 * b] - at[4 * a], ty = at[4 * b + 1] - at[4 * a + 1], tz = at[4 * b + 2] - at[4 * a + 2];
    const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= l; ty /= l; tz /= l;
    const sx = across[4 * i], sy = across[4 * i + 1], sz = across[4 * i + 2], bx = ty * sz - tz * sy, by = tz * sx - tx * sz, bz = tx * sy - ty * sx;
    for (let k = 0; k < SIDES; k++) { e[3 * k] = COS[k] * sx + SIN[k] * bx; e[3 * k + 1] = COS[k] * sy + SIN[k] * by; e[3 * k + 2] = COS[k] * sz + SIN[k] * bz; }
    const cx = spot(i, 0), cy = spot(i, 1), cz = spot(i, 2), along = across[4 * i + 3];
    let cells = 0;
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) {
      const h = hash(x, y, z);
      let known = false;
      for (let q = 0; q < cells; q++) if (seen[q] === h) known = true;
      if (known) continue;
      seen[cells++] = h;
      for (let q = first[h]; q < first[h + 1]; q++) {
        const j = order[q], to = 4 * next[j];
        let dx = at[4 * j] - px, dy = at[4 * j + 1] - py, dz = at[4 * j + 2] - pz;
        if (dx * dx + dy * dy + dz * dz > cell * cell) continue;
        if (run[j] === run[i] && Math.abs(across[4 * j + 3] - along) < 3.4 * r) continue;
        // The nearest point of the piece.
        const ux = at[to] - at[4 * j], uy = at[to + 1] - at[4 * j + 1], uz = at[to + 2] - at[4 * j + 2];
        const f = Math.max(0, Math.min(1, -(dx * ux + dy * uy + dz * uz) / (ux * ux + uy * uy + uz * uz + 1e-12)));
        dx += f * ux; dy += f * uy; dz += f * uz;
        const d2 = dx * dx + dy * dy + dz * dz, far = r + at[4 * j + 3];
        if (d2 >= far * far || d2 < 1e-12) continue;
        // The plane between them is `r / far` of the way, so that thicker yarn keeps more.
        const reach = d2 / far;
        for (let k = 0; k < SIDES; k++) {
          const c = e[3 * k] * dx + e[3 * k + 1] * dy + e[3 * k + 2] * dz;
          if (c > 0 && reach < out[SIDES * i + k] * c) out[SIDES * i + k] = Math.max(THIN, reach / c);
        }
      }
    }
  }
}

/** Pairs of pieces whose middles are close enough for them to come within `reach`. */
function near(p: Float64Array, r: Float64Array, joined: Uint8Array, reach: number): number[] {
  const n = r.length, pairs: number[] = [], mid = new Float64Array(3 * n), half = new Float64Array(n);
  let cell = 1e-6, x0 = Infinity, y0 = Infinity, z0 = Infinity;
  for (let i = 0; i < n; i++) {
    if (!joined[i]) continue;
    const k = 3 * i, a = p[k + 3] - p[k], b = p[k + 4] - p[k + 1], c = p[k + 5] - p[k + 2];
    mid[k] = p[k] + a / 2; mid[k + 1] = p[k + 1] + b / 2; mid[k + 2] = p[k + 2] + c / 2;
    half[i] = Math.sqrt(a * a + b * b + c * c) / 2 + reach * r[i];
    cell += 2.2 * half[i] / n; x0 = Math.min(x0, mid[k]); y0 = Math.min(y0, mid[k + 1]); z0 = Math.min(z0, mid[k + 2]);
  }
  // A few long pieces do not make all cells large. They only miss some of what they touch.
  const cells = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (x * 65536 + y) * 65536 + z;
  for (let i = 0; i < n; i++) {
    if (!joined[i]) continue;
    const mx = mid[3 * i], my = mid[3 * i + 1], mz = mid[3 * i + 2], x = Math.floor((mx - x0) / cell) + 1, y = Math.floor((my - y0) / cell) + 1, z = Math.floor((mz - z0) / cell) + 1;
    for (let a = x - 1; a <= x + 1; a++) for (let b = y - 1; b <= y + 1; b++) for (let c = z - 1; c <= z + 1; c++) {
      const there = cells.get(key(a, b, c));
      if (there) for (let q = 0; q < there.length; q++) {
        const j = there[q], ex = mx - mid[3 * j], ey = my - mid[3 * j + 1], ez = mz - mid[3 * j + 2], far = half[i] + half[j];
        if (i - j >= NEXT && ex * ex + ey * ey + ez * ez < far * far) pairs.push(j, i);
      }
    }
    const k = key(x, y, z), here = cells.get(k);
    if (here) here.push(i); else cells.set(k, [i]);
  }
  return pairs;
}
