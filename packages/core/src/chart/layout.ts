import { cos, PI, sin, TAU } from "../math/trig.js";
import { facesAway } from "../render/camera.js";
import { uncross } from "../sim/cross.js";
import { simulate } from "../sim/simulate.js";
import type { Part, PartRow, Pattern, Stitch } from "../types.js";

/** A place on the chart. One unit is the width of a stitch, x goes to the right and y goes up. */
export type Spot = [number, number];

/** One stitch on the chart: a sign that stands on its feet, or a chain that lies along the row. */
export interface Sign {
  stitch: Stitch;
  row: number;
  /** What it is worked into, one foot for each. A chain has none. */
  feet: Spot[];
  top: Spot;
  /** Along the row in the direction of work, for chains and dots. */
  along: Spot;
  /** It crosses other stitches, or they cross it. */
  crossed?: boolean;
}

export interface Chart {
  part: Part;
  signs: Sign[];
  /** Stitches of finished pieces that the first row is worked into. */
  borrowed: { at: Spot; along: Spot }[];
  /** Where each row begins. */
  starts: { row: number; at: Spot }[];
  /** The radius of a magic ring. */
  ring?: number;
  /** The first round that is drawn as a row, because the piece no longer widens as a circle does. */
  unrolled?: number;
  /** Whether a round goes back to one further in, behind petals. It is drawn outside of what it goes behind. */
  behind?: boolean;
  /** The way from the last stitch of the circle to the rows below it, for the eye to follow. */
  link?: Spot[];
  /** In rows: whether the first row after the foundation goes from right to left. */
  leftward?: boolean;
}

/** How tall signs are. A slip stitch is a dot. */
const TALL: Record<string, number> = { slst: 0.4, sc: 1, hdc: 1.5, dc: 2.1, tr: 2.9, dtr: 3.7, esc: 1.35, ehdc: 1.85, edc: 2.5, rsc: 1 };
/** The room along the row that a chain of a loop takes at least, and its length on the paper. */
const TIGHT = 0.5, CHAIN = 0.86;
/** Room before the start of a round, for its number. */
const SLOT = 1.3;
/** Sides that are no taller than this stay around the circle. */
const SHORT = 4;
/** Pieces larger than this are not simulated to find their outline. */
const MOST = 4000;
/** Flat pieces with corners are drawn this much larger than their signs, which leaves room for turning chains and numbers. */
const AIRY = 1.25;

/** Along the row, and away from its foundation. Rounds measure along in radians, and away from the centre. */
type Place = [number, number];
/** A stitch with a foot, and the chains made just before it. */
interface Node { /** The height of what it covers, if it goes into a row further down. */ floor?: number; s: Stitch; chains: Stitch[]; feet: Place[]; want: number | undefined; at: number }

const free = (s: Stitch) => s.kind === "ch" && !s.anchors.length;

