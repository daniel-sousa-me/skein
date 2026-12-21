import { refOf } from "../compile/refs.js";
import { noise } from "../math/random.js";
import type { Diagnostic, Pattern } from "../types.js";
import { diagnostic, plural } from "../validate/diagnostics.js";
import { buildModel, POST, YARN, type Model } from "./model.js";
import { add, cross, dot, length, place, scale, startNode, sub, type Vec } from "./place.js";
import { TUNING } from "./tuning.js";

export interface Size { x: number; y: number; z: number }

export interface Measurements {
  boundsCm: Size;
  parts: { id: string; boundsCm: Size; stitches: number }[];
  rows: { part: string; row: number; stitches: number; circumferenceCm: number }[];
  strainMax: number;
  strainP95: number;
  hotSpots: { ref: string; strain: number }[];
}

export interface SimResult {
  /** x, y, z per stitch in mm, rounded to 0.01 mm. */
  positions: Float64Array;
  converged: boolean;
  steps: number;
  /** Per stitch, the worst stretch of its yarn and posts. 0.15 means 15% too long. */
  strain: Float32Array;
  measurements: Measurements;
  /** W_STRAIN and W_NOT_CONVERGED. */
  diagnostics: Diagnostic[];
}

export interface SimOptions { maxSteps?: number }

export function simulate(pattern: Pattern, opts: SimOptions = {}): SimResult {
  const sim = new Simulation(pattern);
  const limit = opts.maxSteps ?? TUNING.maxSteps;
  while (!sim.settled && sim.steps < limit) sim.step();
  return sim.result();
}

/** The solver as an object, so that a viewer can step it, watch it and pull on it. */
export class Simulation {
  readonly positions: Float64Array;
  readonly model: Model;
  steps = 0;
  settled = false;

  private readonly velocity: Float64Array;
  private readonly before: Float64Array;
  private readonly push: Float64Array;
  private readonly mobility: Float64Array;
  private readonly a: Int32Array;
  private readonly b: Int32Array;
  private readonly rest: Float64Array;
  private readonly compliance: Float64Array;
  private readonly pins: { stitch: number; at: Vec; compliance: number }[] = [];
  private readonly pressure: { faces: number[]; strength: number; stitches: number[] }[] = [];
  private readonly frameRow: number[] = [];
  private readonly framePart: number[] = [];
  private readonly frameIsRound: boolean;
  private readonly flat: { stitches: number[]; normal: Vec }[];
  /** Flat pieces that the yarn allows to lie flat, as they would on a table. */
  private readonly resting: { stitches: number[]; normal: Vec }[] = [];
  private pass = 0;
  /** The step at which the model was last pulled on. */
  private disturbed = 0;
  private drag: { stitch: number; at: Vec } | undefined;

  /** `start` replaces the computed starting shape, for example to continue from an earlier one. */
  constructor(readonly pattern: Pattern, start?: Float64Array) {
    const model = (this.model = buildModel(pattern));
    const placed = place(pattern, model);
    this.positions = start ? start.slice() : placed.positions;
    this.flat = start ? [] : placed.flat;
    const n = this.positions.length;
    this.velocity = new Float64Array(n); this.before = new Float64Array(n); this.push = new Float64Array(n);
    this.mobility = new Float64Array(n / 3).fill(1);
    if (pattern.parts.length) this.mobility[startNode(pattern, pattern.parts[0])] = 0;

    const first = pattern.parts[0];
    this.frameIsRound = first !== undefined && first.mode !== "rows";
    if (first) {
      const counted = (ids: number[]) => ids.filter((id) => pattern.stitches[id].counted);
      // A chain ring is too small and loose to steer by, so the round worked into it is used instead.
      const row = first.rows.find((r) => !this.frameIsRound || r.stitches.some((id) => pattern.stitches[id].counted && pattern.stitches[id].anchors.length));
      this.frameRow = counted(row?.stitches ?? []);
      this.framePart = first.rows.flatMap((r) => counted(r.stitches));
    }

    const a = Array.from(model.a), b = Array.from(model.b), rest = Array.from(model.rest), compliance = Array.from(model.compliance);
    const soften = (base: number, strength: number) => base + TUNING.weak * (1 - strength) * (1 - strength);
    for (const s of placed.sewing) { a.push(s.edge); b.push(s.target); rest.push(0); compliance.push(TUNING.sew); }
    for (const c of pattern.cues) {
      if (c.type === "tie" && c.strength > 0) { a.push(c.a); b.push(c.b); rest.push(c.lengthMm); compliance.push(soften(TUNING.tie, c.strength)); }
      if (c.type === "pin" && c.strength > 0) this.pins.push({ stitch: c.stitch, at: c.atMm, compliance: soften(TUNING.pin, c.strength) });
      if (c.type === "stuff") for (const part of c.parts) this.stuff(part, TUNING.stuffing[c.level], placed.positions);
    }
    this.a = Int32Array.from(a); this.b = Int32Array.from(b);
    this.rest = Float64Array.from(rest); this.compliance = Float64Array.from(compliance);
    if (start) for (const piece of placed.flat) if (this.liesFlat(piece)) this.resting.push(piece);
  }

