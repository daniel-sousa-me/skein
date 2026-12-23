import { cos, sin, TAU } from "../math/trig.js";
import { findJoints } from "../sim/joints.js";
import { postSide } from "../sim/model.js";
import type { Pattern, Stitch } from "../types.js";
import { segments } from "./segments.js";
import { press, settle, SIDES } from "./settle.js";

/**
 * `yarn` follows the yarn through every loop. `clear` draws one straight piece for the post of each stitch
 * and one along its top, with the gaps between them open, so that single stitches are easy to count. `symbols` stands the sign of each stitch from crochet
 * charts in its place: a cross for sc, a T for hdc, a T with a slash for each yarn over beyond that.
 */
export type Look = "yarn" | "clear" | "symbols";

/** Where yarn gives way to the yarn beside it. It takes a while to work out, so it can be done once for a shape and kept. */
export interface Room {
  /** How far each point of the loops is moved, in the frame of its stitch and in stitch widths. */
  moved: Float32Array;
  /** How far each sample reaches in eight directions around it, from the one in `across` on, as a part of its radius. */
  pressed: Float32Array;
}

/** Smooth tubes through the model. Which samples there are depends on the pattern alone, and only their places on the shape. */
export interface Tubes {
  count: number;
  /** x, y, z and radius of each sample, in mm. */
  at: Float32Array;
  /** A direction across the tube that does not twist along it, and the length so far. */
  across: Float32Array;
  /** How open to the light it lies: 1 on the surface and less inside a stitch. Among symbols, 0 is the thin line between them. */
  open: Float32Array;
  stitch: Int32Array;
  /** 0 at the last sample of a tube, which does not go on to the next. */
  joined: Uint8Array;
  /** How yarn makes room for itself. */
  room?: Room;
}

/**
 * One point of a stitch, in its own frame. It lies at `t` of the way from the foot (0) to the top
 * (1), moved by `u` along the row, `v` up and `n` toward whoever makes it, all in stitch widths.
 */
interface Knot { u: number; n: number; t: number; v: number; r: number; open: number; stitch: number; top: number; foot: number; under: number }
interface Run { knots: Knot[]; closed: boolean; smooth: boolean }

/**
 * Prepares the tubes of a pattern once. The function it returns places them on a shape. It works out
 * how the yarn makes room for itself, unless that is known, or is to stay as it was last because the shape still moves.
 */
