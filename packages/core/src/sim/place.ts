import { noise } from "../math/random.js";
import { cos, PI, sin, TAU } from "../math/trig.js";
import type { Part, Pattern, SewCue } from "../types.js";
import type { Model } from "./model.js";
import { TUNING } from "./tuning.js";

export type Vec = [number, number, number];

export interface Sewing { edge: number; target: number }

/** A part that lies in a plane at first. If it is laid, it stays there. */
export interface FlatPiece { stitches: number[]; normal: Vec; laid: boolean }

export interface Placement {
  positions: Float64Array;
  sewing: Sewing[];
  /** Parts that a cue lays flat, and those that may lie flat because their rounds only ever spread outward. */
  flat: FlatPiece[];
}

/** A starting shape close to the final one. The solver accepts any other start as well. */
export function place(pattern: Pattern, model: Model): Placement {
  const { stitches, parts } = pattern;
  const x = new Float64Array(stitches.length * 3);
  const members = new Map<string, number[]>(parts.map((p) => [p.id, []]));
  for (const s of stitches) members.get(s.part)!.push(s.id);
  const spreading: string[] = [];
  for (const p of parts) p.mode === "rows" ? placeRows(p) : placeRounds(p);
  for (const p of parts) {
    const o = at(startNode(pattern, p));
    translate(members.get(p.id)!, [-o[0], -o[1], -o[2]]);
  }

  // The first part stays where it is, and sewn parts find their place from there.
  const sews = pattern.cues.filter((c): c is SewCue => c.type === "sew");
  const placed = new Set<string>(parts.length ? [parts[0].id] : []);
  const partOf = (ids: number[]) => stitches[ids[0]].part;
  for (let progress = true; progress;) {
    progress = false;
    for (const c of sews) {
      const from = partOf(c.edge), to = partOf(c.target);
      if (placed.has(to) && !placed.has(from)) { attach(from, c.edge, to, c.target, c.flat); placed.add(from); progress = true; }
      else if (placed.has(from) && !placed.has(to)) { attach(to, c.target, from, c.edge, false); placed.add(to); progress = true; }
    }
    if (progress) continue;
    const loose = parts.find((p) => !placed.has(p.id));
    if (loose) { standAside(loose); placed.add(loose.id); progress = true; }
  }

  const laid = new Set(pattern.cues.flatMap((c) => (c.type === "lay" ? c.parts : [])));
  const flat = parts.filter((p) => laid.has(p.id) || spreading.includes(p.id)).map((p) => ({ stitches: members.get(p.id)!, normal: partNormal(p.id), laid: laid.has(p.id) }));
  const sewing = sews.flatMap(sewPairs);
  const start = parts.length ? startNode(pattern, parts[0]) : -1;
  for (let i = 0; i < stitches.length; i++)
    if (i !== start) for (let k = 0; k < 3; k++) x[3 * i + k] += noise(i, k) * TUNING.jitterMm;
  return { positions: x, sewing, flat };

  function at(i: number): Vec { return [x[3 * i], x[3 * i + 1], x[3 * i + 2]]; }
  function set(i: number, p: Vec): void { x[3 * i] = p[0]; x[3 * i + 1] = p[1]; x[3 * i + 2] = p[2]; }
  function translate(ids: number[], d: Vec): void { for (const i of ids) set(i, add(at(i), d)); }
  function centroid(ids: number[]): Vec {
    let c: Vec = [0, 0, 0];
    for (const i of ids) c = add(c, at(i));
    return scale(c, 1 / Math.max(1, ids.length));
  }

  /** Circles stacked along the axis. Seen from above the work runs counter-clockwise from +X. */
  function placeRounds(part: Part): void {
    const angle = new Map<number, number>();
    let y = 0, radius = -1, spreads = part.rows.length > 1, reach = 0;
    for (const row of part.rows) {
      const counted = row.stitches.filter((id) => stitches[id].counted);
      if (!counted.length) continue;
      let circumference = 0, height = 0;
      for (const id of counted) { circumference += model.width[id]; height = Math.max(height, model.height[id]); }
      const chain = (id: number) => !stitches[id].anchors.length;
      let r = circumference / TAU;
      // Where chains make a round longer than its posts can reach, they stand out as loops: the
      // corners of a square. They get little of the turn and a larger radius.
      const loops = radius >= 0 && r > radius + 1.1 * height && counted.some(chain);
      if (loops) r = radius + height;
      const share = counted.map((id) => (loops && chain(id) ? 0.25 : 1));
      const total = share.reduce((a, b) => a + b, 0);
      const turnOf: number[] = [];
      share.reduce((sum, w, i) => { turnOf.push((TAU * (sum + (i ? w / 2 : 0))) / total); return sum + (i ? w : w / 2); }, 0);
      const loopOut = (i: number) => {
        if (!loops || !chain(counted[i])) return 0;
        let a = i, b = i;
        while (a > 0 && chain(counted[a - 1])) a--;
        while (b + 1 < counted.length && chain(counted[b + 1])) b++;
        return Math.min(i - a + 1, b - i + 1) * 0.8 * model.width[counted[i]];
      };
      const previousY = y;
      if (radius < 0) reach = radius = stitches[counted[0]].anchors.length ? model.width[counted[0]] * TUNING.magicRing : r;
      const dr = r - radius;
      // A square needs about 1.3 times the yarn of a circle to lie flat. Far more than that is a ruffle.
      reach += height;
      if (height > 0 && (dr < 0.9 * height || circumference > 1.6 * TAU * reach)) spreads = false;
      y -= Math.sqrt(Math.max(height * height - dr * dr, height * height * 0.0004));
      radius = r;
      // Even spacing, turned so that stitches sit above their bases on average.
      let turn = 0, n = 0;
      counted.forEach((id, i) => {
        const anchors = stitches[id].anchors;
        const own = turnOf[i];
        const first = anchors.length ? angle.get(anchors[0].stitch) : undefined;
        if (first === undefined) return;
        let base = 0;
        for (const a of anchors) base += wrap((angle.get(a.stitch) ?? first) - first);
        // The seam can put a stitch and its base on either side of the full turn.
        turn += n === 0 ? wrap(first + base / anchors.length - own) : near(first + base / anchors.length - own, turn / n);
        n++;
      });
      const start = n ? turn / n : 0;
      counted.forEach((id, i) => { const t = start + turnOf[i]; angle.set(id, t); set(id, circle(r + loopOut(i), t, y)); });
      const seam = angle.get(counted[0])!;
      const chains = row.stitches.filter((id) => !stitches[id].counted && !stitches[id].anchors.length);
      row.stitches.forEach((id) => {
        if (stitches[id].counted) return;
        const c = chains.indexOf(id);
        set(id, circle(r, seam, c < 0 ? y - model.height[id] : previousY + ((y - previousY) * (c + 1)) / (chains.length + 1)));
      });
    }
    if (spreads) spreading.push(part.id);
    for (const id of members.get(part.id)!) {
      if (stitches[id].kind === "cinch") set(id, [0, y - model.width[id] / 4, 0]);
      if (stitches[id].kind === "ring") set(id, [0, 0, 0]);
    }
  }

  /** A flat sheet facing +Z. The first row runs toward -X and later rows hang below it. */
  function placeRows(part: Part): void {
    let previous: Vec = [model.width[part.rows[0]?.stitches[0] ?? 0] ?? 0, 0, 0];
    for (const row of part.rows) {
      const way = -row.direction;
      row.stitches.forEach((id, i) => {
        const s = stitches[id];
        let p: Vec;
        if (s.anchors.length) {
          let px = 0, py = 0;
          s.anchors.forEach((a) => { const q = at(a.stitch); px += q[0]; py = Math.min(py, q[1]); });
          p = [px / s.anchors.length + (s.anchors.length === 1 ? way * model.shift[id] : 0), py - model.height[id], 0];
        } else if (!s.counted) {
          const next = row.stitches.slice(i).find((k) => stitches[k].anchors.length);
          p = [previous[0], previous[1] - (next === undefined ? model.width[id] : model.height[next] / (row.stitches.indexOf(next) + 1)), 0];
        } else p = [previous[0] + way * model.width[id], previous[1], 0];
        set(id, p);
        previous = p;
      });
    }
  }

  /** Moves a part so that `edge` meets `target`, pointing away from the part it joins. */
  function attach(moving: string, edge: number[], fixed: string, target: number[], flat: boolean): void {
    const ids = members.get(moving)!;
    const goal = centroid(target);
    const out = outward(fixed, target);
    const middle = centroid(edge);
    let axis = sub(centroid(ids), middle);
    if (length(axis) < 0.05 * extent(ids)) axis = scale(partNormal(moving), -1);
    axis = unit(axis, [0, 1, 0]);
    const along = target.length === 1 ? rowDirection(target[0], out) : perpendicular(out);
    // The fold of a flattened edge sits a quarter of the way round.
    const fold = edge[Math.floor(edge.length / 2)];
    const e1 = unit(reject(sub(at(fold), middle), axis), perpendicular(axis));
    const e2 = cross(axis, e1);
    const f1 = unit(reject(along, out), perpendicular(out));
    const f2 = cross(out, f1);
    for (const i of ids) {
      const d = sub(at(i), middle);
      const a = dot(d, axis), b = dot(d, e1), c = dot(d, e2) * (flat ? 0.5 : 1);
      set(i, add(goal, add(scale(out, a), add(scale(f1, b), scale(f2, c)))));
    }
  }

  /** Which way is away from the fabric at these stitches. */
  function outward(part: string, target: number[]): Vec {
    let normal: Vec = [0, 0, 0];
    const wanted = new Set(target);
    for (let t = 0; t < model.faces.length; t += 3) {
      const [a, b, c] = [model.faces[t], model.faces[t + 1], model.faces[t + 2]];
      if (wanted.has(a) || wanted.has(b) || wanted.has(c)) normal = add(normal, cross(sub(at(b), at(a)), sub(at(c), at(a))));
    }
    normal = unit(normal, [0, 1, 0]);
    const ids = members.get(part)!;
    const away = sub(centroid(target), centroid(ids));
    if (length(away) < 0.1 * extent(ids)) return normal;
    const direction = unit(away, normal);
    // On a flat piece the direction from the centre runs along the fabric, so its normal is used instead.
    return target.length === 1 && Math.abs(dot(direction, normal)) < 0.3 ? normal : direction;
  }

  function partNormal(part: string): Vec {
    let normal: Vec = [0, 0, 0];
    for (let t = 0; t < model.faces.length; t += 3) {
      const a = model.faces[t], b = model.faces[t + 1], c = model.faces[t + 2];
      if (stitches[a].part === part) normal = add(normal, cross(sub(at(b), at(a)), sub(at(c), at(a))));
    }
    return unit(normal, [0, 1, 0]);
  }

  function rowOf(id: number): number[] {
    const s = stitches[id];
    return parts.find((p) => p.id === s.part)!.rows.find((r) => r.number === s.row)!.stitches.filter((i) => stitches[i].counted);
  }

  function rowDirection(id: number, fallbackNormal: Vec): Vec {
    const row = rowOf(id), i = row.indexOf(id);
    const loop = parts.find((p) => p.id === stitches[id].part)!.mode !== "rows";
    const before = row[loop ? (i + row.length - 1) % row.length : Math.max(0, i - 1)];
    const after = row[loop ? (i + 1) % row.length : Math.min(row.length - 1, i + 1)];
    return unit(sub(at(after), at(before)), perpendicular(fallbackNormal));
  }

  function extent(ids: number[]): number {
    const c = centroid(ids);
    let r = 0;
    for (const i of ids) r = Math.max(r, length(sub(at(i), c)));
    return r;
  }

  /** Parts that are not sewn stand next to the others. */
  function standAside(part: Part): void {
    let right = 0;
    for (const p of parts) if (placed.has(p.id)) for (const i of members.get(p.id)!) right = Math.max(right, x[3 * i]);
    let left = 0;
    const ids = members.get(part.id)!;
    for (const i of ids) left = Math.min(left, x[3 * i]);
    translate(ids, [right - left + 20, 0, 0]);
  }

  /** Decides once, from the starting shape, which stitch every edge stitch is sewn to. */
  function sewPairs(c: SewCue): Sewing[] {
    const { edge, target } = c;
    if (target.length > 1) {
      // Row to row: spread evenly, starting where the two edges already lie closest.
      const loop = isWholeRound(target) && isWholeRound(edge);
      const pick = (i: number, shift: number, way: number) => {
        const t = loop ? shift + way * Math.floor((i * target.length) / edge.length) : Math.round((i * (target.length - 1)) / Math.max(1, edge.length - 1));
        return target[loop ? ((t % target.length) + target.length) % target.length : way > 0 ? t : target.length - 1 - t];
      };
      let best = Infinity, shift = 0, way = 1;
      for (let s = 0; s < (loop ? target.length : 1); s++) for (const w of [1, -1]) {
        let sum = 0;
        for (let i = 0; i < edge.length; i++) { const d = sub(at(edge[i]), at(pick(i, s, w))); sum += dot(d, d); }
        if (sum < best - 1e-6) { best = sum; shift = s; way = w; }
      }
      return edge.map((e, i) => ({ edge: e, target: pick(i, shift, way) }));
    }
    const goal = target[0];
    const candidates = c.flat ? rowOf(goal) : members.get(stitches[goal].part)!.filter((i) => stitches[i].counted);
    if (!c.flat) return edge.map((e) => ({ edge: e, target: nearest(at(e), candidates) }));
    // A doubled line laid along the target's row, measured over the fabric.
    const w = model.width[edge[0]];
    const full = edge.length * w;
    const loop = isWholeRound(candidates);
    const middle = candidates.indexOf(goal);
    return edge.map((e, i) => {
      const s = (i + 0.5) * w;
      const along = s < full / 2 ? s - full / 4 : (3 * full) / 4 - s;
      const k = middle + Math.round(along / model.width[goal]);
      return { edge: e, target: candidates[loop ? ((k % candidates.length) + candidates.length) % candidates.length : Math.max(0, Math.min(candidates.length - 1, k))] };
    });
  }

  function isWholeRound(ids: number[]): boolean {
    const part = parts.find((p) => p.id === stitches[ids[0]].part)!;
    return part.mode !== "rows" && rowOf(ids[0]).length === ids.length;
  }

  function nearest(p: Vec, ids: number[]): number {
    let best = ids[0], distance = Infinity;
    for (const i of ids) { const d = sub(at(i), p), q = dot(d, d); if (q < distance) { distance = q; best = i; } }
    return best;
  }
}