/** Lays out one part as a symbol chart, seen from the right side: rows upwards, and rounds counter-clockwise. */
export function layChart(pattern: Pattern, part: Part): Chart {
  const { legs } = uncross(pattern), { stitches } = pattern, rounds = part.mode !== "rows", motif = rounds && isMotif(pattern, part), bases = uncross(pattern).pattern.stitches;
  /** Rounds are drawn as circles for now. */
  let loop = rounds;
  // The hook moves from right to left on the side that faces it.
  const mirror = !rounds && facesAway(pattern, part) ? 1 : -1;
  const spot = ([s, v]: Place): Spot => (loop ? [v * cos(s), v * sin(s)] : [mirror * s, v]);
  /** What one unit along the row is at this height. */
  const unit = (v: number) => (loop ? 1 / Math.max(v, 0.3) : 1);
  const chart: Chart = { part, signs: [], borrowed: [], starts: [] };

  /** Tops of the stitches so far. Places of other pieces have a key that says where in the stitch they are. */
  const tops = new Map<string, Place>(), place = (id: number, v: Place) => tops.set(`${id}`, v);
  const siteKey = (a: { stitch: number; site: string }) => (stitches[a.stitch].part !== part.id || a.site === "underside" || a.site.startsWith("row-") ? `${a.stitch} ${a.site.startsWith("row-") || a.site === "underside" ? a.site : "top"}` : `${a.stitch}`);
  /** What was drawn before the sides were unrolled. */
  let circle: { signs: number; starts: number } | undefined;
  const add = (s: Stitch, row: number, top: Place, feet: Place[], along: Place) => {
    const a = spot(top), b = spot([top[0] + along[0] * unit(top[1]) * 0.05, top[1] + along[1] * 0.05]), l = length(b[0] - a[0], b[1] - a[1]);
    const sign: Sign = { stitch: s, row, top: a, feet: feet.map(spot), along: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], ...(legs.has(s.id) && { crossed: true }) };
    chart.signs.push(sign); place(s.id, top);
  };

  let before: PartRow | undefined;
  part.rows.forEach((row, index) => {
    // It only says what the next one is worked into, and is drawn with it.
    if (row.offers !== undefined) { before = row; return; }
    const made = row.stitches.filter((id) => stitches[id].counted).length;
    if (loop && before?.offers !== undefined && made <= before.offers * 1.05) { loop = false; chart.unrolled = row.number; }
    if (loop && !motif && before && index > 1 && part.rows.length - index > SHORT && sparse(row, before)) {
      loop = false;
      circle = { signs: chart.signs.length, starts: chart.starts.length };
      chart.unrolled = row.number;
      before.stitches.filter((id) => stitches[id].counted).forEach((id, i) => { place(id, [i, 0]); chart.borrowed.push({ at: spot([i, 0]), along: [-1, 0] }); });
    }
    const forward = row.direction, mine = new Set(row.stitches), all = row.stitches.map((id) => stitches[id]);
    const first = all.findIndex((s) => s.counted || !free(s)), turning = all.slice(0, Math.max(0, first)), rest = all.slice(Math.max(0, first));
    const join = rest.length && !rest[rest.length - 1].counted && rest[rest.length - 1].kind === "slst" ? rest.pop() : undefined;

    // Chains that make a ring lie on it.
    if (loop && !before && join && rest.every(free) && row.offers === undefined) {
      // Where the next round goes into the chains, and not into the ring, there is a gap for its beginning.
      const own = part.rows[index + 1]?.stitches.some((id) => stitches[id].anchors.some((a) => mine.has(a.stitch))) ? Math.min(1 + SLOT, 0.14 * rest.length * CHAIN) : 0;
      const r = Math.max(0.55, (rest.length * CHAIN + own) / TAU);
      rest.forEach((s, i) => add(s, row.number, [((i + 0.5) * (TAU - own / r)) / rest.length, r], [], [1, 0]));
      add(join, row.number, [0, r], [], [1, 0]);
      before = row;
      return;
    }

    /** A foot stands on the top of a stitch, over the middle of a chain space, or on the ring. */
    const footOf = (a: { stitch: number; site: string }, s: Stitch): Place | undefined => {
      const base = stitches[a.stitch];
      if (base.kind === "ring") return undefined;
      const at = tops.get(siteKey(a));
      if (!at) return undefined;
      if (a.site === "space" && before) {
        const line = before.stitches, k = line.indexOf(a.stitch);
        let from = k, to = k;
        while (from > 0 && free(stitches[line[from - 1]]) && stitches[line[from - 1]].counted) from--;
        while (to + 1 < line.length && free(stitches[line[to + 1]])) to++;
        const run = line.slice(from, to + 1).map((id) => tops.get(`${id}`)!), mid = run.length >> 1;
        const m = run.length % 2 ? run[mid] : [(run[mid - 1][0] + run[mid][0]) / 2, (run[mid - 1][1] + run[mid][1]) / 2] as Place;
        // Those that share the space stand side by side in it.
        const guests = all.filter((q) => q.anchors.some((b) => b.site === "space" && line.indexOf(b.stitch) >= from && line.indexOf(b.stitch) <= to));
        const j = guests.indexOf(s), step = Math.min(0.24, (0.7 * run.length * CHAIN) / Math.max(1, guests.length));
        return [m[0] + forward * (j - (guests.length - 1) / 2) * step * unit(m[1]), m[1] + 0.16];
      }
      return at;
    };

    const nodes: Node[] = [], spurs: { after: number; chains: Stitch[]; worked: Stitch[] }[] = [];
    let chains: Stitch[] = [];
    for (const s of rest) {
      if (free(s)) { chains.push(s); continue; }
      if (s.anchors.some((a) => mine.has(a.stitch))) {
        // Worked back into chains of this row, as a picot or a leaf is.
        if (chains.length) spurs.push({ after: nodes.length - 1, chains, worked: [s] });
        else spurs[spurs.length - 1]?.worked.push(s);
        chains = [];
        continue;
      }
      nodes.push({ s, chains, feet: [], want: undefined, at: 0 });
      chains = [];
    }
    const trailing = chains;

    // The first row on finished pieces draws what it finds there.
    const lost = nodes.flatMap((n) => n.s.anchors).filter((a) => stitches[a.stitch].kind !== "ring" && !tops.has(siteKey(a)));
    if (lost.length && index <= 1) {
      const keys: string[] = [];
      for (const n of nodes) for (const a of n.s.anchors) if (stitches[a.stitch].kind !== "ring" && !keys.includes(siteKey(a))) keys.push(siteKey(a));
      const r = Math.max(1, (keys.length + (loop ? SLOT : 0)) / TAU);
      keys.forEach((k, i) => {
        const at: Place = loop ? [((i + SLOT) * TAU) / (keys.length + SLOT), r] : [forward * i, 0], a = spot(at), b = spot([at[0] + forward * 0.05 * unit(at[1]), at[1]]), l = length(b[0] - a[0], b[1] - a[1]);
        tops.set(k, at);
        // Chains between the pieces belong to this part. Their other side is grey.
        const own = stitches[Number(k.split(" ")[0])];
        if (own.part === part.id && !k.includes(" ")) { add(own, part.rows[0].number, at, [], [forward, 0]); return; }
        chart.borrowed.push({ at: a, along: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] });
      });
    }

    for (const n of nodes) {
      const feet = (all: Stitch["anchors"]) => all.map((a) => footOf(a, n.s)).filter((f) => f !== undefined);
      n.feet = feet(n.s.anchors);
      const under = feet(bases[n.s.id].anchors);
      if (n.s.below && under.length) n.floor = under.reduce((t, f) => t + f[1], 0) / under.length;
      if (under.length) n.want = under.reduce((t, f) => t + f[0], 0) / under.length;
    }
    if (loop && before && index > 1 && nodes.length && !nodes.some((n) => n.s.below || n.s.anchors.some((a) => a.site === "space" || before!.stitches.includes(a.stitch)))) {
      const outside = Math.max(...chart.signs.map((q) => length(...q.top))) + 0.5;
      for (const n of nodes) n.feet = n.feet.map(([a]) => [a, outside]);
      chart.behind = true;
    }
    // The end of a round can go into its first stitches again.
    if (loop) nodes.forEach((n, i) => { const last = nodes[i - 1]?.want; if (n.want !== undefined && last !== undefined && (n.want - last) * forward < -PI) n.want += forward * TAU; });
    if (!nodes.length) {
      // A foundation chain, or chains alone.
      const from = turning.length || !before ? 0 : tops.get(`${before.stitches[before.stitches.length - 1]}`)?.[0] ?? 0;
      [...turning, ...rest].forEach((s, i) => add(s, row.number, [from + forward * i, before ? 1 : 0], [], [forward, 0]));
      if (all.length) chart.starts.push({ row: row.number, at: spot([from - forward, before ? 1 : 0]) });
      before = row;
      return;
    }

    const spurRoom = (i: number) => spurs.filter((p) => p.after === i).reduce((w, p) => w + (p.worked.length > 1 ? 0.6 + Math.max(...p.worked.map((s) => TALL[s.kind] ?? 1)) : 0.35), 0);
    /** From one stitch to the next, and to the first one from the start of the row. */
    const together = (a: Node, b: Node) => a.s.anchors.length === 1 && b.s.anchors.length === 1 && b.feet.length > 0 && (a.s.anchors[0].stitch === b.s.anchors[0].stitch || (a.s.anchors[0].site === "space" && b.s.anchors[0].site === "space"));
    /** Tall stitches that share a place fan out, and need less room. */
    const gaps = nodes.map((n, i) => (!i ? 0 : !n.chains.length && together(nodes[i - 1], n) ? ((TALL[n.s.kind] ?? 1) > 1 && (TALL[nodes[i - 1].s.kind] ?? 1) > 1 ? 0.62 : 0.8) : 0.88) + TIGHT * n.chains.length + (i ? spurRoom(i - 1) : 0));
    /** A leaf or picot that the row begins with stands before the first stitch, and what comes before it further out. */
    const lead = spurs.some((p) => p.after < 0) ? spurRoom(-1) + 0.4 + CHAIN * nodes[0].chains.length : 0;
    const closing = 1 + lead + TIGHT * trailing.length + spurRoom(nodes.length - 1) + (turning.length ? 0.9 : 0) + (loop ? SLOT : 0);
    const need = gaps.reduce((a, b) => a + b, 0) + closing;
    const ringed = nodes.some((n) => !n.feet.length);
    // Raised stitches reach down to a post, and end level with the others.
    const raised = (s: Stitch) => s.lap !== undefined || s.below !== undefined || s.anchors[0].site.endsWith("-post"), level = Math.max(...nodes.filter((n) => !raised(n.s)).map((n) => TALL[n.s.kind] ?? 1));
    const height = (n: Node) => (raised(n.s) && level > 0 ? level : TALL[n.s.kind] ?? 1);
    const inner = ringed ? ringRadius(chart, need) : 0;
    if (ringed) nodes.forEach((n, i) => {
      // Around a ring, everything is spread evenly.
      const share = nodes.map((q, k) => (k ? 1 : 0) + CHAIN * q.chains.length), total = share.reduce((a, b) => a + b, 0) + 1 + CHAIN * trailing.length + (motif ? 0 : 0.9);
      n.want = (share.slice(0, i + 1).reduce((a, b) => a + b, 0) * TAU) / total;
    });
    const base = (n: Node) => (n.floor !== undefined ? n.floor : n.feet.length ? n.feet.reduce((t, f) => t + f[1], 0) / n.feet.length : inner);

    let lift = 0;
    for (let k = 0; k < 400; k++) {
      const low = Math.min(...nodes.map((n) => base(n) + height(n))) + lift;
      if (!loop || low * TAU >= need) break;
      lift += 0.1;
    }
    const topOf = (n: Node) => base(n) + height(n) + lift, tightest = Math.min(...nodes.map(topOf)), u = unit(tightest);
    const wants = nodes.map((n) => forward * n.want!);
    // More stitches than fit over the row before stand closer together, as far as they can be told apart.
    const wide = Math.max(...wants) - Math.min(...wants) + 2, asked = gaps.reduce((a, b) => a + b, 0), squeeze = loop || asked <= wide ? 1 : Math.max(0.62, wide / asked);
    // One that has its base to itself stays over it, and those that share one make way.
    const alone = nodes.map((n, i) => (n.feet.length && ![nodes[i - 1], nodes[i + 1]].some((q) => q && together(q, n)) ? 8 : 1));
    let at = spread(wants, gaps.map((g) => g * u * squeeze), alone);
    // A round must not run into its own beginning.
    const room = TAU - closing * u;
    if (loop && at[at.length - 1] - at[0] > room) {
      const from = at[0], k = (room - 1e-6) / (at[at.length - 1] - at[0]);
      at = at.map((v) => from + (v - from) * k);
    }
    nodes.forEach((n, i) => { n.at = forward * at[i]; });

    nodes.forEach((n, i) => {
      const top: Place = [n.at, topOf(n)];
      const feet = n.feet.length ? n.feet : [[n.at, inner] as Place];
      if (i === 0 && turning.length) {
        // A turning chain stands at the edge, beside the first stitch.
        const foot = feet[0], side = -forward * 0.95, edge = (Math.min(foot[0] * forward, top[0] * forward) - lead * unit(top[1])) * forward;
        // More chains than the stitch is tall go on along the row, as those that stand for a stitch and a space do.
        if (turning.length * CHAIN > top[1] - foot[1] + 1) arc(turning, [edge + 2.2 * side * unit(foot[1]), foot[1]], [edge + 0.55 * side * unit(top[1]), top[1]], row.number);
        else turning.forEach((s, j) => {
          const t = (j + 0.5) / turning.length, v = foot[1] + t * (top[1] - foot[1]);
          // In a round it leans as much as the stitch does.
          add(s, row.number, [(loop ? foot[0] + t * (top[0] - foot[0]) - forward * lead * unit(top[1]) : edge) + side * unit(v), v], [], [0, 1]);
        });
      }
      if (n.chains.length) {
        const prev = nodes[i - 1];
        const a: Place = prev ? [prev.at + forward * 0.5 * unit(topOf(prev)), topOf(prev)] : [n.at - forward * (0.5 + CHAIN * n.chains.length) * unit(top[1]), top[1]];
        arc(n.chains, a, [n.at - forward * 0.5 * unit(top[1]), top[1]], row.number);
      }
      add(n.s, row.number, top, feet, [forward, 0]);
      for (const p of spurs) if (p.after === i) spur(p.chains, p.worked, top, row.number);
    });
    for (const p of spurs) if (p.after < 0) spur(p.chains, p.worked, [nodes[0].at - forward * lead * unit(topOf(nodes[0])), topOf(nodes[0])], row.number);
    if (trailing.length) {
      const last = nodes[nodes.length - 1], a: Place = [last.at + forward * 0.5 * unit(topOf(last)), topOf(last)];
      arc(trailing, a, loop ? [nodes[0].at + TAU - (0.5 + lead + (turning.length ? 0.9 : 0)) * unit(topOf(nodes[0])), topOf(nodes[0])] : [a[0] + forward * CHAIN * trailing.length, a[1]], row.number);
    }
    if (join) {
      const f = nodes[0];
      add(join, row.number, loop ? [f.at, topOf(f) + 0.06] : [nodes[nodes.length - 1].at + 0.6 + CHAIN * trailing.length, topOf(nodes[nodes.length - 1])], [], [1, 0]);
    }
    const f = nodes[0], v = (base(f) + topOf(f)) / 2;
    // The number stands clear of the legs of a decrease that the row begins with.
    const out = loop ? (f.feet.length ? (f.at + f.feet[0][0]) / 2 : f.at) - forward * lead * unit(topOf(f)) : f.feet.reduce((x, p) => (forward > 0 ? Math.min(x, p[0]) : Math.max(x, p[0])), f.at);
    chart.starts.push({ row: row.number, at: spot([out - forward * (1.15 + (loop ? 0 : lead) + (!turning.length ? 0 : turning.length * CHAIN > topOf(f) - base(f) + 1 ? 2.2 : 0.8)) * unit(v), v]) });
    before = row;
  });

  function arc(run: Stitch[], a: Place, b: Place, row: number): void {
    const mean = (a[1] + b[1]) / 2, wide = Math.abs(b[0] - a[0]) / unit(mean), long = run.length * CHAIN, way = b[0] >= a[0] ? 1 : -1;
    // Chains with less room than they are long rise in a bow.
    const rise = long > wide + 0.05 ? Math.sqrt((3 * Math.max(wide, 0.4) * (long - wide)) / 8) : 0;
    const at = (t: number): Place => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 4 * rise * t * (1 - t)];
    // Even steps along the bow, and not along the row.
    const N = 40, far = [0];
    for (let i = 1; i <= N; i++) { const p = at((i - 1) / N), q = at(i / N); far.push(far[i - 1] + length((q[0] - p[0]) / unit(mean), q[1] - p[1])); }
    run.forEach((s, j) => {
      const goal = (far[N] * (j + 0.5)) / run.length;
      let i = 1;
      while (i < N && far[i] < goal) i++;
      const t = (i - (far[i] - goal) / Math.max(far[i] - far[i - 1], 1e-9)) / N;
      add(s, row, at(t), [], [way * Math.max(wide, 0.01), (b[1] - a[1]) + 4 * rise * (1 - 2 * t)]);
    });
  }

  /** Chains that stand up from a stitch: a ring of them for a picot, and a straight line with stitches beside it for a leaf. */
  function spur(run: Stitch[], worked: Stitch[], from: Place, row: number): void {
    const u = unit(from[1]), way = part.rows.find((r) => r.number === row)!.direction;
    const into = run.findIndex((s) => worked[0].anchors[0].stitch === s.id);
    if (worked.length === 1 && worked[0].kind === "slst") {
      const stem = run.slice(0, into), ring = run.slice(into), r = Math.max(0.42, ((ring.length + 0.6) * CHAIN) / TAU);
      stem.forEach((s, j) => add(s, row, [from[0], from[1] + 0.5 + j * CHAIN], [], [0, 1]));
      const v = from[1] + 0.2 + stem.length * CHAIN;
      ring.forEach((s, j) => { const a = ((j + 0.8) * TAU) / (ring.length + 0.6); add(s, row, [from[0] - way * r * sin(a) * u, v + r - r * cos(a)], [], [-way * cos(a), sin(a)]); });
      add(worked[0], row, [from[0], v], [], [way, 0]);
      return;
    }
    run.forEach((s, j) => add(s, row, [from[0], from[1] + 0.6 + j], [], [0, 1]));
    for (const s of worked) {
      const foot = tops.get(`${s.anchors[0].stitch}`) ?? from;
      add(s, row, [foot[0] + way * (0.3 + (TALL[s.kind] ?? 1)) * u, foot[1]], s.anchors.map((a) => { const f = tops.get(`${a.stitch}`) ?? from; return [f[0] + way * 0.2 * u, f[1]]; }), [0, -1]);
    }
  }

  /** Whether a round leaves much of its circle empty. */
  function sparse(row: PartRow, last: PartRow): boolean {
    const line = row.stitches.map((id) => stitches[id]).filter((s) => s.counted), worked = line.filter((s) => !free(s));
    // A round behind petals goes back to an earlier one, and starts no sides. Nor does one around petals or leaves, which are flat.
    if (chart.behind || !worked.some((s) => s.anchors.some((a) => last.stitches.includes(a.stitch)))) return false;
    if (last.stitches.some((id) => stitches[id].kind !== "slst" && stitches[id].anchors.some((a) => last.stitches.includes(a.stitch)))) return false;
    const r = Math.max(...last.stitches.map((id) => tops.get(`${id}`)![1])) + worked.reduce((t, s) => t + (TALL[s.kind] ?? 1), 0) / Math.max(1, worked.length);
    return line.length + SLOT < 0.72 * TAU * r;
  }

  if (circle) {
    // The sides go under the circle.
    const { signs, starts } = circle, round = chart.signs.slice(0, signs), side = chart.signs.slice(signs);
    const lowest = Math.min(...round.map((s) => s.top[1])) - 1.4, highest = Math.max(...side.map((s) => s.top[1])), xs = side.map((s) => s.top[0]), x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const move = (p: Spot): Spot => [p[0] - x, p[1] + lowest - highest];
    for (const s of side) { s.top = move(s.top); s.feet = s.feet.map(move); }
    for (const s of chart.starts.slice(starts)) s.at = move(s.at);
    for (const b of chart.borrowed.slice(-part.rows[part.rows.findIndex((r) => r.number === chart.unrolled) - 1].stitches.filter((id) => stitches[id].counted).length)) b.at = move(b.at);
    // It leaves the circle where the round ends, and comes in where the number of the next one stands.
    const last = round.filter((s) => s.stitch.counted).pop()!.top, r = length(...last), from: Spot = [last[0] * (1 + 0.8 / r), last[1] * (1 + 0.8 / r)], start = chart.starts[starts].at, to: Spot = [start[0] + 1.3, start[1]];
    const bend: Spot = [Math.max(from[0], to[0], r) + 2.2, (from[1] + to[1]) / 2];
    chart.link = Array.from({ length: 33 }, (_, i): Spot => { const t = i / 32, u = 1 - t; return [u * u * from[0] + 2 * u * t * bend[0] + t * t * to[0], u * u * from[1] + 2 * u * t * bend[1] + t * t * to[1]]; });
  }
  if (motif && !chart.behind) settle(chart, pattern);
  if (rounds) clear(chart);
  if (!rounds) chart.leftward = mirror * (part.rows[1] ?? part.rows[0]).direction < 0;
  return chart;
}