export function tubes(pattern: Pattern, look: Look): (x: ArrayLike<number>, room?: Room | "last") => Tubes {
  const { stitches } = pattern, n = stitches.length;
  const w = Float64Array.from(stitches, (s) => pattern.contexts[s.context].stitchMm);
  const runs = look === "yarn" ? yarnRuns(pattern) : look === "clear" ? clearRuns(pattern) : symbolRuns(pattern);

  // Neighbours along the yarn say which way the row goes, and the foot which way is up.
  const before = new Int32Array(n).fill(-1), after = new Int32Array(n).fill(-1), foot = new Int32Array(n).fill(-1), foot2 = new Int32Array(n).fill(-1), sign = new Float64Array(n).fill(1);
  for (const { stitches: y } of pattern.strands) y.forEach((id, p) => { if (p) before[id] = y[p - 1]; if (p + 1 < y.length) after[id] = y[p + 1]; });
  for (const s of stitches) if (s.anchors.length) { foot[s.id] = s.anchors[0].stitch; foot2[s.id] = s.anchors[s.anchors.length - 1].stitch; }
  const above = new Int32Array(n).fill(-1);
  for (const s of stitches) if (s.kind !== "ring" && s.kind !== "cinch") for (const a of s.anchors) if (above[a.stitch] < 0) above[a.stitch] = s.id;
  /** A loose chain has no foot, so it lies in the fabric as what is worked into it, or as the nearest stitch beside it. */
  const like = new Int32Array(n).fill(-1);
  for (const { stitches: y } of pattern.strands) y.forEach((id, p) => {
    if (foot[id] >= 0) return;
    if (above[id] >= 0) { like[id] = above[id]; sign[id] = -1; return; }
    for (let d = 1; d < y.length && like[id] < 0; d++) for (const q of [y[p - d], y[p + d]]) if (q !== undefined && foot[q] >= 0) { like[id] = q; break; }
  });

  const total = runs.reduce((m, r) => m + r.knots.length, 0);
  // Close to, a loop should be round. On a large piece nobody can tell.
  const per = look === "symbols" ? 3 : total < 7000 ? 6 : total < 14000 ? 4 : total < 45000 ? 3 : total < 120000 ? 2 : 1;
  const samplesOf = (r: Run) => (r.smooth ? (r.knots.length - (r.closed ? 0 : 1)) * per + 1 : r.knots.length) + (r.closed ? 0 : 4);
  const count = runs.reduce((m, r) => m + samplesOf(r), 0);
  const out: Tubes = { count, at: new Float32Array(4 * count), across: new Float32Array(4 * count), open: new Float32Array(count), stitch: new Int32Array(count), joined: new Uint8Array(count).fill(1) };
  const runOf = new Int32Array(count);
  const frame = new Float64Array(9 * n);
  let fresh = true;

  const direction = (x: ArrayLike<number>, i: number, q: number, k: number, limit: number): number => {
    if (q < 0) return 0;
    const a = x[3 * q] - x[3 * i], b = x[3 * q + 1] - x[3 * i + 1], c = x[3 * q + 2] - x[3 * i + 2], l = Math.sqrt(a * a + b * b + c * c);
    return l < 1e-6 || l > limit ? 0 : (k === 0 ? a : k === 1 ? b : c) / l;
  };
  function frames(x: ArrayLike<number>): void {
    const u = [0, 0, 0], v = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        u[k] = direction(x, i, after[i], k, 1.9 * w[i]) - direction(x, i, before[i], k, 1.9 * w[i]);
        if (foot[i] >= 0) v[k] = x[3 * i + k] - (x[3 * foot[i] + k] + x[3 * foot2[i] + k]) / 2;
        else if (like[i] >= 0) v[k] = sign[i] < 0 ? x[3 * like[i] + k] - x[3 * i + k] : x[3 * like[i] + k] - x[3 * foot[like[i]] + k];
        else v[k] = k === 1 ? 1 : 0;
      }
      let l = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
      if (l < 1e-6) { perpendicular(v, u); l = 1; }
      for (let k = 0; k < 3; k++) u[k] /= l;
      let d = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      for (let k = 0; k < 3; k++) v[k] -= d * u[k];
      l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      if (l < 1e-6) { perpendicular(u, v); l = 1; }
      for (let k = 0; k < 3; k++) { v[k] /= l; frame[9 * i + k] = u[k]; frame[9 * i + 3 + k] = v[k]; }
      frame[9 * i + 6] = v[1] * u[2] - v[2] * u[1]; frame[9 * i + 7] = v[2] * u[0] - v[0] * u[2]; frame[9 * i + 8] = v[0] * u[1] - v[1] * u[0];
      // Crab stitch runs the other way, with the same side in front.
      if (stitches[i].kind === "rsc") for (let k = 6; k < 9; k++) frame[9 * i + k] *= -1;
    }
  }

  const starts: number[] = [];
  const all = runs.reduce((m, r) => { starts.push(m); return m + r.knots.length + (r.closed ? 1 : 0); }, 0);
  const room = (out.room = look === "yarn" ? { moved: new Float32Array(3 * all), pressed: new Float32Array(SIDES * count).fill(1) } : undefined), moved = room?.moved;
  const rounds = all < 40000 ? 16 : all < 200000 ? 4 : 0;

  /** Where the knots of a run lie. */
  function lay(run: Run, first: number, x: ArrayLike<number>, p: Float64Array, to: number): void {
    run.knots.forEach((q, i) => {
      const f = 9 * q.stitch, size = w[q.stitch], m = 3 * (first + i);
      const u = q.u + (moved?.[m] ?? 0), v = q.v + (moved?.[m + 1] ?? 0), n = q.n + (moved?.[m + 2] ?? 0);
      for (let c = 0; c < 3; c++) {
        const low = q.under < 0 ? x[3 * q.foot + c] : (x[3 * q.foot + c] + x[3 * q.under + c]) / 2;
        p[3 * (to + i) + c] = low + (x[3 * q.top + c] - low) * q.t + size * (u * frame[f + c] + v * frame[f + 3 + c] + n * frame[f + 6 + c]);
      }
    });
  }
  function rest(x: ArrayLike<number>): void {
    if (!moved || !rounds) return;
    moved.fill(0);
    const p = new Float64Array(3 * all), r = new Float64Array(all), joined = new Uint8Array(all).fill(1);
    runs.forEach((run, k) => {
      const a = starts[k], n = run.knots.length;
      lay(run, a, x, p, a);
      run.knots.forEach((q, i) => { r[a + i] = q.r * w[q.stitch]; });
      // A ring ends where it began.
      if (run.closed) { p.copyWithin(3 * (a + n), 3 * a, 3 * a + 3); r[a + n] = r[a]; }
      joined[a + n - (run.closed ? 0 : 1)] = 0;
    });
    const p0 = p.slice();
    settle({ p, r, joined }, rounds);
    runs.forEach((run, k) => run.knots.forEach((q, i) => {
      const m = starts[k] + i, f = 9 * q.stitch;
      for (let c = 0; c < 3; c++) moved[3 * m + c] = ((p[3 * m] - p0[3 * m]) * frame[f + 3 * c] + (p[3 * m + 1] - p0[3 * m + 1]) * frame[f + 3 * c + 1] + (p[3 * m + 2] - p0[3 * m + 2]) * frame[f + 3 * c + 2]) / w[q.stitch];
    }));
  }

  return (x, wanted) => {
    // A shape that has not been worked out yet is a single point, where there is no room to make.
    let somewhere = false;
    for (let i = 3; i < 3 * n && !somewhere; i++) somewhere = x[i] !== x[i % 3];
    const known = somewhere ? wanted : "last";
    frames(x);
    if (known && known !== "last") { room?.moved.set(known.moved); room?.pressed.set(known.pressed); }
    if (!known) rest(x);
    const { at, across } = out;
    let m = 0, turn = 0;
    const emit = (px: number, py: number, pz: number, r: number, open: number, stitch: number) => {
      at[4 * m] = px; at[4 * m + 1] = py; at[4 * m + 2] = pz; at[4 * m + 3] = r;
      if (fresh) { out.open[m] = open; out.stitch[m] = stitch; runOf[m] = turn; }
      m++;
    };
    runs.forEach((run, which) => {
      const k = run.knots.length, p = new Float64Array(3 * k), start = m, first = starts[which];
      turn = which;
      const width = (i: number) => run.knots[i].r * w[run.knots[i].stitch];
      lay(run, first, x, p, 0);
      const cap = (end: number, next: number, first: boolean) => {
        // A tube that ends is rounded off.
        const q = run.knots[end], r = width(end);
        let a = p[3 * end] - p[3 * next], b = p[3 * end + 1] - p[3 * next + 1], c = p[3 * end + 2] - p[3 * next + 2];
        const l = Math.sqrt(a * a + b * b + c * c) || 1;
        a *= r / l; b *= r / l; c *= r / l;
        for (const [out, size] of first ? [[1, 0.05], [0.7, 0.71]] : [[0.7, 0.71], [1, 0.05]]) emit(p[3 * end] + a * out, p[3 * end + 1] + b * out, p[3 * end + 2] + c * out, r * size, q.open, q.stitch);
      };
      if (!run.closed) cap(0, 1, true);
      const last = run.closed ? k : k - 1, steps = run.smooth ? per : 1;
      const knot = (i: number) => (run.closed ? (i + k) % k : Math.max(0, Math.min(k - 1, i)));
      for (let i = 0; i < last; i++) {
        const [a, b, c, d] = [knot(i - 1), i, knot(i + 1), knot(i + 2)], q0 = run.knots[b], q1 = run.knots[c];
        for (let j = 0; j < steps; j++) {
          const t = j / steps, t2 = t * t, t3 = t2 * t;
          const A = -0.5 * t + t2 - 0.5 * t3, B = 1 - 2.5 * t2 + 1.5 * t3, C = 0.5 * t + 2 * t2 - 1.5 * t3, D = -0.5 * t2 + 0.5 * t3;
          emit(A * p[3 * a] + B * p[3 * b] + C * p[3 * c] + D * p[3 * d], A * p[3 * a + 1] + B * p[3 * b + 1] + C * p[3 * c + 1] + D * p[3 * d + 1], A * p[3 * a + 2] + B * p[3 * b + 2] + C * p[3 * c + 2] + D * p[3 * d + 2],
            width(b) * (1 - t) + width(c) * t, q0.open * (1 - t) + q1.open * t, t < 0.5 ? q0.stitch : q1.stitch);
        }
      }
      const e = run.knots[knot(last)];
      emit(p[3 * knot(last)], p[3 * knot(last) + 1], p[3 * knot(last) + 2], width(knot(last)), e.open, e.stitch);
      if (!run.closed) cap(k - 1, k - 2, false);
      if (fresh) out.joined[m - 1] = 0;
      carry(at, across, start, m);
    });
    fresh = false;
    if (room && !known) press(at, across, out.joined, runOf, room.pressed);
    return out;
  };
}