/** The ring a part grows from, or else its first stitch. */
export function startNode(pattern: Pattern, part: Part): number {
  const first = part.rows.find((r) => r.stitches.length)?.stitches[0] ?? 0;
  for (const id of [first - 1, first]) if (pattern.stitches[id]?.kind === "ring" && pattern.stitches[id].part === part.id) return id;
  return pattern.stitches.find((s) => s.kind === "ring" && s.part === part.id)?.id ?? first;
}

function circle(r: number, t: number, y: number): Vec { return [r * cos(t), y, -r * sin(t)]; }
function wrap(t: number): number { return t - TAU * Math.floor((t + PI) / TAU); }
function near(t: number, reference: number): number { return reference + wrap(t - reference); }

export function add(a: Vec, b: Vec): Vec { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function sub(a: Vec, b: Vec): Vec { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function scale(a: Vec, k: number): Vec { return [a[0] * k, a[1] * k, a[2] * k]; }
export function dot(a: Vec, b: Vec): number { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function cross(a: Vec, b: Vec): Vec { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function length(a: Vec): number { return Math.sqrt(dot(a, a)); }
function unit(a: Vec, fallback: Vec): Vec { const l = length(a); return l > 1e-9 ? scale(a, 1 / l) : fallback; }
function reject(a: Vec, axis: Vec): Vec { return sub(a, scale(axis, dot(a, axis))); }
function perpendicular(a: Vec): Vec { return unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), [1, 0, 0]); }