  /** Pulls a stitch toward a point until `release`. */
  pull(stitch: number, at: Vec): void { this.drag = { stitch, at }; this.wake(); }
  release(): void { this.drag = undefined; this.wake(); }
  private wake(): void { this.settled = false; this.disturbed = this.steps; }

  /** One fixed time step. Returns the largest move in mm. */
  step(): number {
    const x = this.positions;
    const start = x.slice();
    for (let s = 0; s < TUNING.substeps; s++) this.substep();
    if (this.flat.length && this.steps < TUNING.flatSteps) this.keepFlat();
    else {
      const share = this.disturbed ? Math.min(1, (this.steps - this.disturbed + 1) / TUNING.settleBack) : 1;
      for (const piece of this.resting) this.press(piece, this.drag ? 1 : share, 0);
    }
    // While a stitch is pulled off the table, the table itself keeps the model level.
    if (!this.drag || !this.resting.length) this.holdFrame();
    let largest = 0;
    for (let i = 0; i < x.length; i += 3) {
      const dx = x[i] - start[i], dy = x[i + 1] - start[i + 1], dz = x[i + 2] - start[i + 2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d > largest) largest = d;
    }
    this.steps++;
    largest = Math.sqrt(largest);
    this.settled = largest < TUNING.settledMm && (this.flat.length === 0 || this.steps > TUNING.flatSteps);
    return largest;
  }