function perpendicular(a: number[], out: number[]): void {
  const x = a[0] * a[0], y = a[1] * a[1], z = a[2] * a[2];
  const b = x <= y && x <= z ? [1, 0, 0] : y <= z ? [0, 1, 0] : [0, 0, 1];
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.sqrt(c[0] * c[0] + c[1] * c[1] + c[2] * c[2]);
  for (let k = 0; k < 3; k++) out[k] = l < 1e-9 ? b[k] : c[k] / l;
}

/** Carries one direction across the tube along it, so that the plies wind evenly. */
function carry(at: Float32Array, across: Float32Array, from: number, to: number): void {
  const d = [0, 0, 0], s = [0, 0, 0];
  let along = 0;
  for (let i = from; i < to; i++) {
    const a = Math.max(from, i - 1), b = Math.min(to - 1, i + 1);
    for (let k = 0; k < 3; k++) d[k] = at[4 * b + k] - at[4 * a + k];
    const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
    if (l > 1e-9) for (let k = 0; k < 3; k++) d[k] /= l;
    if (i === from) perpendicular(d, s);
    else {
      const p = s[0] * d[0] + s[1] * d[1] + s[2] * d[2];
      for (let k = 0; k < 3; k++) s[k] -= p * d[k];
      const m = Math.sqrt(s[0] * s[0] + s[1] * s[1] + s[2] * s[2]);
      if (m < 1e-6) perpendicular(d, s); else for (let k = 0; k < 3; k++) s[k] /= m;
      let step = 0;
      for (let k = 0; k < 3; k++) { const v = at[4 * i + k] - at[4 * (i - 1) + k]; step += v * v; }
      along += Math.sqrt(step);
    }
    for (let k = 0; k < 3; k++) across[4 * i + k] = s[k];
    across[4 * i + 3] = along;
  }
}