function ringRadius(chart: Chart, need: number): number {
  if (chart.signs.length) return length(...chart.signs[0].top) + 0.35;
  chart.ring = Math.min(0.45, 0.2 + need * 0.012);
  return chart.ring;
}

const length = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** Places as near to where they want to be as the gaps between them allow, in the least-squares sense. */
export function spread(want: number[], gaps: number[], weight?: number[]): number[] {
  const offset: number[] = [];
  gaps.forEach((g, i) => offset.push(i ? offset[i - 1] + g : 0));
  const pools: { mean: number; n: number; w: number }[] = [];
  want.forEach((w, i) => {
    let pool = { mean: w - offset[i], n: 1, w: weight?.[i] ?? 1 };
    while (pools.length && pools[pools.length - 1].mean > pool.mean) {
      const p = pools.pop()!;
      pool = { mean: (p.mean * p.w + pool.mean * pool.w) / (p.w + pool.w), n: p.n + pool.n, w: p.w + pool.w };
    }
    pools.push(pool);
  });
  return pools.flatMap((p) => new Array<number>(p.n).fill(p.mean)).map((v, i) => v + offset[i]);
}

/**
 * Whether the piece is a flat one with corners or lace, such as a granny square. Those are drawn in
 * the outline they have. Balls and tubes have none on paper, and a solid disc is round.
 */