  private substep(): void {
    const { positions: x, velocity: v, before, push, mobility: w, a, b, rest, compliance } = this;
    const { bunch } = this.model;
    this.applyPressure();
    for (let i = 0; i < x.length; i++) {
      before[i] = x[i];
      if (w[(i / 3) | 0] !== 0) x[i] += v[i] + push[i];
    }
    // Solving in order lets early constraints lean on later ones. Every other pass runs backwards,
    // so that the model does not twist along the direction of work.
    const back = (this.pass ^= 1) === 0;
    for (let n = 0; n < a.length; n++) {
      const c = back ? a.length - 1 - n : n;
      const i = a[c], j = b[c], wi = w[i], wj = w[j];
      const p = 3 * i, q = 3 * j;
      const dx = x[p] - x[q], dy = x[p + 1] - x[q + 1], dz = x[p + 2] - x[q + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-9) continue;
      // Yarn resists stretching far more than bunching up.
      const soft = d < rest[c] && c < bunch.length ? compliance[c] + bunch[c] : compliance[c];
      let gap = d - rest[c];
      // A cue has limited strength. One that asks for the impossible strains the yarn, but cannot tear the model apart.
      if (c >= bunch.length) gap = Math.max(-TUNING.grip, Math.min(TUNING.grip, gap));
      const k = gap / ((wi + wj + soft) * d);
      x[p] -= wi * k * dx; x[p + 1] -= wi * k * dy; x[p + 2] -= wi * k * dz;
      x[q] += wj * k * dx; x[q + 1] += wj * k * dy; x[q + 2] += wj * k * dz;
    }
    const e = this.model.bends;
    for (let n = 0; n < e.m.length; n++) {
      const c = back ? e.m.length - 1 - n : n;
      const p = 3 * e.frame[4 * c], q = 3 * e.frame[4 * c + 1], r = 3 * e.frame[4 * c + 2], s = 3 * e.frame[4 * c + 3];
      const ux = x[r] - x[s], uy = x[r + 1] - x[s + 1], uz = x[r + 2] - x[s + 2];
      const vx = x[q] - x[p], vy = x[q + 1] - x[p + 1], vz = x[q + 2] - x[p + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-6) continue;
      nx /= l; ny /= l; nz /= l;
      const m = 3 * e.m[c], i = 3 * e.a[c], j = 3 * e.b[c];
      const k = e.w[c], h = 1 - k;
      const wm = w[e.m[c]], wi = w[e.a[c]] * k, wj = w[e.b[c]] * h;
      const ex = x[m] - k * x[i] - h * x[j], ey = x[m + 1] - k * x[i + 1] - h * x[j + 1], ez = x[m + 2] - k * x[i + 2] - h * x[j + 2];
      const out = nx * ex + ny * ey + nz * ez;
      // The normal turns with the fabric, and leaving that out would add spin from nowhere.
      const gx = (ex - out * nx) / l, gy = (ey - out * ny) / l, gz = (ez - out * nz) / l;
      const cx = vy * gz - vz * gy, cy = vz * gx - vx * gz, cz = vx * gy - vy * gx;
      const dx = gy * uz - gz * uy, dy = gz * ux - gx * uz, dz = gx * uy - gy * ux;
      const wr = w[e.frame[4 * c + 2]], ws = w[e.frame[4 * c + 3]], wq = w[e.frame[4 * c + 1]], wp = w[e.frame[4 * c]];
      const f = (out - e.rest[c]) / (wm + wi * k + wj * h + (wr + ws) * (cx * cx + cy * cy + cz * cz) + (wp + wq) * (dx * dx + dy * dy + dz * dz) + e.compliance[c]);
      x[m] -= wm * f * nx; x[m + 1] -= wm * f * ny; x[m + 2] -= wm * f * nz;
      x[i] += wi * f * nx; x[i + 1] += wi * f * ny; x[i + 2] += wi * f * nz;
      x[j] += wj * f * nx; x[j + 1] += wj * f * ny; x[j + 2] += wj * f * nz;
      x[r] -= wr * f * cx; x[r + 1] -= wr * f * cy; x[r + 2] -= wr * f * cz;
      x[s] += ws * f * cx; x[s + 1] += ws * f * cy; x[s + 2] += ws * f * cz;
      x[q] -= wq * f * dx; x[q + 1] -= wq * f * dy; x[q + 2] -= wq * f * dz;
      x[p] += wp * f * dx; x[p + 1] += wp * f * dy; x[p + 2] += wp * f * dz;
    }
    for (const pin of this.pins) this.toward(pin.stitch, pin.at, pin.compliance);
    if (this.drag) this.toward(this.drag.stitch, this.drag.at, TUNING.pin);
    // Momentum carries the fabric to its shape quickly, but can also keep it rocking for ever,
    // so it fades out late in the solve.
    const late = (this.steps - this.disturbed - TUNING.coolAfter) / TUNING.coolFor;
    const keep = TUNING.damping * (1 - Math.max(0, Math.min(1, late)));
    for (let i = 0; i < x.length; i++) v[i] = (x[i] - before[i]) * keep;
  }

  /**
   * Turns the whole model back into the model frame. The start node is fixed, but nothing else
   * stops a slow rotation, and pins would swing the model round instead of pulling on the fabric.
   */
  private holdFrame(): void {
    const x = this.positions;
    const ids = this.frameRow;
    if (ids.length < 3) return;
    const at = (i: number): Vec => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
    let c: Vec = [0, 0, 0];
    for (const i of ids) c = add(c, scale(at(i), 1 / ids.length));
    let right: Vec, up: Vec;
    if (this.frameIsRound) {
      up = [0, 0, 0];
      for (let i = 0; i < ids.length; i++) up = add(up, cross(sub(at(ids[i]), c), sub(at(ids[(i + 1) % ids.length]), c)));
      right = sub(at(ids[0]), c);
      right = sub(right, scale(up, dot(right, up) / Math.max(dot(up, up), 1e-12)));
    } else {
      right = sub(at(ids[0]), at(ids[ids.length - 1]));
      let middle: Vec = [0, 0, 0];
      for (const i of this.framePart) middle = add(middle, scale(at(i), 1 / this.framePart.length));
      up = sub(c, middle);
      up = sub(up, scale(right, dot(right, up) / Math.max(dot(right, right), 1e-12)));
    }
    const lr = length(right), lu = length(up);
    if (lr < 1e-6 || lu < 1e-6) return;
    right = scale(right, 1 / lr); up = scale(up, 1 / lu);
    const front = cross(right, up);
    for (const v of [x, this.velocity])
      for (let i = 0; i < v.length; i += 3) {
        const p: Vec = [v[i], v[i + 1], v[i + 2]];
        v[i] = dot(p, right); v[i + 1] = dot(p, up); v[i + 2] = dot(p, front);
      }
  }

