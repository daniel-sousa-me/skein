import { noise } from "../math/random.js";
import { cos, PI, sin, TAU } from "../math/trig.js";
import type { Part, Pattern, SewCue } from "../types.js";
import { uncross } from "./cross.js";
import { atRowEnd, findJoints, foldsBack, inward, isBand, isBorder, leftOpen, type Floor } from "./joints.js";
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
  /** Names the piece of work a part belongs to. Parts joined by one round share a name. */
  bagOf(part: string): string;
}

/** A starting shape close to the final one. The solver accepts any other start as well. */
export function place(crossed: Pattern, model: Model): Placement {
  const { pattern } = uncross(crossed);
  const { stitches, parts } = pattern;
  const x = new Float64Array(stitches.length * 3);
  const members = new Map<string, number[]>(parts.map((p) => [p.id, []]));
  for (const s of stitches) members.get(s.part)!.push(s.id);
  const spreading: string[] = [];
  let tops: Map<number, number> | undefined;
  /** Parts worked in one piece, such as two legs and the body that stands on them. They move together. */
  const clusters = new Map(parts.map((p) => [p.id, { parts: [p], ids: members.get(p.id)! }]));
  const { floors, strandOf } = findJoints(pattern);
  const borders: Part[] = [];
  /** Flat pieces that were bent into a ring. */
  const rolled = new Set<string>();
  for (const p of parts) isBorder(pattern, p.id, floors.get(p.strands[0])) ? placeAround(p, floors.get(p.strands[0])!) : p.mode !== "rows" ? placeRounds(p) : floors.has(p.strands[0]) ? placeOnto(p, floors.get(p.strands[0])!) : placeRows(p);
  // A band whose ends are sewn together is a ring from the start.
  for (const c of pattern.cues) {
    if (c.type !== "sew" || c.edge.length < 2 || c.target.length < 2) continue;
    const part = stitches[c.edge[0]].part, { ids } = clusters.get(part)!;
    if (part !== stitches[c.target[0]].part || rolled.has(part) || parts.find((p) => p.id === part)!.mode !== "rows") continue;
    const from = centroid(c.target), way = sub(centroid(c.edge), from);
    if (length(way) > 1e-6) roll(part, ids, from, unit(way, way), rowDirection(c.target[0], [0, 0, 1]), length(way));
  }
  for (const { parts: [p], ids } of new Set(clusters.values())) {
    const o = at(startNode(pattern, p));
    translate(ids, [-o[0], -o[1], -o[2]]);
  }

  // The first part stays where it is, and sewn parts find their place from there.
  const sews = pattern.cues.filter((c): c is SewCue => c.type === "sew");
  const placed = new Set<string>();
  const settle = (part: string) => { for (const p of clusters.get(part)!.parts) placed.add(p.id); };
  if (parts.length) settle(parts[0].id);
  const partOf = (ids: number[]) => stitches[ids[0]].part;
  for (let progress = true; progress;) {
    progress = false;
    for (const c of sews) {
      const from = partOf(c.edge), to = partOf(c.target);
      if (placed.has(to) && !placed.has(from)) { attach(from, c.edge, to, c.target, c.flat, c.turn); settle(from); progress = true; }
      else if (placed.has(from) && !placed.has(to)) { attach(to, c.target, from, c.edge, false, c.turn); settle(to); progress = true; }
    }
    if (progress) continue;
    const loose = parts.find((p) => !placed.has(p.id));
    if (loose) { standAside(loose); settle(loose.id); progress = true; }
  }

  const laid = new Set(pattern.cues.flatMap((c) => (c.type === "lay" ? c.parts : [])));
  const flat: FlatPiece[] = parts.filter((p) => !laid.has(p.id) && spreading.includes(p.id)).map((p) => ({ stitches: members.get(p.id)!, normal: partNormal(p.id), laid: false }));
  // Parts in one piece lie in one plane.
  for (const cluster of new Set(clusters.values())) {
    const lying = cluster.parts.filter((p) => laid.has(p.id));
    if (lying.length) flat.push({ stitches: lying.flatMap((p) => members.get(p.id)!), normal: partNormal(lying[0].id), laid: true });
  }
  // A border starts in the plane of the piece it goes around.
  for (const p of borders) if (!laid.has(p.id)) flat.push({ stitches: clusters.get(p.id)!.ids, normal: partNormal(partOf(floors.get(p.strands[0])!.map((f) => f.stitch))), laid: false });
  const sewing = sews.flatMap(sewPairs);
  const start = parts.length ? startNode(pattern, parts[0]) : -1;
  for (let i = 0; i < stitches.length; i++)
    if (i !== start) for (let k = 0; k < 3; k++) x[3 * i + k] += noise(i, k) * TUNING.jitterMm;
  return { positions: x, sewing, flat, bagOf: (part) => clusters.get(part)!.parts[0].id };

  function at(i: number): Vec { return [x[3 * i], x[3 * i + 1], x[3 * i + 2]]; }
  function set(i: number, p: Vec): void { x[3 * i] = p[0]; x[3 * i + 1] = p[1]; x[3 * i + 2] = p[2]; }
  function translate(ids: number[], d: Vec): void { for (const i of ids) set(i, add(at(i), d)); }
  function centroid(ids: number[]): Vec {
    let c: Vec = [0, 0, 0];
    for (const i of ids) c = add(c, at(i));
    return scale(c, 1 / Math.max(1, ids.length));
  }

  /**
   * Stands the pieces that a round runs over side by side, each with the stitches it works facing
   * outward, and returns the size of that round. Chains span the gaps.
   */
  function gather(part: Part, floor: { stitch: number; site: string }[]): number {
    const group = clusters.get(part.id)!;
    const runs: { from: number; ids: number[] }[] = [];
    floor.forEach(({ stitch }, i) => {
      const last = runs[runs.length - 1];
      if (last && strandOf[last.ids[0]] === strandOf[stitch] && floor[i - 1].site === floor[i].site) last.ids.push(stitch);
      else runs.push({ from: i, ids: [stitch] });
    });
    const bridges = runs.filter((r) => !stitches[r.ids[0]].anchors.length && stitches[r.ids[0]].part === part.id), pieces = runs.filter((r) => !bridges.includes(r));
    const chains = bridges.reduce((sum, r) => sum + r.ids.length * model.width[r.ids[0]], 0);
    const sizes = pieces.map((r) => { let around = 0; for (const id of rowOf(r.ids[0])) around += model.width[id]; return around / TAU; });
    // The centres stand on a polygon whose sides are as long as the pieces and chains between them.
    const n = pieces.length, reach = n > 1 ? (2 * sizes.reduce((a, b) => a + b, 0) + chains) / (2 * n * sin(PI / n)) : 0;
    pieces.forEach((piece) => {
      const own = clusters.get(stitches[piece.ids[0]].part)!;
      const c = centroid(rowOf(piece.ids[0]));
      const m = piece.ids.length;
      const outer = sub(scale(add(at(piece.ids[(m - 1) >> 1]), at(piece.ids[m >> 1])), 0.5), c);
      const goal = circle(1, (TAU * (piece.from + (m - 1) / 2)) / floor.length, 0);
      turnAbout(own.ids, c, outer, goal, scale(goal, reach));
      if (own === group) return;
      group.parts.push(...own.parts); group.ids = group.ids.concat(own.ids);
      for (const p of own.parts) clusters.set(p.id, group);
    });
    group.parts.sort((p, q) => parts.indexOf(p) - parts.indexOf(q));
    for (const { from, ids } of bridges) {
      if (floor[from].site === "underside") continue;
      const a = at(floor[(from + floor.length - 1) % floor.length].stitch), b = at(floor[(from + ids.length) % floor.length].stitch);
      ids.forEach((id, i) => set(id, add(a, scale(sub(b, a), (i + 1) / (ids.length + 1)))));
    }
    return floor.reduce((sum, f) => sum + model.width[f.stitch], 0);
  }

  /** Turns stitches about the vertical through `c`, so that `from` points along `to`, and moves `c` to `goal`. */
  function turnAbout(ids: number[], c: Vec, from: Vec, to: Vec, goal: Vec): void {
    const a = unit([from[0], 0, from[2]], [1, 0, 0]), b = unit([to[0], 0, to[2]], [1, 0, 0]);
    const co = a[0] * b[0] + a[2] * b[2], si = a[2] * b[0] - a[0] * b[2];
    for (const i of ids) { const d = sub(at(i), c); set(i, [goal[0] + co * d[0] + si * d[2], goal[1] + d[1], goal[2] - si * d[0] + co * d[2]]); }
  }

  /** Circles stacked along the axis. Seen from above the work runs counter-clockwise from +X. */
  function placeRounds(part: Part): void {
    const angle = new Map<number, number>();
    let y = 0, radius = -1, spreads = part.rows.length > 1, reach = 0;
    const floor = floors.get(part.strands[0]);
    let above = 0;                          // rounds since the pieces below
    if (floor) { reach = radius = (isBand(pattern, part.id, floor) ? closeBand(part, floor) : gather(part, floor)) / TAU; spreads = false; }
    for (const row of part.rows) {
      const counted = row.stitches.filter((id) => stitches[id].counted);
      if (!counted.length || row.offers !== undefined) continue;
      let circumference = 0, height = 0;
      for (const id of counted) { circumference += model.width[id]; height = Math.max(height, model.height[id]); }
      const chain = (id: number) => !stitches[id].anchors.length;
      // A round that stops early stays open over the stitches it leaves.
      const open = row === part.rows[part.rows.length - 1] ? leftOpen(pattern, part).reduce((sum, id) => sum + model.width[id], 0) : 0;
      let r = (circumference + open) / TAU;
      // Where chains make a round longer than its posts can reach, they stand out as loops: the
      // corners of a square. They get little of the turn and a larger radius.
      const loops = radius >= 0 && r > radius + 1.1 * height && counted.some(chain);
      if (loops) r = radius + height;
      const share = counted.map((id) => (loops && chain(id) ? 0.25 : 1));
      const total = share.reduce((a, b) => a + b, 0) * (1 + open / circumference);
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
      counted.forEach((id, i) => {
        const t = start + turnOf[i];
        angle.set(id, t);
        const p = circle(r + loopOut(i), t, y), { anchors } = stitches[id];
        if (floor && above < 8 && anchors.length) {
          // The outline of the pieces turns into a circle over a few rounds.
          let q: Vec = [0, 0, 0];
          for (const a of anchors) q = add(q, scale(at(a.stitch), 1 / anchors.length));
          p[0] = 0.35 * p[0] + 0.65 * q[0]; p[2] = 0.35 * p[2] + 0.65 * q[2];
        }
        set(id, p);
      });
      above++;
      const seam = angle.get(counted[0])!;
      const chains = row.stitches.filter((id) => !stitches[id].counted && !stitches[id].anchors.length);
      row.stitches.forEach((id) => {
        if (stitches[id].counted) return;
        const c = chains.indexOf(id);
        set(id, circle(r, seam, c < 0 ? y - model.height[id] : previousY + ((y - previousY) * (c + 1)) / (chains.length + 1)));
      });
    }
    if (spreads) spreading.push(part.id);
    // The first stitch of the first part looks toward +X, however the pieces were turned.
    if (floor && clusters.get(part.id)!.parts[0] === parts[0]) {
      const round = parts[0].rows.find((r) => r.stitches.some((id) => stitches[id].counted && stitches[id].anchors.length));
      if (round) { const ids = round.stitches.filter((id) => stitches[id].counted), c = centroid(ids); turnAbout(clusters.get(part.id)!.ids, c, sub(at(ids[0]), c), [1, 0, 0], c); }
    }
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
        if (foldsBack(pattern, id)) {
          // The chains before it stand up as a small arch.
          const from = s.anchors[0].stitch, arch = row.stitches.slice(row.stitches.indexOf(from) + 1, i), q = at(from);
          p = [q[0] + way * model.height[id], q[1], 0];
          arch.forEach((c, k) => set(c, add(q, [way * model.height[id] * ((k + 0.5) / arch.length), model.width[c], 0])));
        } else if (s.anchors.length) {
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
      evenOut(row.stitches, [way, 0, 0]);
      previous = at(row.stitches[row.stitches.length - 1] ?? 0);
    }
  }

  /** Spaces a straight row evenly, with its stitches above their bases on average. Neighbouring increases would overlap otherwise. */
  function evenOut(row: number[], along: Vec): void {
    const line = row.filter((id) => stitches[id].counted && !foldsBack(pattern, id));
    if (row.some((id) => foldsBack(pattern, id)) || !line.some((id) => stitches[id].anchors.length)) return;
    const goal: number[] = [];
    let s = 0, miss = 0, n = 0;
    line.forEach((id, i) => {
      if (i) s += (model.width[line[i - 1]] + model.width[id]) / 2;
      goal.push(s);
      if (stitches[id].anchors.length) { miss += dot(at(id), along) - s; n++; }
    });
    line.forEach((id, i) => set(id, add(at(id), scale(along, goal[i] + miss / n - dot(at(id), along)))));
  }

  /** Rows that go on from finished pieces, such as a strap or an ear: the fabric grows on the way it was going. */
  function placeOnto(part: Part, floor: { stitch: number; site: string }[]): void {
    const group = clusters.get(part.id)!, ids = floor.map((f) => f.stitch);
    const own = (id: number) => stitches[id].part === part.id;
    const nearby = (i: number, way: 1 | -1) => (ids[i + way] !== undefined && stitches[ids[i + way]].part === stitches[ids[i]].part ? at(ids[i + way]) : at(ids[i]));
    /** The way of work at a stitch of the floor. */
    const heading = (i: number): Vec => {
      if (atRowEnd(floor[i].site) && ids.length === 1) return [0, 1, 0];
      const d = sub(nearby(i, 1), nearby(i, -1));
      return length(d) > 1e-6 ? unit(d, [1, 0, 0]) : scale(rowDirection(ids[i], [0, 0, 1]), parts.find((p) => p.id === stitches[ids[i]].part)!.mode === "rows" ? -1 : 1);
    };
    // Pieces that are not joined yet are brought into line, with room for the chains between them.
    let last = -1;
    ids.forEach((id, i) => {
      if (own(id)) return;
      const other = clusters.get(stitches[id].part)!;
      if (other !== group) {
        if (last >= 0) {
          const way = heading(last), gap = ids.slice(last + 1, i).reduce((sum, c) => sum + model.width[c], model.width[id]);
          turnAbout(other.ids, at(id), heading(i), way, add(at(ids[last]), scale(way, gap)));
        }
        group.parts.push(...other.parts); group.ids = group.ids.concat(other.ids);
        for (const p of other.parts) clusters.set(p.id, group);
      }
      last = i;
    });
    group.parts.sort((p, q) => parts.indexOf(p) - parts.indexOf(q));
    ids.forEach((id, i) => {
      if (!own(id)) return;
      let from = i, to = i;
      while (own(ids[from])) from--;
      while (to < ids.length && own(ids[to])) to++;
      const a = at(ids[from]);
      set(id, to < ids.length ? add(a, scale(sub(at(ids[to]), a), (i - from) / (to - from))) : add(a, scale(heading(from), (i - from) * model.width[id])));
    });
    // One direction for the whole piece keeps it from fanning out over a curved edge.
    let grow: Vec = [0, 0, 0];
    for (const id of ids) { const base = stitches[id].anchors[0]?.stitch; if (floor[ids.indexOf(id)].site !== "top") grow = add(grow, outOf(floor[ids.indexOf(id)])); else if (base !== undefined) grow = add(grow, unit(sub(at(id), at(base)), [0, 0, 0])); }
    grow = unit(grow, [0, -1, 0]);
    let along = unit(sub(at(ids[ids.length - 1]), at(ids[0])), heading(0)), before = add(at(ids[0]), scale(along, -model.width[ids[0]]));
    const straight = length(sub(at(ids[ids.length - 1]), at(ids[0]))) > 0.9 * ids.slice(1).reduce((sum, id) => sum + model.width[id], 0);
    for (const row of part.rows) {
      if (row.offers !== undefined) continue;
      const feet = new Map<number, Vec>();
      for (const id of row.stitches) if (stitches[id].anchors.length && !foldsBack(pattern, id)) feet.set(id, centroid(stitches[id].anchors.map((a) => a.stitch)));
      const line = [...feet.values()];
      row.stitches.forEach((id, i) => {
        const foot = feet.get(id);
        let p: Vec;
        if (foot) {
          const k = line.indexOf(foot), way = unit(reject(sub(line[Math.min(k + 1, line.length - 1)], line[Math.max(k - 1, 0)]), grow), along);
          p = add(foot, add(scale(grow, model.height[id]), scale(way, stitches[id].anchors.length === 1 ? model.shift[id] : 0)));
        } else if (!stitches[id].counted) {
          const next = row.stitches.slice(i).find((k) => feet.has(k));
          p = add(before, scale(grow, next === undefined ? model.width[id] : model.height[next] / (row.stitches.indexOf(next) + 1)));
        } else p = add(before, scale(along, model.width[id]));
        set(id, p);
        before = p;
      });
      if (straight) { evenOut(row.stitches, along); before = at(row.stitches[row.stitches.length - 1]); }
      along = scale(along, -1);
    }
  }

  /** Away from a finished piece, at one place of its edge. */
  function outOf(place: Floor[number]): Vec {
    const inner = atRowEnd(place.site) ? inward(pattern, place) : place.site === "underside" ? stitches.find((s) => s.part === stitches[place.stitch].part && s.anchors.some((a) => a.stitch === place.stitch))?.id : stitches[place.stitch].anchors[0]?.stitch;
    if (inner !== undefined) return unit(sub(at(place.stitch), at(inner)), [0, -1, 0]);
    // A row of one stitch looks away from the middle of its piece.
    const d = sub(at(place.stitch), centroid(members.get(stitches[place.stitch].part)!));
    return unit([d[0], 0, d[2]], [1, 0, 0]);
  }

  /** Rounds that go around a flat piece. Each lies outside the one before, in the same plane. */
  function placeAround(part: Part, floor: Floor): void {
    const own = clusters.get(stitches[floor[0].stitch].part)!, group = clusters.get(part.id)!;
    group.parts.push(...own.parts); group.ids = group.ids.concat(own.ids);
    for (const p of own.parts) clusters.set(p.id, group);
    group.parts.sort((p, q) => parts.indexOf(p) - parts.indexOf(q));
    borders.push(part);
    const out = new Map(floor.map((f) => [`${f.stitch} ${f.site}`, outOf(f)]));
    /** The way out at each stitch of the round before. */
    const ways = new Map<number, Vec>();
    for (const row of part.rows) {
      if (row.offers !== undefined) continue;
      const line = row.stitches.filter((id) => stitches[id].counted), n = line.length;
      const way: (Vec | undefined)[] = line.map((id) => {
        let sum: Vec = [0, 0, 0];
        for (const a of stitches[id].anchors) sum = add(sum, out.get(`${a.stitch} ${a.site}`) ?? ways.get(a.stitch) ?? out.get(`${a.stitch} top`) ?? [0, 0, 0]);
        return length(sum) > 1e-6 ? unit(sum, sum) : undefined;
      });
      const near = (i: number, step: 1 | -1) => { for (let d = 1; d < n; d++) { const k = (i + step * d + n * d) % n; if (way[k]) return k; } return i; };
      const made = way.slice();
      line.forEach((id, i) => {
        const a = near(i, -1), b = near(i, 1), foot = stitches[id].anchors;
        // Chains at a corner point halfway between its two sides.
        made[i] = way[i] ?? unit(add(way[a] ?? [0, 0, 0], way[b] ?? [0, 0, 0]), [0, -1, 0]);
        const base = foot.length ? centroid(foot.map((f) => f.stitch)) : centroid([...stitches[line[a]].anchors, ...stitches[line[b]].anchors].map((f) => f.stitch));
        const along = unit(sub(at(stitches[line[b]].anchors[0]?.stitch ?? line[b]), at(stitches[line[a]].anchors[0]?.stitch ?? line[a])), [0, 0, 0]);
        set(id, add(base, add(scale(made[i]!, foot.length ? model.height[id] : 1.4 * model.height[line[a]]), scale(along, foot.length ? model.shift[id] : 0))));
      });
      line.forEach((id, i) => ways.set(id, made[i]!));
      const first = at(line[0]);
      for (const id of row.stitches) if (!stitches[id].counted) set(id, sub(first, scale(made[0]!, model.height[line[0]] / 2)));
    }
  }

  /** Bends a flat piece into a ring about the vertical. `along` goes around it, and `out` ends up pointing down. */
  function roll(part: string, ids: number[], from: Vec, along: Vec, out: Vec, around: number): void {
    const r = around / TAU;
    for (const i of ids) { const d = sub(at(i), from); set(i, circle(r, dot(d, along) / r, -dot(d, out))); }
    rolled.add(part);
  }

  /** The band below a round that goes along its edge. Returns the length of that edge. */
  function closeBand(part: Part, floor: Floor): number {
    const group = clusters.get(part.id)!, own = clusters.get(stitches[floor[0].stitch].part)!, n = floor.length;
    group.parts.push(...own.parts); group.ids = group.ids.concat(own.ids);
    for (const p of own.parts) clusters.set(p.id, group);
    group.parts.sort((p, q) => parts.indexOf(p) - parts.indexOf(q));
    const a = at(floor[0].stitch), way = sub(at(floor[n - 1].stitch), a), span = (length(way) * n) / Math.max(1, n - 1);
    const around = Math.max(span, model.width[floor[0].stitch] * 3), along = unit(way, [1, 0, 0]);
    const out = unit(reject(floor.map(outOf).reduce(add, [0, 0, 0]), along), [0, -1, 0]);
    roll(stitches[floor[0].stitch].part, own.ids, a, along, out, around);
    return around;
  }

  /** Moves a part so that `edge` meets `target`, pointing away from the part it joins. */
  function attach(moving: string, edge: number[], fixed: string, target: number[], flat: boolean, turn: number): void {
    const { ids } = clusters.get(moving)!;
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
    const flush = unit(reject(along, out), perpendicular(out)), t = (turn * PI) / 180;
    const f1 = turn ? add(scale(flush, cos(t)), scale(cross(out, flush), sin(t))) : flush;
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
    const { ids } = clusters.get(part.id)!;
    for (const i of ids) left = Math.min(left, x[3 * i]);
    translate(ids, [right - left + 20, 0, 0]);
  }

  /** Decides once, from the starting shape, which stitch every edge stitch is sewn to. */
  function sewPairs(c: SewCue): Sewing[] {
    const { edge, target } = c;
    if (edge.length === 1 && target.length === 1) return [{ edge: edge[0], target: target[0] }];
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
    // A doubled line laid over the fabric through the target, along its row or turned away from it.
    const w = model.width[edge[0]];
    const full = edge.length * w;
    const t = (c.turn * PI) / 180, across = c.turn ? cos(t) : 1, down = c.turn ? sin(t) : 0;
    return edge.map((e, i) => {
      const s = (i + 0.5) * w;
      const along = s < full / 2 ? s - full / 4 : (3 * full) / 4 - s;
      return { edge: e, target: besideInRow(column(goal, along * down), along * across) };
    });
  }

  /** The stitch this far along the row, in mm. */
  function besideInRow(id: number, far: number): number {
    const row = rowOf(id), k = row.indexOf(id) + Math.round(far / model.width[id]);
    return row[isWholeRound(row) ? ((k % row.length) + row.length) % row.length : Math.max(0, Math.min(row.length - 1, k))];
  }

  /** The first stitch worked into each stitch. */
  function above(): Map<number, number> {
    if (!tops) { tops = new Map(); for (const s of stitches) if (s.counted) for (const a of s.anchors) if (!tops.has(a.stitch)) tops.set(a.stitch, s.id); }
    return tops;
  }

  /** The stitch this far down the column that `id` stands in, in mm, or up it if negative. It stops where the part ends. */
  function column(id: number, far: number): number {
    const { part } = stitches[id];
    let at = id, left = Math.abs(far);
    for (;;) {
      const next = far > 0 ? stitches[at].anchors[0]?.stitch : above().get(at);
      if (next === undefined || stitches[next].part !== part || !stitches[next].counted || !rowOf(next).includes(next)) return at;
      const step = model.height[far > 0 ? at : next];
      if (left < step / 2) return at;
      left -= step; at = next;
    }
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
