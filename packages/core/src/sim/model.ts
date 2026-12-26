import { KNOWN_SITES } from "../data/stitches.js";
import { cos, TAU } from "../math/trig.js";
import type { Anchor, Pattern, Stitch } from "../types.js";
import { atRowEnd, findJoints, foldsBack, inward, leftOpen } from "./joints.js";
import { uncross } from "./cross.js";
import { TUNING } from "./tuning.js";

export const YARN = 0, POST = 1, SHEAR = 2, HUB = 3, SEAM = 4;

/** Distance constraints in solve order, and the faces that stuffing pushes on. */
export interface Model {
  a: Int32Array; b: Int32Array; rest: Float64Array; compliance: Float64Array; kind: Uint8Array;
  /** Extra compliance when a constraint is shorter than its rest length. */
  bunch: Float64Array;
  bends: Bends;
  /** Triangles, three stitch ids each, wound so that the normal faces the right side. */
  faces: Int32Array;
  /** Per stitch: width and height in mm. */
  width: Float64Array; height: Float64Array;
  /** Per stitch: shift along the row from its first anchor, for increases and decreases. */
  shift: Float64Array;
}

/**
 * Bending. Each entry takes a stitch `m` between two others, `a` and `b`, and measures how far it
 * stands out of the fabric: `n · (m - w·a - (1 - w)·b)`, which should equal `rest`. The normal `n`
 * is `(r - s) × (q - p)`, from the yarn direction `p -> q` and the column `s -> r`.
 *
 * This is linear in the height, so it resists even the smallest crease. A distance between stitches
 * two apart does not, and lets flat pieces buckle. Shape within the fabric is left to the yarn,
 * posts and shear.
 */
export interface Bends { m: Int32Array; a: Int32Array; b: Int32Array; w: Float64Array; frame: Int32Array; rest: Float64Array; compliance: Float64Array }

/** 1 for a stitch around a post from the front, which stands out toward whoever makes it, and -1 from the back. */
export function postSide(s: Stitch): -1 | 0 | 1 {
  const site = s.anchors[0]?.site;
  return site === "front-post" ? 1 : site === "back-post" ? -1 : 0;
}

/**
 * Builds the physical model from stitches, anchors and strands alone. Rows are only consulted
 * for the side a face shows, which flips when the work is turned.
 */