  /**
   * Presses flat pieces into their plane. A square starts out as a circle, and would crumple on
   * the way to its corners. On release, a piece that fits its plane stays there. Any other gets
   * its jitter back, so that a piece with too much fabric still ruffles.
   */
  private keepFlat(): void {
    const release = this.steps === TUNING.flatSteps - 1;
    for (const piece of this.flat) {
      this.press(piece, 1, 0);
      if (!release) continue;
      if (this.liesFlat(piece)) this.resting.push(piece);
      else this.press(piece, 1, TUNING.jitterMm);
    }
  }

  /** Moves a piece toward its plane by a share of the distance, leaving some jitter. */
  private press({ stitches, normal }: { stitches: number[]; normal: Vec }, share: number, jitter: number): void {
    const x = this.positions, v = this.velocity;
    const level = this.drag ? this.tableLevel(stitches, normal) : this.level(stitches, normal);
    // Pulling on a stitch lifts the fabric around it, and the rest stays on the table.
    const at = this.drag?.at;
    const lift = at ? Math.abs(dot(at, normal) - level) : 0;
    const reach = Math.max(TUNING.lift * lift, this.model.width[stitches[0]]);
    for (const i of stitches) {
      if (this.mobility[i] === 0) continue;
      const p = 3 * i;
      let hold = share;
      if (at) hold *= Math.max(0, Math.min(1, length(sub([x[p], x[p + 1], x[p + 2]], at)) / reach - 1));
      const off = hold * (x[p] * normal[0] + x[p + 1] * normal[1] + x[p + 2] * normal[2] - level - noise(i, 3) * jitter);
      const speed = hold * (v[p] * normal[0] + v[p + 1] * normal[1] + v[p + 2] * normal[2]);
      for (let k = 0; k < 3; k++) { x[p + k] -= off * normal[k]; v[p + k] -= speed * normal[k]; }
    }
  }

  /** The middle height, which a few lifted stitches do not change. */
  private tableLevel(stitches: number[], normal: Vec): number {
    const x = this.positions;
    const heights = Float64Array.from(stitches, (i) => x[3 * i] * normal[0] + x[3 * i + 1] * normal[1] + x[3 * i + 2] * normal[2]).sort();
    return heights[heights.length >> 1];
  }

  private level(stitches: number[], normal: Vec): number {
    const x = this.positions;
    let level = 0;
    for (const i of stitches) level += (x[3 * i] * normal[0] + x[3 * i + 1] * normal[1] + x[3 * i + 2] * normal[2]) / stitches.length;
    return level;
  }

  /**
   * Whether a piece in its plane fits there. Fabric on a table lies flat if that only takes a little
   * stretch. With too little fabric it stretches too far and stays a bowl, and with too much it
   * bunches up and ruffles. A piece that a cue acts on is not on a table.
   */
  private liesFlat({ stitches, normal }: { stitches: number[]; normal: Vec }): boolean {
    const { pattern, model, positions: x } = this;
    const part = pattern.stitches[stitches[0]].part;
    const mine = (id: number) => pattern.stitches[id].part === part;
    for (const c of pattern.cues) {
      if (c.type === "stuff" && c.parts.includes(part)) return false;
      if (c.type === "sew" && (c.edge.some(mine) || c.target.some(mine))) return false;
      if (c.type === "tie" && (mine(c.a) || mine(c.b))) return false;
      if (c.type === "pin" && mine(c.stitch)) return false;
    }
    const level = this.level(stitches, normal);
    for (const i of stitches) if (Math.abs(x[3 * i] * normal[0] + x[3 * i + 1] * normal[1] + x[3 * i + 2] * normal[2] - level) > model.width[i]) return false;
    let total = 0, bunched = 0;
    for (let c = 0; c < model.a.length; c++) {
      if (!mine(model.a[c]) || (model.kind[c] !== YARN && model.kind[c] !== POST)) continue;
      const p = 3 * model.a[c], q = 3 * model.b[c], rest = model.rest[c];
      const dx = x[p] - x[q], dy = x[p + 1] - x[q + 1], dz = x[p + 2] - x[q + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > rest * (1 + TUNING.strainLimit)) return false;
      if (model.kind[c] === YARN) { total += rest; bunched += Math.max(0, rest - d); }
    }
    return bunched <= TUNING.flatBunch * total;
  }