const isPoint = (s: Stitch) => s.kind === "ring" || s.kind === "cinch";
/** Yarn overs before the hook goes in: none for sc, one for hdc and dc, two for tr. */
const overs = (kind: string) => ({ hdc: 1, dc: 1, tr: 2, dtr: 3, ehdc: 1, edc: 1 })[kind] ?? 0;
/** How many times the hook draws yarn through on the way up. */
const lifts = (kind: string) => ({ dc: 2, tr: 3, dtr: 4, esc: 2, ehdc: 2, edc: 3 })[kind] ?? 1;

/** Stitches without a yarn over, which have a cross for a sign. */
const plain = (kind: string) => kind === "sc" || kind === "esc" || kind === "rsc";
/** Stitches into a row further down lie in front of what they cover. */
const lapOf = (s: Stitch) => s.lap ?? (s.below ? 0.9 : 0);

/**
 * A bobble or popcorn is a ball: its legs are longer than the row is high, so they bow out over the rows above
 * and below. Gives the way across, the way up and the way out for a point `t` of the way up the leg on `side`.
 */
function ball(t: number, side: number, lifts: number, off: number): [number, number, number] {
  const size = Math.min(0.8, 0.42 + 0.13 * lifts), end = Math.sqrt(1 - Math.min(1, 0.25 / (size * size)));
  // From one end of the row to the other, the long way round.
  const turn = (2 * t - 1) * BALL_END, out = size * (cos(turn) + end), a = side + off;
  return [out * sin(a), 0.5 + size * sin(turn), out * cos(a)];
}
/** How far around the ball its legs reach on each side of the middle. */
const BALL_END = 2.2;
/** A bobble made between those of the round before has no room beside them, and comes to lie in front. */
function crowded(pattern: Pattern, s: Stitch): number {
  const base = s.anchors[0]?.stitch;
  return base !== undefined && [base - 1, base, base + 1].some((id) => stitchAt(pattern, id)?.pops && pattern.stitches[id].part === s.part) ? 0.45 : 0;
}
/** How far the outside of a bobble stands out of the fabric, in stitch widths. */
export const ballTop = (pattern: Pattern, s: Stitch): number => ball(0.5, 0, lifts(s.kind), 0)[2] + crowded(pattern, s) + 0.2;