export function buildModel(crossed: Pattern): Model {
  const { pattern, legs } = uncross(crossed);
  const { stitches, strands } = pattern;
  const n = stitches.length;
  const width = new Float64Array(n), height = new Float64Array(n), shift = new Float64Array(n);
  const elevation = new Float64Array(n);        // height above the start, following the fabric
  const hubRadius = new Float64Array(n);        // of virtual nodes
  const position = new Int32Array(n).fill(-1);  // index within the strand
  const { floors, links, strandOf } = findJoints(pattern);
  strands.forEach((s) => s.stitches.forEach((id, i) => { position[id] = i; }));
  const linked = new Set(links.flatMap(([a, b]) => [`${a} ${b}`, `${b} ${a}`]));
  /** Strands that work into the ends of rows, whose bases do not lie side by side as in a row. */
  const edging = new Set([...floors].filter(([, floor]) => floor.some((f) => atRowEnd(f.site))).map(([k]) => k));
  /** The places next to each other under such a strand. */
  const around = new Map<string, number>();
  for (const k of edging) {
    const floor = floors.get(k)!;
    floor.forEach(({ stitch, site }, i) => { around.set(`${k} ${stitch} ${site}`, i); });
  }
  /** The strands that parts are worked with. The others are chains that bridge two pieces. */
  const working = new Set(pattern.parts.map((p) => p.strands[0]));
  // A round over a whole piece may begin anywhere on it, so the ends of that piece's round count as side by side.
  for (const floor of floors.values())
    floor.forEach(({ stitch: a }, i) => {
      const b = floor[(i + 1) % floor.length].stitch, ids = [a, b].sort((p, q) => p - q);
      const row = pattern.parts.find((p) => p.id === stitches[a].part)!.rows.find((r) => r.number === stitches[a].row)!.stitches.filter((id) => stitches[id].counted);
      if (strandOf[a] === strandOf[b] && working.has(strandOf[a]) && ids[0] === row[0] && ids[1] === row[row.length - 1]) { linked.add(`${a} ${b}`); linked.add(`${b} ${a}`); }
    });

  const cons: { a: number; b: number; rest: number; compliance: number; kind: number; bunch: number }[] = [];
  const bends: { m: number; a: number; b: number; w: number; frame: number[]; rest: number; compliance: number }[] = [];
  const faces: number[] = [];
  const stiff = new Map<string, number>();
  for (const c of pattern.cues) if (c.type === "stiff") for (const p of c.parts) stiff.set(p, c.value);
  /** How far each stitch stands back from its base, against the way of the work, in stitch widths. */
  const slant = new Map<string, number>();
  for (const c of pattern.cues) if (c.type === "slant") for (const p of c.parts) slant.set(p, c.value);
  const modes = new Map(pattern.parts.map((p) => [p.id, p.mode]));
  const add = (a: number, b: number, rest: number, compliance: number, kind: number, bunch: number = TUNING.bunch) => { if (a !== b) cons.push({ a, b, rest, compliance, kind, bunch }); };
  const bendCompliance = (id: number) => TUNING.bend / Math.max(stiff.get(stitches[id].part) ?? 1, 0.01);
  const isTurningChain = (id: number) => !stitches[id].counted && stitches[id].kind === "ch";
  const isJoin = (id: number) => !stitches[id].counted && stitches[id].anchors.length > 0;

  // Sizes, and how many stitches share each base. The two sides of a chain are bases of their own.
  const sideOf = (a: Anchor) => (a.site === "underside" ? -1 - a.stitch : a.site === "row-start" ? -1 - n - a.stitch : a.site === "row-end" ? -1 - 2 * n - a.stitch : a.stitch);
  const shared = new Map<number, number[]>();
  for (const s of stitches) {
    const ctx = pattern.contexts[s.context];
    const def = pattern.stitchDefs[s.kind];
    width[s.id] = ((def?.widthStitches ?? 1) * ctx.stitchMm) / ctx.tension;
    height[s.id] = ((def?.heightRows ?? 0) * ctx.rowMm) / ctx.tension;
    if (postSide(s)) {
      // Around a post, the stitch starts lower and adds less height.
      const base = stitches[s.anchors[0].stitch];
      height[s.id] -= TUNING.postDrop * Math.min(height[s.id], ((pattern.stitchDefs[base.kind]?.heightRows ?? 0) * ctx.rowMm) / ctx.tension);
    }
    if (def && !isJoin(s.id)) for (const a of s.anchors) {
      const list = shared.get(sideOf(a));
      if (list) list.push(s.id); else shared.set(sideOf(a), [s.id]);
    }
  }
  // The legs of a stitch that stands out bend until it is no taller than the row it is in.
  for (const part of pattern.parts) for (const row of part.rows) {
    if (!row.stitches.some((id) => stitches[id].pops !== undefined)) continue;
    let tallest = 0;
    for (const id of row.stitches) if (stitches[id].counted && stitches[id].pops === undefined) tallest = Math.max(tallest, height[id]);
    for (const id of row.stitches) if (stitches[id].pops !== undefined && tallest > 0) height[id] = Math.min(height[id], tallest);
  }
  // A stitch into a row further down ends level with those beside it.
  for (const part of pattern.parts) for (const row of part.rows) {
    if (!row.stitches.some((id) => stitches[id].below)) continue;
    let beside = 0;
    for (const id of row.stitches) if (stitches[id].counted && !stitches[id].below) beside = Math.max(beside, height[id]);
    for (const id of row.stitches) if (stitches[id].below) height[id] = beside || Math.min(height[id], pattern.contexts[stitches[id].context].rowMm);
  }
  // A post that leans reaches less high.
  // But its loops are drawn up longer where the row beside it is taller.
  const leaning = new Map<number, number>();
  if (legs.size) for (const part of pattern.parts) for (const row of part.rows) {
    let beside = 0;
    for (const id of row.stitches) if (stitches[id].counted && !legs.has(id)) beside = Math.max(beside, height[id]);
    for (const id of row.stitches) {
      const own = legs.get(id), h = height[id];
      if (!own) continue;
      const side = Math.max(...own.map((l) => Math.abs(l.ahead))) * width[id];
      leaning.set(id, h);
      height[id] = Math.max(Math.sqrt(Math.max(h * h - side * side, 0.36 * h * h)), Math.min(h, beside));
    }
  }
  const back = Uint8Array.from(stitches, (s) => (foldsBack(pattern, s.id) ? 1 : 0));
  const isRing = (id: number) => stitches[id].kind === "ring";

  /** Sideways distance between a stitch and one of its bases when the fabric lies flat. */
  const offset = (id: number, j: number): number => {
    const s = stitches[id];
    const siblings = shared.get(sideOf(s.anchors[j]));
    const k = siblings ? siblings.indexOf(id) : -1;
    const spread = k >= 0 ? (k - (siblings!.length - 1) / 2) * width[id] : 0;
    const gather = ((s.anchors.length - 1) / 2 - j) * width[id];
    const limit = width[id] / 2;
    return Math.max(-limit, Math.min(limit, spread + gather)) - (slant.get(s.part) ?? 0) * width[id];
  };

  /** The round next to a ring or cinch lies flat across it. */
  const acrossHub = (hub: number, round: number[]) => {
    const half = Math.floor(round.length / 2), side = Math.max(1, Math.floor(round.length / 4));
    for (let i = 0; i < half; i++)
      bends.push({
        m: hub, a: round[i], b: round[i + half], w: 0.5, rest: 0, compliance: bendCompliance(round[i]),
        frame: [round[i], round[i + half], round[(i + side) % round.length], round[(i + side + half) % round.length]],
      });
  };

  /** Pieces under one row or round are level there, however long each of them is. */
  const summit = new Map<string, number>();
  const levelOf = (base: number, id: number): number => {
    if (strandOf[base] < 0 || strandOf[base] === strandOf[id]) return elevation[base];
    if (edging.has(strandOf[id])) return 0;
    const key = `${strandOf[id]} ${strandOf[base]}`;
    let top = summit.get(key);
    if (top === undefined) {
      top = -Infinity;
      for (const f of floors.get(strandOf[id]) ?? []) if (strandOf[f.stitch] === strandOf[base]) top = Math.max(top, elevation[f.stitch]);
      summit.set(key, top);
    }
    return elevation[base] - top;
  };

  for (const s of stitches) {
    const id = s.id;
    if (s.kind === "ring") {
      hubRadius[id] = s.anchors.length ? (s.anchors.length * width[id]) / TAU : width[id] * TUNING.magicRing;
      for (const a of s.anchors) add(id, a.stitch, hubRadius[id], TUNING.hub, HUB);
      continue;
    }
    if (s.kind === "cinch") {
      // Pulled as tight as the last round can go before its stitches pile up.
      const r = Math.min((s.anchors.length * width[id]) / TAU, width[id]);
      const last = s.anchors.map((a) => a.stitch);
      for (const a of last) add(id, a, r, TUNING.hub, HUB);
      acrossHub(id, last);
      // The fabric runs on over the last round and into the middle.
      last.forEach((a, i) => {
        const base = stitches[a].anchors[0]?.stitch;
        if (base === undefined || isRing(base)) return;
        bends.push({ m: a, a: id, b: base, w: height[a] / (r + height[a]), rest: 0, compliance: bendCompliance(a), frame: [last[(i + last.length - 1) % last.length], last[(i + 1) % last.length], id, base] });
      });
      continue;
    }
    if (s.anchors.length === 0) {
      const p = position[id];
      // Chains that bridge two pieces hang between them.
      const bridged = p === 0 && !working.has(strandOf[id]) ? links.find(([a, b]) => a === id || b === id) : undefined;
      elevation[id] = bridged ? elevation[bridged[0] === id ? bridged[1] : bridged[0]] : p > 0 ? elevation[strands[strandOf[id]].stitches[p - 1]] : 0;
      continue;
    }
    let top = -Infinity;
    for (const a of s.anchors) top = Math.max(top, levelOf(a.stitch, id));
    elevation[id] = back[id] ? top : top + height[id];
  }

  /** Two bases follow each other under a strand that works into the ends of rows. */
  const beside = (strand: number, A: number, B: number): boolean => {
    const floor = edging.has(strand) ? floors.get(strand)! : [];
    return floor.some((f, i) => { const g = floor[(i + 1) % floor.length]; return (f.stitch === A && g.stitch === B) || (f.stitch === B && g.stitch === A); });
  };

  /** The stitch before or after in the same row, or the stitch itself at an edge. */
  const neighbour = (y: number[], p: number, way: 1 | -1): number => {
    const q = y[p + way];
    return q !== undefined && !isTurningChain(q) && Math.abs(elevation[q] - elevation[y[p]]) <= Math.max(height[q], height[y[p]]) ? q : y[p];
  };

  /** What a free chain stands above: the base of the nearest stitch beside it that has one. */
  const footOf = (id: number): number | undefined => {
    if (strandOf[id] < 0) return undefined;
    const y = strands[strandOf[id]].stitches, p = position[id];
    for (let d = 1; d < 16; d++)
      for (const q of [y[p - d], y[p + d]])
        if (q !== undefined && stitches[q].counted && !back[q] && stitches[q].anchors.length && stitches[q].row === stitches[id].row) return stitches[q].anchors[0].stitch;
    return undefined;
  };

  for (const s of stitches) {
    if (s.kind === "ring" || s.kind === "cinch" || s.anchors.length === 0) continue;
    const id = s.id;
    s.anchors.forEach((a, j) => {
      const site = KNOWN_SITES.includes(a.site) ? a.site : "top";
      if (site === "ring" || isRing(a.stitch)) { add(id, a.stitch, height[id] + hubRadius[a.stitch], TUNING.post, POST); return; }
      const side = isJoin(id) ? 0 : offset(id, j);
      if (j === 0) shift[id] = side;
      const rest = Math.sqrt(height[id] * height[id] + side * side), leg = legs.get(id)?.[j];
      if (leg && leg.ahead !== 0) {
        // The fabric keeps its height here, and the yarn runs across.
        const across = leg.ahead * width[id];
        add(id, a.stitch, rest, TUNING.shear, SHEAR);
        add(id, leg.stitch, Math.max(leaning.get(id)!, Math.sqrt(height[id] * height[id] + across * across)), TUNING.post, POST);
      } else add(id, a.stitch, rest, TUNING.post, POST);
    });
    // Along the column: keeps a stitch in line with the one it stands on.
    const base = s.anchors[0].stitch;
    const place = around.get(`${strandOf[id]} ${base} ${s.anchors[0].site}`);
    if (place !== undefined && (atRowEnd(s.anchors[0].site) || s.anchors[0].site === "underside")) {
      // Over the edge of a piece, the fabric runs on from the stitches inside it.
      const floor = floors.get(strandOf[id])!, side = atRowEnd(s.anchors[0].site);
      const inner = side ? inward(pattern, s.anchors[0]) : shared.get(base)?.[0];
      const next = [floor[place - 1], floor[place + 1]].map((f) => (f && f.site !== "top" && atRowEnd(f.site) === side ? f.stitch : base));
      if (inner !== undefined && next[0] !== next[1]) {
        const down = side ? width[base] : height[inner];
        bends.push({ m: base, a: id, b: inner, w: down / (height[id] + down), rest: 0, compliance: bendCompliance(id), frame: [next[0], next[1], id, inner] });
      }
      continue;
    }
    const below = stitches[base].anchors[0]?.stitch ?? footOf(base);
    if (below !== undefined && !back[id] && !isJoin(id) && !isJoin(base) && !isRing(base)) {
      const down = (strandOf[base] === strandOf[below] || isRing(below) ? elevation[base] - elevation[below] : height[base]) + (isRing(below) ? hubRadius[below] : 0);
      const y = strands[strandOf[base]].stitches, p = position[base];
      bends.push({
        m: base, a: id, b: below, w: down / (height[id] + down || 1), rest: 0, compliance: bendCompliance(id),
        frame: [neighbour(y, p, -1), neighbour(y, p, 1), id, below],
      });
    }
  }

  // How many stitches lie side by side at each stitch's distance from the start: the size of its round.
  const course = new Int32Array(n);
  const sizes = new Map<number, number>();
  const courseKey = (id: number) => strandOf[id] * n + course[id];
  for (const strand of strands) strand.stitches.forEach((id, i) => {
    const base = stitches[id].anchors[0]?.stitch;
    course[id] = base !== undefined ? back[id] ? course[base] : (strandOf[base] >= 0 && strandOf[base] !== strandOf[id] ? 1 : course[base] + 1) : i > 0 ? course[strand.stitches[i - 1]] : 0;
    if (stitches[id].counted) sizes.set(courseKey(id), (sizes.get(courseKey(id)) ?? 0) + 1);
  });
  const size = (id: number) => sizes.get(courseKey(id)) ?? 0;
  /** The size of the round that a stitch stands on, which may run over several pieces. */
  const below = (id: number, base: number) => (strandOf[base] === strandOf[id] ? size(base) : floors.get(strandOf[id])?.length ?? size(base));
  // Four stitches meet where two pieces touch without a chain, and the gap there gives a little.
  for (const [a, b] of links) add(a, b, (width[a] + width[b]) / 2, stitches[a].anchors.length && stitches[b].anchors.length ? TUNING.shear : TUNING.yarn, SEAM);

  /** The same stitch, ring or run of chains, so that stitches worked into both fan out from one point. */
  const onePlace = (a: number, b: number): boolean => {
    if (a === b) return true;
    const chain = (id: number) => stitches[id].kind === "ch" && stitches[id].counted && strandOf[id] >= 0;
    if (!chain(a) || !chain(b) || strandOf[a] !== strandOf[b]) return false;
    return strands[strandOf[a]].stitches.slice(Math.min(position[a], position[b]), Math.max(position[a], position[b])).every(chain);
  };

  for (const strand of strands) {
    const y = strand.stitches;
    const rest = new Float64Array(y.length);          // to the next stitch
    const sideways = new Uint8Array(y.length);        // the step goes along a row, not up a column
    for (let i = 0; i + 1 < y.length; i++) {
      const a = y[i], b = y[i + 1];
      if (isTurningChain(b)) {
        // A turning chain lies along the edge and climbs to the height of the stitch after it.
        let end = i + 1;
        while (end < y.length && isTurningChain(y[end])) end++;
        const climb = end < y.length ? TUNING.chainSlack * Math.max(elevation[y[end]] - elevation[a], width[a] / 2) : (end - i) * width[a];
        const each = climb / (end - i);
        for (let k = i; k < Math.min(end, y.length - 1); k++) rest[k] = each;
        i = end - 1;
        continue;
      }
      // Chains skipped at the end of a foundation chain stand up and work as a turning chain.
      const foot = stitches[b].anchors[0]?.stitch;
      if (foot !== undefined && !back[b] && !isJoin(b) && !stitches[a].anchors.length && strandOf[foot] === strandOf[a] && position[foot] < i && y.slice(position[foot], i + 1).every((id) => !stitches[id].anchors.length)) {
        const from = position[foot];
        for (let k = from; k <= i; k++) { rest[k] = Math.max(height[b], width[b] / 2) / (i + 1 - from); sideways[k] = 0; }
        continue;
      }
      const w = (width[a] + width[b]) / 2;
      const rise = Math.min(Math.abs(elevation[b] - elevation[a]), Math.max(height[a], height[b]));
      const anchors = stitches[b].anchors;
      const upColumn = anchors.some((x) => x.stitch === a) || (isJoin(a) && anchors.some((x) => x.stitch === stitches[a].anchors[0].stitch));
      sideways[i] = upColumn ? 0 : 1;
      rest[i] = upColumn ? Math.max(rise, width[a] / 4) : Math.sqrt(w * w + rise * rise);
      // After a join, slip stitches may carry the yarn over a few stitches to where the round starts.
      const from = isJoin(a) ? stitches[a].anchors[0].stitch : -1, to = anchors[0]?.stitch;
      if (from >= 0 && to !== undefined && strandOf[from] === strandOf[to] && position[to] > position[from] && position[to] < position[a]) {
        let travel = 0;
        for (let k = position[from]; k < position[to]; k++) travel += width[y[k]];
        rest[i] = Math.max(rest[i], Math.sqrt(travel * travel + rise * rise));
      }
    }
    // Yarn that is joined to a finished piece climbs from the first stitch it goes into.
    const foot = floors.get(strands.indexOf(strand))?.[0].stitch, start = y.findIndex((id) => !isTurningChain(id));
    if (foot !== undefined && start > 0) {
      const each = (TUNING.chainSlack * height[y[start]]) / (start + 1);
      add(foot, y[0], each, TUNING.yarn, YARN);
      rest.fill(each, 0, start);
    }
    for (let i = 0; i + 1 < y.length; i++) add(y[i], y[i + 1], rest[i], TUNING.yarn, YARN);
    const loops = modes.get(strand.part) !== "rows" && working.has(strands.indexOf(strand));
    // A round that stops early is not closed, and curves as if it went on.
    const part = loops ? pattern.parts.find((p) => p.strands[0] === strands.indexOf(strand))! : undefined, left = part ? leftOpen(pattern, part) : [];
    const open = left.length ? course[part!.rows[part!.rows.length - 1].stitches[0]] : -1;
    const seams: [number, number][] = [];              // the last and the first stitch of each round
    if (loops) {
      // The last stitch of a round lies beside the first, although no yarn runs between them.
      const first = new Map<number, number>(), last = new Map<number, number>();
      for (const id of y) if (stitches[id].counted) { if (!first.has(course[id])) first.set(course[id], id); last.set(course[id], id); }
      for (const [k, b] of first) {
        const a = last.get(k)!;
        if (size(a) >= 3 && k !== open) seams.push([a, b]);
      }
      for (const [a, b] of seams) add(a, b, (width[a] + width[b]) / 2, TUNING.yarn, SEAM);
    }
    const bendAlong = (a: number, b: number, c: number, before: number, after: number) => {
      const base = stitches[b].anchors[0]?.stitch ?? footOf(b);
      if (base === undefined) return;                  // a foundation chain is loose until it is worked into
      let bulge = 0;
      const n = loops ? size(b) + (course[b] === open ? left.length : 0) : 0;
      if (n >= 3) {
        // A round is at ease as a circle. How much the circle grows from the round before says whether
        // its curve lies within the fabric (a disc) or stands out of it (a tube).
        const grow = isRing(base) ? 1 : Math.max(-1, Math.min(1, ((n - below(b, base)) * width[b]) / TAU / (height[b] || 1e-9)));
        bulge = ((n * width[b]) / TAU) * (1 - cos(TAU / n)) * Math.sqrt(1 - grow * grow);
      }
      bends.push({ m: b, a, b: c, w: after / (before + after), frame: [a, c, b, base], rest: bulge + postSide(stitches[b]) * TUNING.relief * width[b], compliance: bendCompliance(b) });
    };
    for (let i = 1; i + 1 < y.length; i++) {
      const a = y[i - 1], b = y[i], c = y[i + 1];
      if (sideways[i - 1] && sideways[i] && !stitches[c].anchors.some((x) => x.stitch === a)) bendAlong(a, b, c, rest[i - 1], rest[i]);
    }

    const shear = (a: number, b: number, adjacent: (A: number, B: number) => boolean) => {
      const sa = stitches[a], sb = stitches[b];
      if (course[a] !== course[b] || !sa.anchors.length || !sb.anchors.length || isJoin(a) || isJoin(b)) return;
      const A = sa.anchors[sa.anchors.length - 1].stitch, B = sb.anchors[0].stitch;
      if (A === B || isRing(A) || isRing(B) || !(linked.has(`${A} ${B}`) || (strandOf[A] === strandOf[B] && adjacent(A, B)) || beside(strandOf[a], A, B))) return;
      const pa = around.get(`${strandOf[a]} ${A} ${sa.anchors[sa.anchors.length - 1].site}`), pb = around.get(`${strandOf[b]} ${B} ${sb.anchors[0].site}`);
      // Around a corner the two bases face different ways. Along the ends of rows they are a row apart.
      const ends = pa !== undefined && pb !== undefined && atRowEnd(sb.anchors[0].site);
      if (pa !== undefined && pb !== undefined && atRowEnd(sa.anchors[sa.anchors.length - 1].site) !== ends) return;
      const w = ends ? Math.max(height[stitches[A].row > stitches[B].row ? A : B], width[a] / 4) : (width[a] + width[b]) / 2;
      const right = w - offset(a, sa.anchors.length - 1), left = w + offset(b, 0);
      // Beside a taller stitch, the neighbour's base lies higher.
      const step = !ends && strandOf[A] === strandOf[B] ? Math.max(-height[A], Math.min(height[B], elevation[B] - elevation[A])) : 0;
      const up = height[a] - step, down = height[b] + step;
      add(a, B, Math.sqrt(up * up + right * right), TUNING.shear, SHEAR, 0);
      add(b, A, Math.sqrt(down * down + left * left), TUNING.shear, SHEAR, 0);
    };
    for (let i = 0; i + 1 < y.length; i++) if (sideways[i]) shear(y[i], y[i + 1], (A, B) => Math.abs(position[A] - position[B]) === 1);
    // Chains between two worked stitches stay level with those stitches. Where both stand in one place,
    // as at the corner of a square, the chains have nowhere to go but out. Without this they fold back
    // over their neighbours.
    for (let i = 1; i < y.length; i++) {
      if (stitches[y[i]].anchors.length || !stitches[y[i]].counted || !stitches[y[i - 1]].anchors.length) continue;
      let end = i;
      while (end < y.length && !stitches[y[end]].anchors.length) end++;
      if (end === y.length) break;
      const left = y[i - 1];
      const right = isJoin(y[end]) ? stitches[y[end]].anchors[0].stitch : y[end];
      if (isJoin(left) || back[left] || back[right] || !stitches[right].anchors.length) continue;
      const foot = (id: number, end: 0 | -1) => stitches[id].anchors.at(end)!.stitch;
      const corner = onePlace(foot(left, -1), foot(right, 0));
      for (let k = i; k < end; k++) {
        const near = 2 * k < i + end - 1 ? left : right;
        const from = near === left ? stitches[left].anchors[stitches[left].anchors.length - 1].stitch : stitches[right].anchors[0].stitch;
        const along = Math.min(k - i, end - 1 - k), up = height[near] + (isRing(from) ? hubRadius[from] : 0), side = (along + 1) * width[y[k]];
        const out = corner ? up + (along + TUNING.loop) * width[y[k]] : Math.sqrt(up * up + side * side);
        add(y[k], from, out, TUNING.shear, SHEAR, 0);
      }
    }
    if (modes.get(strand.part) === "rounds-joined") {
      // The join and the turning chain interrupt the yarn here, but the fabric runs on.
      const step = (id: number, way: 1 | -1): number | undefined => y[position[id] + way];
      for (const [a, b] of seams) {
        shear(a, b, (A, B) => seams.some(([p, q]) => p === A && q === B));
        const before = step(a, -1), after = step(b, 1);
        if (before !== undefined && course[before] === course[a]) bendAlong(before, a, b, width[a], width[a]);
        if (after !== undefined && course[after] === course[b]) bendAlong(a, b, after, width[b], width[b]);
      }
    }
  }

  for (const [ring, round] of shared) {
    if (ring < 0 || !isRing(ring)) continue;
    acrossHub(ring, round);
    // The chains of a chain ring lie between its centre and the stitches worked around them.
    const chains = stitches[ring].anchors.map((c) => c.stitch);
    chains.forEach((c, i) => {
      const out = round[Math.floor((i * round.length) / chains.length)];
      bends.push({
        m: c, a: ring, b: out, w: height[out] / (hubRadius[ring] + height[out]), rest: 0, compliance: bendCompliance(out),
        frame: [chains[(i + chains.length - 1) % chains.length], chains[(i + 1) % chains.length], out, ring],
      });
    });
  }

  buildFaces();
  return {
    a: Int32Array.from(cons, (c) => c.a), b: Int32Array.from(cons, (c) => c.b),
    rest: Float64Array.from(cons, (c) => c.rest), compliance: Float64Array.from(cons, (c) => c.compliance),
    bunch: Float64Array.from(cons, (c) => c.bunch),
    kind: Uint8Array.from(cons, (c) => c.kind), faces: Int32Array.from(faces),
    bends: {
      m: Int32Array.from(bends, (b) => b.m), a: Int32Array.from(bends, (b) => b.a), b: Int32Array.from(bends, (b) => b.b),
      w: Float64Array.from(bends, (b) => b.w), frame: Int32Array.from(bends.flatMap((b) => b.frame)),
      rest: Float64Array.from(bends, (b) => b.rest), compliance: Float64Array.from(bends, (b) => b.compliance),
    },
    width, height, shift,
  };

  function buildFaces(): void {
    const direction = new Map<number, 1 | -1>();
    for (const p of pattern.parts) for (const r of p.rows) for (const id of r.stitches) direction.set(id, r.direction);
    const fan = (polygon: number[], flip: boolean) => {
      const p = polygon.filter((id, i) => polygon.indexOf(id) === i);
      for (let i = 1; i + 1 < p.length; i++) flip ? faces.push(p[0], p[i + 1], p[i]) : faces.push(p[0], p[i], p[i + 1]);
    };
    /** Stitches from base A to base B along the yarn, including skipped ones. */
    const between = (A: number, B: number, over: number): number[] | undefined => {
      if (A === B) return [A];
      if (strandOf[A] < 0 || strandOf[B] < 0) return undefined;
      if (linked.has(`${A} ${B}`) || strandOf[A] !== strandOf[B] || beside(over, A, B)) return [A, B];
      const y = strands[strandOf[A]].stitches, from = position[A], to = position[B];
      if (Math.abs(from - to) > 64) return undefined;
      const out: number[] = [];
      for (let k = from; k !== to + (to > from ? 1 : -1); k += to > from ? 1 : -1) if (stitches[y[k]].counted) out.push(y[k]);
      return out;
    };

    for (const strand of strands) {
      // Picots stand out from the fabric and have no faces.
      const picot = new Set(strand.stitches.filter((id) => back[id]).flatMap((id) => strand.stitches.slice(position[stitches[id].anchors[0].stitch] + 1, position[id] + 1)));
      const y = strand.stitches.filter((id) => !isTurningChain(id) && !picot.has(id));
      let last = -1;             // index of the previous stitch that has a base
      for (let i = 0; i < y.length; i++) {
        const b = y[i], sb = stitches[b];
        if (!sb.anchors.length) continue;
        // The fabric between the legs of a decrease.
        for (let j = 1; j < sb.anchors.length; j++) {
          const legs = between(sb.anchors[j - 1].stitch, sb.anchors[j].stitch, strandOf[b]);
          if (legs) fan([b, ...legs.reverse()], direction.get(b) === -1);
        }
        if (last >= 0) {
          const a = y[last], sa = stitches[a];
          const A = sa.anchors[sa.anchors.length - 1].stitch, B = sb.anchors[0].stitch;
          const flip = direction.get(b) === -1;
          const top = y.slice(last, i + 1);
          if (isJoin(b)) {
            // The gap between the last and the first stitch of a joined round.
            const b0 = stitches[B].anchors[0]?.stitch;
            fan(b0 === undefined ? [...top, B] : [...top, B, b0, A], flip);
          } else if (!isJoin(a) && B !== a) {
            const bottom = between(A, B, strandOf[b]);
            if (bottom) fan([...top, ...bottom.reverse()], flip);
          }
        }
        last = i;
      }
    }
    for (const s of stitches) {
      if (s.kind !== "cinch") continue;
      const ring = s.anchors.map((a) => a.stitch);
      ring.forEach((id, i) => fan([s.id, ring[(i + 1) % ring.length], id], false));
      // A spiral ends one step above where its last round began.
      const lastId = ring[ring.length - 1];
      const base = stitches[lastId].anchors[stitches[lastId].anchors.length - 1]?.stitch;
      if (base !== undefined && pattern.parts.find((p) => p.id === s.part)!.mode === "rounds-spiral") fan([lastId, ring[0], base], false);
    }
  }
}