function isMotif(pattern: Pattern, part: Part): boolean {
  const { stitches } = pattern, rows = part.rows.filter((r) => r.stitches.length);
  if (rows.length < 3 || rows[0].offers !== undefined || rows.reduce((n, r) => n + r.stitches.length, 0) > MOST) return false;
  if (!rows.slice(1).some((r) => r.stitches.some((id) => stitches[id].counted && free(stitches[id])))) return false;
  let radius = 0.5;
  return rows.every((r, i) => {
    const line = r.stitches.map((id) => stitches[id]).filter((s) => s.counted);
    if (i === 0 && line.every(free)) { radius = Math.max(0.5, line.length / TAU); return true; }
    const worked = line.filter((s) => !free(s));
    radius += worked.reduce((t, s) => t + (TALL[s.kind] ?? 1), 0) / Math.max(1, worked.length);
    const ratio = line.length / (TAU * radius);
    return ratio > 0.6 && ratio < 1.7;
  });
}

/** Moves the signs to where the stitches lie when the piece is laid on a table. */
function settle(chart: Chart, pattern: Pattern): void {
  const { part } = chart, own = pattern.stitches.filter((s) => s.part === part.id), index = new Map(own.map((s, i) => [s.id, i]));
  const at = (id: number) => index.get(id)!;
  const alone: Pattern = {
    ...pattern, cues: [{ type: "lay", parts: [part.id], line: 0 }],
    stitches: own.map((s, i) => ({ ...s, id: i, anchors: s.anchors.map((a) => ({ ...a, stitch: at(a.stitch) })) })),
    parts: [{ ...part, strands: [0], labels: {}, rows: part.rows.map((r) => ({ ...r, stitches: r.stitches.map(at) })) }],
    strands: [{ part: part.id, stitches: pattern.strands[part.strands[0]].stitches.map(at) }],
  };
  const sim = simulate(alone);
  if (!sim.converged) return;
  const mm = pattern.contexts[0].stitchMm, x = sim.positions;
  let flat = own.map((_, i): Spot => [x[3 * i] / mm, x[3 * i + 2] / mm]);
  // Rounds run counter-clockwise on the right side.
  const last = part.rows[part.rows.length - 1].stitches.filter((id) => pattern.stitches[id].counted).map(at), middle = mean(last.map((i) => flat[i]));
  flat = flat.map(([a, b]) => [a - middle[0], b - middle[1]]);
  const area = last.reduce((t, i, k) => { const p = flat[i], q = flat[last[(k + 1) % last.length]]; return t + p[0] * q[1] - p[1] * q[0]; }, 0);
  if (area * part.rows[part.rows.length - 1].direction < 0) flat = flat.map(([a, b]) => [a, -b]);
  // Sides lie level where there are any.
  let best = Infinity, turn = 0;
  for (let k = 0; k < 90; k++) {
    const a = (k * PI) / 180, c = cos(a), s = sin(a), xs = last.map((i) => flat[i][0] * c - flat[i][1] * s), ys = last.map((i) => flat[i][0] * s + flat[i][1] * c);
    const size = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    if (size < best * 0.999) { best = size; turn = a; }
  }
  const spin = (p: Spot, a: number): Spot => [p[0] * cos(a) - p[1] * sin(a), p[0] * sin(a) + p[1] * cos(a)];
  flat = flat.map((p) => spin(p, turn));
  const start = flat[last[0]], quarter = Math.abs(start[0]) >= Math.abs(start[1]) ? (start[0] > 0 ? 0 : 2) : start[1] > 0 ? 3 : 1;
  flat = flat.map((p) => spin(p, (quarter * PI) / 2));

  const kept = chart.signs.map((q) => ({ top: q.top, feet: q.feet, along: q.along })), numbers = chart.starts.map((q) => q.at);
  // The signs keep their size, so a piece drawn larger has more room between them. It grows until the
  // chains and numbers where rounds begin stand clear.
  let scale = AIRY, most = -1;
  for (let airy = AIRY; airy < 2.3; airy *= 1.12) {
    const room = drawAt(chart, pattern, (id) => { const p = flat[at(id)]; return [p[0] * airy, p[1] * airy]; });
    if (room > most + 0.02) { most = room; scale = airy; }
    if (room > 0.45) break;
  }
  drawAt(chart, pattern, (id) => { const p = flat[at(id)]; return [p[0] * scale, p[1] * scale]; });
  // Lace that crumples on the table has stitches out of order there, and reads better as circles.
  if (!inOrder(chart)) {
    chart.signs.forEach((q, i) => Object.assign(q, kept[i]));
    chart.starts.forEach((q, i) => { q.at = numbers[i]; });
  }
}