  private toward(stitch: number, at: Vec, compliance: number): void {
    const w = this.mobility[stitch], x = this.positions, p = 3 * stitch;
    const dx = at[0] - x[p], dy = at[1] - x[p + 1], dz = at[2] - x[p + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-9 || w === 0) return;
    const k = (w * Math.min(d, TUNING.grip)) / ((w + compliance) * d);
    x[p] += k * dx; x[p + 1] += k * dy; x[p + 2] += k * dz;
  }

  private stuff(part: string, level: number, start: Float64Array): void {
    const { faces } = this.model;
    const mine: number[] = [];
    let area = 0, volume = 0;
    for (let t = 0; t < faces.length; t += 3) {
      if (this.pattern.stitches[faces[t]].part !== part) continue;
      mine.push(faces[t], faces[t + 1], faces[t + 2]);
      const [p, n] = triangle(start, faces[t], faces[t + 1], faces[t + 2]);
      area += Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) / 2;
      volume += (p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / 6;
    }
    if (!mine.length) return;
    // Yarn tension grows with pressure times radius, so dividing by the radius makes "firm"
    // mean the same tightness at every size.
    const radius = Math.max((3 * Math.abs(volume)) / Math.max(area, 1e-9), this.pattern.contexts[0].stitchMm);
    this.pressure.push({ faces: mine, strength: level / radius, stitches: [...new Set(mine)] });
  }

  private applyPressure(): void {
    const { push, positions: x } = this;
    if (!this.pressure.length) return;
    push.fill(0);
    for (const { faces, strength, stitches } of this.pressure) {
      let sx = 0, sy = 0, sz = 0;
      const k = strength / 6;
      for (let t = 0; t < faces.length; t += 3) {
        const a = 3 * faces[t], b = 3 * faces[t + 1], c = 3 * faces[t + 2];
        const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
        const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
        const nx = k * (uy * vz - uz * vy), ny = k * (uz * vx - ux * vz), nz = k * (ux * vy - uy * vx);
        push[a] += nx; push[a + 1] += ny; push[a + 2] += nz;
        push[b] += nx; push[b + 1] += ny; push[b + 2] += nz;
        push[c] += nx; push[c + 1] += ny; push[c + 2] += nz;
        sx += nx; sy += ny; sz += nz;
      }
      // Stuffing presses equally all round. In an open part the faces do not add up to zero,
      // and the remainder would push the whole part away.
      const m = 3 / stitches.length;
      for (const i of stitches) { push[3 * i] -= sx * m; push[3 * i + 1] -= sy * m; push[3 * i + 2] -= sz * m; }
    }
  }

  strain(): Float32Array {
    const { a, b, kind, rest } = this.model;
    const x = this.positions;
    const out = new Float32Array(x.length / 3);
    for (let c = 0; c < a.length; c++) {
      if (kind[c] !== YARN && kind[c] !== POST) continue;
      const p = 3 * a[c], q = 3 * b[c];
      const dx = x[p] - x[q], dy = x[p + 1] - x[q + 1], dz = x[p + 2] - x[q + 2];
      const e = Math.sqrt(dx * dx + dy * dy + dz * dz) / rest[c] - 1;
      if (e > out[a[c]]) out[a[c]] = e;
      if (e > out[b[c]]) out[b[c]] = e;
    }
    return out;
  }

  result(): SimResult {
    const positions = this.positions.map((v) => round(v, 100));
    const strain = this.strain();
    const measurements = measure(this.pattern, this.model, positions, strain);
    return {
      positions, converged: this.settled, steps: this.steps, strain, measurements,
      diagnostics: warnings(this.pattern, measurements, strain, this.settled, this.steps),
    };
  }
}

function triangle(x: Float64Array, i: number, j: number, k: number): [Vec, Vec] {
  const a = 3 * i, b = 3 * j, c = 3 * k;
  const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
  const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
  return [[x[a], x[a + 1], x[a + 2]], [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]];
}