/** Stitches in a ring start at the ring and not in the middle of it. */
function footing(pattern: Pattern, s: Stitch): number {
  const base = stitchAt(pattern, s.anchors[0]?.stitch);
  if (base?.kind !== "ring") return 0;
  const rows = pattern.stitchDefs[s.kind]?.heightRows ?? 1, r = Math.max(0.12, base.anchors.length / TAU - 0.15);
  return Math.min(0.6, r / (r + rows));
}
function stitchAt(pattern: Pattern, id: number | undefined): Stitch | undefined { return id === undefined ? undefined : pattern.stitches[id]; }

function yarnRuns(pattern: Pattern): Run[] {
  const { stitches } = pattern, runs: Run[] = [], R = 0.21;
  for (const { stitches: y } of pattern.strands) {
    const knots: Knot[] = [];
    for (const id of y) {
      const s = stitches[id];
      if (isPoint(s)) continue;
      const top = (u: number, v: number, n: number, open: number) => knots.push({ u, v, n, t: 1, r: R, open, stitch: id, top: id, foot: id, under: -1 });
      if (!s.anchors.length) {
        // A chain: the loop comes forward out of the one before, lies as a V, and the yarn runs on behind it.
        top(-0.42, 0, 0, 0.7); top(-0.1, 0.17, 0.12, 1); top(0.36, 0.2, 0.12, 1); top(0.6, 0, 0.1, 0.9);
        top(0.36, -0.2, 0.12, 1); top(-0.1, -0.17, 0.12, 1); top(-0.42, 0, -0.06, 0.6); top(0.05, 0, -0.24, 0.8);
        continue;
      }
      const post = postSide(s), start = footing(pattern, s), legs = s.legs ?? 0, k = lifts(s.kind), join = !s.counted;
      const from = (a: number) => {
        const foot = s.anchors[a].stitch, under = post ? stitches[foot].anchors[0]?.stitch ?? -1 : -1;
        return (u: number, t: number, v: number, n: number, open: number) => knots.push({ u, v, n, t: start + (1 - start) * t, r: R, open, stitch: id, top: id, foot, under });
      };
      if (join) { const at = from(0); at(-0.1, 0.4, 0, -0.1, 0.5); at(0, 0, 0.05, 0.2, 0.9); at(0.1, 0.6, 0.05, 0.1, 0.8); continue; }
      /** Legs that are pushed out at the back show their loops there. */
      const face = s.pops === -1 ? -1 : 1;
      /** One loop drawn up from `low` to `high`, with its two legs in front. */
      const loop = (at: ReturnType<typeof from>, low: number, high: number, foot: number, head: number, lean: (t: number) => [number, number]) => {
        const p = (u: number, t: number, v: number, n: number, open: number) => { const [a, b] = lean(t); at(u + a, t, v, face * n + b, open); };
        const h = high - low, dip = low === 0 ? -0.12 : -0.04;
        p(-foot * 0.6, low, dip, -0.2, 0.35); p(-foot, low, dip, 0.16, 0.6); p(-foot - 0.02, low + 0.3 * h, 0, 0.34, 1); p(-head, low + 0.8 * h, 0, 0.26, 1);
        p(-head * 0.5, high, 0, -0.02, 0.45); p(head * 0.5, high, 0, -0.02, 0.45);
        p(head, low + 0.8 * h, 0, 0.26, 1); p(foot + 0.02, low + 0.3 * h, 0, 0.34, 1); p(foot, low, dip, 0.16, 0.6); p(foot * 0.6, low, dip, -0.2, 0.35);
      };
      /** A yarn over winds once around the post, and shows as a slanted bar in front of it. */
      const wrap = (at: ReturnType<typeof from>, t: number, lean: (t: number) => [number, number]) => {
        const p = (u: number, t: number, n: number, open: number) => { const [a, b] = lean(t); at(u + a, t, 0, n + b, open); };
        p(-0.32, t - 0.06, -0.06, 0.6); p(-0.16, t - 0.03, 0.42, 1); p(0.18, t + 0.05, 0.42, 1); p(0.32, t + 0.08, -0.06, 0.6); p(0, t + 0.05, -0.32, 0.8);
      };
      // Crossed posts bow out of each other's way.
      const bow = 0.42 * lapOf(s), straight = (t: number): [number, number] => [0, 4 * t * (1 - t) * bow];
      const count = legs || s.anchors.length;
      for (let a = 0; a < count; a++) {
        const at = from(legs ? 0 : a), side = count === 1 ? 0 : (2 * a) / (count - 1) - 1;
        // Legs in one place are fullest in the middle, and stitches worked together meet at the top.
        const lean = legs ? (t: number): [number, number] => {
          const full = 4 * t * (1 - t), swell = s.pops === undefined ? 0 : s.pops * (0.95 - 0.35 * side * side) + (s.pops === 0 ? (a % 2 ? 0.35 : -0.35) : 0);
          return [(s.pops ? 0.75 : 0.6) * side * full, swell * full];
        } : count > 1 ? (t: number): [number, number] => [0.24 * side * t, straight(t)[1]] : straight;
        const slim = count > 1 ? 0.6 : 1;
        if (post) {
          // Down in front, behind the post below, and up again on its other side. From the back it is the other way round.
          at(-0.3, 0.7, 0, 0.25 * post + bow, 0.9); at(-0.32, 0.15, 0, 0.42 * post + bow, 1); at(-0.28, -0.05, 0, 0.1 * post, 0.6); at(0, -0.05, 0, -0.34 * post, 0.5);
          at(0.28, -0.05, 0, 0.1 * post, 0.6); at(0.32, 0.15, 0, 0.42 * post + bow, 1); at(0.22, 0.7, 0, 0.36 * post + bow, 1); at(0, 1, 0, -0.02, 0.45);
          for (let o = 0; o < overs(s.kind); o++) wrap(at, 0.45 + 0.2 * o, () => [0, (post < 0 ? -0.25 : 0) + bow]);
          continue;
        }
        if (s.pops) {
          // The loop goes up on one side of its leg and down on the other, over the ball that all the legs make.
          const path = [0, 0.16, 0.33, 0.5, 0.67, 0.84, 1], half = 0.5 / Math.max(1, count - 1), front = crowded(pattern, s);
          at(-0.2, 0.1, 0, -0.26 * s.pops, 0.5);
          for (const [way, line] of [[-1, path], [1, path.slice().reverse()]] as const) for (const t of line) {
            const [u, along, n] = ball(t, side, k, way * half * (0.6 + 1.6 * t * (1 - t)));
            at(u, along, 0, s.pops * (n + front * 4 * t * (1 - t)), 0.35 + 2.6 * t * (1 - t));
          }
          continue;
        }
        at(-0.3, 0.5, 0, -0.26, 0.7);
        const parts = legs ? 1 : k;
        for (let j = 0; j < parts; j++) {
          const low = j / parts, high = (j + 1) / parts;
          loop(at, low, high, (j ? 0.12 : 0.1) * slim, (j === parts - 1 ? 0.27 : 0.16) * slim, lean);
          if (j < overs(s.kind) && j < parts - 1) wrap(at, high, lean);
        }
        if (s.kind === "hdc" && !legs) wrap(at, 0.72, lean);
      }
      const end = from(count === 1 || legs ? 0 : s.anchors.length - 1);
      end(0.1, 0.55, 0, -0.28, 0.7); end(-0.2, 0.9, 0, -0.2, 0.6);
      // The last loop lies on top as a V along the row, open to the next stitch.
      top(-0.42, 0.02, 0, 0.7); top(-0.05, 0.08, 0.15, 0.85); top(0.42, 0.08, 0.13, 0.85); top(0.58, 0.08, 0, 0.8);
      top(0.42, 0.08, -0.13, 0.85); top(-0.05, 0.08, -0.17, 0.85); top(-0.3, 0, -0.1, 0.6);
    }
    if (knots.length > 1) runs.push({ knots, closed: false, smooth: true });
  }
  for (const s of stitches) if (isPoint(s)) hoop(pattern, s, R, runs);
  bridges(pattern, R, runs);
  return runs;
}