/** How far a number stands from the signs around it. */
const CLEAR = 0.75;

/** Moves the numbers that stand on a sign to the nearest clear place, in or out from the middle. */
function clear(chart: Chart): void {
  const lines = chart.signs.flatMap((q) => (q.feet.length ? q.feet : [[q.top[0] + q.along[0] * 0.3, q.top[1] + q.along[1] * 0.3] as Spot, [q.top[0] - q.along[0] * 0.3, q.top[1] - q.along[1] * 0.3] as Spot]).map((f): [Spot, Spot] => [q.top, f]));
  const room = (p: Spot) => lines.reduce((m, [a, b]) => {
    const x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
    return Math.min(m, length(a[0] + x * t - p[0], a[1] + y * t - p[1]));
  }, Infinity);
  for (const start of chart.starts) {
    const p = start.at, r = length(...p);
    let best = room(p);
    if (best > CLEAR || !r) continue;
    for (let k = 1; k <= 15 && best <= CLEAR; k++) for (const step of [0.2 * k, -0.2 * k]) for (const aside of [0, -0.3]) {
      const at: Spot = [p[0] + (p[0] * step - p[1] * aside) / r, p[1] + (p[1] * step + p[0] * aside) / r], here = r + step > 0.3 ? room(at) : 0;
      if (here > best) { best = here; start.at = at; }
    }
  }
}