function measure(pattern: Pattern, model: Model, x: Float64Array, strain: Float32Array): Measurements {
  const { stitches, parts } = pattern;
  const empty = () => ({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
  const all = empty();
  const boxes = new Map(parts.map((p) => [p.id, empty()]));
  const grow = (part: string, id: number, k: number, half: number) => {
    for (const box of [all, boxes.get(part)!]) {
      box.lo[k] = Math.min(box.lo[k], x[3 * id + k] - half);
      box.hi[k] = Math.max(box.hi[k], x[3 * id + k] + half);
    }
  };
  for (const s of stitches) for (let k = 0; k < 3; k++) grow(s.part, s.id, k, 0);
  const rows: Measurements["rows"] = [];
  for (const p of parts) for (const r of p.rows) {
    const ids = r.stitches.filter((id) => stitches[id].counted);
    if (!ids.length) continue;
    const loop = p.mode !== "rows";
    let total = loop ? 0 : model.width[ids[0]];
    ids.forEach((id, i) => {
      // A stitch is as wide as its yarn path, so its box reaches half a width to either side.
      const prev = ids[i > 0 ? i - 1 : loop ? ids.length - 1 : 0], next = ids[i + 1 < ids.length ? i + 1 : loop ? 0 : i];
      const d = [0, 1, 2].map((k) => x[3 * next + k] - x[3 * prev + k]);
      const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
      if (l > 0) for (let k = 0; k < 3; k++) grow(p.id, id, k, (Math.abs(d[k]) / l) * (model.width[id] / 2));
      if (i > 0 || loop) {
        const e = [0, 1, 2].map((k) => x[3 * id + k] - x[3 * prev + k]);
        total += Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
      }
    });
    rows.push({ part: p.id, row: r.number, stitches: ids.length, circumferenceCm: round(total / 10, 1000) });
  }
  const size = (b: ReturnType<typeof empty>): Size => {
    const [sx, sy, sz] = [0, 1, 2].map((k) => (b.hi[k] >= b.lo[k] ? round((b.hi[k] - b.lo[k]) / 10, 1000) : 0));
    return { x: sx, y: sy, z: sz };
  };
  const sorted = Array.from(strain).sort((p, q) => p - q);
  const hot = Array.from(strain, (value, id) => ({ id, value })).filter((s) => s.value > TUNING.strainLimit)
    .sort((p, q) => q.value - p.value || p.id - q.id).slice(0, 10);
  return {
    boundsCm: size(all),
    parts: parts.map((p) => ({ id: p.id, boundsCm: size(boxes.get(p.id)!), stitches: p.rows.reduce((n, r) => n + r.stitches.filter((id) => stitches[id].counted).length, 0) })),
    rows,
    strainMax: round(sorted[sorted.length - 1] ?? 0, 10000),
    strainP95: round(sorted[Math.floor((sorted.length - 1) * 0.95)] ?? 0, 10000),
    hotSpots: hot.map((s) => ({ ref: refOf(pattern, s.id), strain: round(s.value, 10000) })),
  };
}

function warnings(pattern: Pattern, m: Measurements, strain: Float32Array, converged: boolean, steps: number): Diagnostic[] {
  const out: Diagnostic[] = [];
  if (m.hotSpots.length) {
    let worst = 0, count = 0;
    strain.forEach((s, i) => { if (s > strain[worst]) worst = i; if (s > TUNING.strainLimit) count++; });
    const s = pattern.stitches[worst];
    const list = m.hotSpots.slice(0, 5).map((h) => `${h.ref} ${percent(h.strain)}`).join(", ");
    out.push(diagnostic("W_STRAIN", { ...s.span, endLine: s.span.line },
      `The yarn is stretched by up to ${percent(m.strainMax)}, more than the 15% it can take, at ${plural(count, "stitch")}. Worst: ${list}.`,
      { part: s.part, row: s.row, hint: pattern.cues.length ? "Loosen the cues that pull there: a longer `tie`, a closer `pin`, a lower `strength`, or lighter stuffing." : "The stitches do not fit together at this gauge. Spread increases and decreases more evenly." }));
  }
  if (!converged)
    out.push(diagnostic("W_NOT_CONVERGED", { line: 1, col: 1, endLine: 1, endCol: 1 }, `The model had not settled after ${plural(steps, "step")}, so measurements are approximate.`, { hint: "Allow more steps, or check for cues that pull against each other." }));
  return out;
}

function percent(v: number): string { return `${Math.round(v * 100)}%`; }
/** Rounds to 1/per, and never returns -0. */
function round(v: number, per: number): number { return Math.round(v * per) / per + 0; }