/** The yarn of a magic ring, or the end that is drawn through the last round to close it. */
function hoop(pattern: Pattern, s: Stitch, r: number, runs: Run[]): void {
  const ring = s.kind === "ring";
  if (ring && s.anchors.length) return;            // a ring of chains is there already
  const round = ring ? pattern.stitches.filter((q) => q.anchors.some((a) => a.stitch === s.id) && q.counted).map((q) => q.id) : s.anchors.map((a) => a.stitch);
  if (round.length < 3) return;
  const t = ring ? footing(pattern, pattern.stitches[round[0]]) : 0.35;
  runs.push({ knots: round.map((id) => ({ u: 0, v: 0, n: ring ? -0.05 : 0.05, t, r, open: 0.6, stitch: id, top: id, foot: s.id, under: -1 })), closed: true, smooth: true });
}

/** Chains that bridge two pieces are fastened to both. */
function bridges(pattern: Pattern, r: number, runs: Run[]): void {
  for (const [a, b] of findJoints(pattern).links)
    runs.push({ knots: [0, 1].map((t) => ({ u: 0, v: 0, n: 0, t, r, open: 0.7, stitch: a, top: b, foot: a, under: -1 })), closed: false, smooth: false });
}

function clearRuns(pattern: Pattern): Run[] {
  // Posts are a little darker than the tops, which `open` says.
  return segments(pattern).map(({ a, b, kind, bulk }) => {
    const s = pattern.stitches[a], r = 0.28 * bulk, knot = (top: number, n = 0): Knot => ({ u: 0, v: 0, n, t: 1, r, open: kind === "post" ? 0.8 : 1, stitch: a, top, foot: top, under: -1 });
    if (kind !== "post" || !s.pops) return { knots: [knot(a), knot(b)], closed: false, smooth: false };
    // A bobble bends out of the fabric between its two ends.
    return { knots: [knot(a), { ...knot(a, s.pops * (ballTop(pattern, s) - r)), t: 0.5, foot: b }, knot(b)], closed: false, smooth: true };
  });
}