/** Whether each round goes once around the middle from its number, without a step back. */
function inOrder(chart: Chart): boolean {
  return chart.part.rows.slice(1).every((row) => {
    const start = chart.starts.find((q) => q.row === row.number)?.at, mine = new Set(row.stitches);
    const line = chart.signs.filter((q) => mine.has(q.stitch.id) && q.stitch.counted && q.feet.length && !q.stitch.anchors.some((a) => mine.has(a.stitch))).sort((a, b) => a.stitch.id - b.stitch.id);
    if (!start) return true;
    let last = -1;
    return line.every((q) => {
      const x = (q.top[0] + q.feet[0][0]) / 2, y = (q.top[1] + q.feet[0][1]) / 2, across = (start[0] * y - start[1] * x) * row.direction, on = start[0] * x + start[1] * y, all = Math.abs(across) + Math.abs(on);
      // Grows with the angle from the number, from 0 to 4.
      const way = across >= 0 ? 1 - on / all : 3 + on / all, ahead = way > last;
      last = way;
      return ahead;
    });
  });
}

/** Puts the signs of a motif to their places, and tells how much room there is where rounds begin. */
function drawAt(chart: Chart, pattern: Pattern, place: (id: number) => Spot): number {
  const { part } = chart, signs = new Map(chart.signs.map((s) => [s.stitch.id, s])), { stitches } = pattern;
  const core = mean(chart.signs.filter((s) => s.row === part.rows[0].number).map((s) => place(s.stitch.id)));
  const lead = part.rows.flatMap((r) => r.stitches);
  lead.forEach((id, k) => {
    const sign = signs.get(id)!, s = stitches[id];
    if (!s.counted) return;
    sign.top = place(id);
    const p = lead[k - 1], n = lead[k + 1], a = p !== undefined && stitches[p].counted ? place(p) : sign.top, b = n !== undefined && stitches[n].counted ? place(n) : sign.top;
    const l = length(b[0] - a[0], b[1] - a[1]);
    if (l > 1e-6) sign.along = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
  for (const row of part.rows.slice(1)) {
    const mine = row.stitches.map((id) => signs.get(id)!), before = part.rows[part.rows.indexOf(row) - 1].stitches;
    for (const sign of mine) {
      const s = sign.stitch;
      if (!s.anchors.length || !s.counted) continue;
      sign.feet = s.anchors.map((a): Spot => {
        const base = stitches[a.stitch];
        if (base.kind === "ring") { const l = length(sign.top[0] - core[0], sign.top[1] - core[1]) || 1, r = (length(chart.signs[0].top[0] - core[0], chart.signs[0].top[1] - core[1]) || 0.3) + 0.3; return [core[0] + ((sign.top[0] - core[0]) * r) / l, core[1] + ((sign.top[1] - core[1]) * r) / l]; }
        if (a.site !== "space") return place(a.stitch);
        const k = before.indexOf(a.stitch);
        let from = k, to = k;
        while (from > 0 && free(stitches[before[from - 1]]) && stitches[before[from - 1]].counted) from--;
        while (to + 1 < before.length && free(stitches[before[to + 1]])) to++;
        const run = before.slice(from, to + 1), m = mean(run.map(place)), guests = mine.filter((q) => q.stitch.anchors.some((b) => b.site === "space" && run.includes(b.stitch)));
        const p = place(run[0]), q = place(run[run.length - 1]), j = guests.indexOf(sign) - (guests.length - 1) / 2, step = Math.min(0.24, (0.7 * run.length) / guests.length);
        const l = length(q[0] - p[0], q[1] - p[1]), along: Spot = l > 1e-6 ? [(q[0] - p[0]) / l, (q[1] - p[1]) / l] : signs.get(run[0])!.along;
        const out = length(m[0], m[1]) || 1;
        return [m[0] + along[0] * j * step + (0.16 * m[0]) / out, m[1] + along[1] * j * step + (0.16 * m[1]) / out];
      });
    }
  }
  const others = chart.signs.filter((q) => q.stitch.counted);
  const room = (p: Spot) => Math.min(...others.map((q) => { const f = q.feet[0] ?? ([q.top[0] + q.along[0] * 0.3, q.top[1] + q.along[1] * 0.3] as Spot); return Math.min(...[...(q.feet.length ? [] : [-1]), 0, 0.25, 0.5, 0.75, 1].map((t) => length(q.top[0] + (f[0] - q.top[0]) * t - p[0], q.top[1] + (f[1] - q.top[1]) * t - p[1]))); }));
  for (const row of part.rows.slice(1)) {
    const mine = row.stitches.map((id) => signs.get(id)!);
    // Turning chains and joins stand beside the first stitch.
    const f = mine.find((q) => q.stitch.counted && q.feet.length);
    if (!f) continue;
    const foot = f.feet[0], up: Spot = [f.top[0] - foot[0], f.top[1] - foot[1]], tall = length(...up) || 1, side = (0.5 * row.direction) / tall, back: Spot = [up[1] * side, -up[0] * side];
    const turning = mine.filter((q) => !q.stitch.counted && free(q.stitch));
    // They look for the clearest spot beside it, near the usual one.
    let shift: Spot = [1, 0], clear = -Infinity;
    const beside = (j: number, [out, rise]: Spot): Spot => { const t = (j + 0.5) / turning.length + rise / tall; return [foot[0] + back[0] * out + up[0] * t, foot[1] + back[1] * out + up[1] * t]; };
    for (const out of [1, 1.2, 1.4]) for (const rise of [0, 0.15, 0.3, 0.45, 0.6]) {
      const v = Math.min(0.55, ...turning.map((_, j) => room(beside(j, [out, rise])))) - 0.06 * (out - 1) - 0.06 * rise;
      if (v > clear) { clear = v; shift = [out, rise]; }
    }
    turning.forEach((q, j) => { q.top = beside(j, shift); q.along = [up[0] / tall, up[1] / tall]; });
    const join = mine[mine.length - 1];
    if (!join.stitch.counted && join.stitch.kind === "slst") { join.top = [f.top[0] + (0.06 * up[0]) / tall, f.top[1] + (0.06 * up[1]) / tall]; join.feet = []; }
    const at = chart.starts.find((q) => q.row === row.number);
    if (at) at.at = [foot[0] + up[0] / 2 + back[0] * (turning.length ? 1.75 : 1.3), foot[1] + up[1] / 2 + back[1] * (turning.length ? 1.75 : 1.3)];
  }
  const joined = chart.signs.find((q) => q.row === part.rows[0].number && !q.stitch.counted);
  if (joined) { const f = signs.get(part.rows[0].stitches[0])!; joined.top = [f.top[0] - f.along[0] * 0.5, f.top[1] - f.along[1] * 0.5]; joined.feet = []; }
  const begun = chart.signs.filter((q) => !q.stitch.counted && free(q.stitch));
  return Math.min(...begun.map((q) => room(q.top)), ...chart.starts.filter((q) => q.row !== part.rows[0].number).map((q) => room(q.at)));
}

function mean(all: Spot[]): Spot {
  return [all.reduce((t, p) => t + p[0], 0) / Math.max(1, all.length), all.reduce((t, p) => t + p[1], 0) / Math.max(1, all.length)];
}