function symbolRuns(pattern: Pattern): Run[] {
  const { stitches } = pattern, runs: Run[] = [];
  const crowd = new Map<number, number>();
  for (const s of stitches) if (s.counted) for (const a of s.anchors) crowd.set(a.stitch, (crowd.get(a.stitch) ?? 0) + 1);
  const free = (id: number) => stitches[id].kind === "ch" && !stitches[id].anchors.length;
  const line = (points: Knot[], closed = false, smooth = false) => runs.push({ knots: points, closed, smooth });
  for (const { stitches: y } of pattern.strands) y.forEach((id, p) => {
    const s = stitches[id], next = y[p + 1];
    const top = (u: number, v: number, r: number, n = 0): Knot => ({ u, v, n, t: 1, r, open: 1, stitch: id, top: id, foot: id, under: -1 });
    // A thin line from stitch to stitch shows the order of work.
    if (next !== undefined && !(free(id) && free(next)) && !isPoint(s) && !isPoint(stitches[next]))
      line([0, 1].map((t) => ({ u: 0, v: 0, n: 0, t, r: 0.045, open: 0, stitch: id, top: next, foot: id, under: -1 })));
    if (isPoint(s)) return;
    if (free(id)) {
      line(Array.from({ length: 10 }, (_, i) => top(0.43 * cos((i * TAU) / 10), 0.2 * sin((i * TAU) / 10), s.counted ? 0.085 : 0.065)), true, true);
      return;
    }
    if (s.kind === "slst" || !s.counted) {
      const r = s.counted ? 0.24 : 0.15;
      line([-1, -0.7, 0, 0.7, 1].map((k) => ({ ...top(0, 0, r * Math.max(0.05, Math.sqrt(1 - k * k)), k * r) })));
      if (s.kind === "slst" && !s.counted) return;
    }
    const start = footing(pattern, s), post = postSide(s), legs = s.legs ?? 0, count = legs || s.anchors.length;
    const stem = 0.095, slashes = overs(s.kind) - (s.kind === "hdc" || s.kind === "ehdc" ? 1 : 0) || 0;
    for (let a = 0; a < count; a++) {
      const base = s.anchors[legs ? 0 : a], under = post ? stitches[base.stitch].anchors[0]?.stitch ?? -1 : -1, side = count === 1 ? 0 : (2 * a) / (count - 1) - 1;
      const at = (u: number, t: number, r: number, n = 0, v = 0): Knot => ({ u, v, n: n + 1.2 * lapOf(s) * t * (1 - t), t: start + (1 - start) * t, r, open: 1, stitch: id, top: id, foot: base.stitch, under });
      if (legs) {
        const bow = (t: number): [number, number] => [0.55 * side * 4 * t * (1 - t), (s.pops ?? 0) * 0.6 * (1 - 0.4 * side * side) * 4 * t * (1 - t)];
        line([0.04, 0.25, 0.5, 0.75, 1].map((t) => at(bow(t)[0], t, 0.08, bow(t)[1])), false, true);
        continue;
      }
      if (s.kind === "slst") { line([at(0, 0.05, 0.07), at(0, 1, 0.07)]); continue; }
      if (plain(s.kind) && count === 1 && !post) {
        // Crosses that share a place are narrow at the foot, so that an increase reads as a V.
        const low = 0.3 / (crowd.get(base.stitch) ?? 1);
        line([at(-low, 0.14, stem), at(0.29, 0.86, stem)]); line([at(low, 0.14, stem), at(-0.29, 0.86, stem)]);
      } else if (post) {
        // The foot hooks around the post it holds, in front of it or behind.
        line([at(0.3, 0.02, stem, 0.1 * post), at(0.24, -0.1, stem, 0.34 * post), at(0, -0.12, stem, 0.4 * post), at(-0.08, 0.12, stem, 0.34 * post), at(0, 0.5, stem, 0.16 * post), at(0, 1, stem)], false, true);
      } else line([at(0, start ? 0 : 0.12, stem), at(0, 0.93, stem)]);
      for (let k = 0; k < slashes || (k === 0 && post && plain(s.kind)); k++) {
        const t = 0.55 + (k - (slashes - 1) / 2) * 0.17, n = post ? 0.16 * post : 0;
        line([at(-0.25, t, 0.075, n, -0.12), at(0.25, t, 0.075, n, 0.12)]);
      }
      // One loop is left free, on the side away from the hook.
      if (base.site === "back-loop" || base.site === "front-loop") {
        const n = base.site === "back-loop" ? 0.2 : -0.2;
        line([at(-0.34, 0, 0.065, n, -0.02), at(0, 0, 0.065, n * 1.4, 0.1), at(0.34, 0, 0.065, n, -0.02)], false, true);
      }
    }
    if (!plain(s.kind) && s.kind !== "slst") line([top(-0.32, -0.1, 0.1), top(0.32, -0.1, 0.1)]);
  });
  for (const s of stitches) if (isPoint(s)) hoop(pattern, s, 0.08, runs);
  bridges(pattern, 0.09, runs);
  return runs;
}
