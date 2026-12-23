import { describe, expect, it } from "vitest";
import { chartOp, compile, layChart, type Chart, type Pattern, type Sign } from "@skein/core";
import { HEAD, names, read, rows } from "./util.js";

type Spot = [number, number];
const far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const real = (p: Pattern, id: number) => !["ring", "cinch"].includes(p.stitches[id].kind);

/**
 * Reads a chart back the way a person does, from where the signs stand and nothing else: each row from its
 * number onwards, and under each foot the sign that is nearest. What comes out must be the stitch graph.
 */
function readBack(p: Pattern, chart: Chart): void {
  const { part } = chart, at = new Map(chart.signs.map((s) => [s.stitch.id, s]));
  const drawn = part.rows.flatMap((r) => r.stitches).filter((id) => real(p, id));
  expect(chart.signs.map((s) => s.stitch.id).sort((a, b) => a - b), "one sign for each stitch").toEqual(drawn);
  part.rows.forEach((row, i) => {
    if (row.offers !== undefined) return;
    const where = `${part.id}.R${row.number}`, line = row.stitches.filter((id) => real(p, id) && p.stitches[id].counted).map((id) => at.get(id)!);
    const grown = line.filter((s) => s.feet.length && !s.stitch.anchors.some((a) => row.stitches.includes(a.stitch)));
    // Order of work.
    const start = chart.starts.find((s) => s.row === row.number)?.at;
    const round = part.mode !== "rows" && !(chart.unrolled !== undefined && row.number >= chart.unrolled);
    if (start && grown.length) {
      if (round) {
        const turn = (q: Spot) => { const a = row.direction * (Math.atan2(q[1], q[0]) - Math.atan2(start[1], start[0])); return a < 0 ? a + 2 * Math.PI : a; };
        // The number stands halfway up the round.
        const halfway = (s: Sign): Spot => [(s.top[0] + s.feet[0][0]) / 2, (s.top[1] + s.feet[0][1]) / 2];
        // A round can go on into the stitch it began in, which is then behind the number.
        const begun = new Set(grown.slice(0, grown.length >> 1).flatMap((s) => s.stitch.anchors.filter((a) => a.site !== "space").map((a) => a.stitch)));
        let end = grown.length;
        while (end > grown.length >> 1 && grown[end - 1].stitch.anchors.some((a) => begun.has(a.stitch))) end--;
        // A long stem crosses its neighbours, so there the tops count.
        const order = (a: Sign, b: Sign) => (a.stitch.below || b.stitch.below ? turn(b.top) > turn(a.top) : turn(halfway(b)) > turn(halfway(a)));
        expect(grown.slice(0, end).every((s, k, all) => !k || order(all[k - 1], s)), `${where} goes counter-clockwise from its number`).toBe(true);
      } else {
        const way = Math.sign(grown[0].top[0] - start[0]);
        expect(way, `${where} begins at the right edge`).toBe(part.mode === "rows" ? ((i % 2 === 1) === chart.leftward ? -1 : 1) : -row.direction);
        expect(grown.map((s) => s.top[0] * way).every((v, k, all) => !k || v > all[k - 1]), `${where} goes on from its number`).toBe(true);
      }
    }
    // Signs can be told apart.
    grown.forEach((s, k) => { if (k) expect(far(s.top, grown[k - 1].top), `${where}[${k}]`).toBeGreaterThan(0.4); });
    // What each is worked into.
    const under = i ? part.rows[i - 1].stitches.filter((id) => real(p, id) && p.stitches[id].counted && at.has(id)).map((id) => at.get(id)!) : [];
    const pieces = part.rows[i - 1]?.offers !== undefined || chart.unrolled === row.number;
    for (const s of grown) s.stitch.anchors.forEach((a, k) => {
      if (s.stitch.below) {
        // The foot of a long stem stands on the row it goes down to, and the top over what it covers.
        const row = part.rows.find((r) => r.number === p.stitches[a.stitch].row)!.stitches.filter((id) => at.has(id) && p.stitches[id].counted).map((id) => at.get(id)!);
        expect(row.reduce((m, q) => (far(q.top, s.feet[k]) < far(m.top, s.feet[k]) ? q : m)).stitch.id, `${where}, a stitch into a row below`).toBe(a.stitch);
        expect(far(at.get(s.stitch.below[k])!.top, s.top), `${where}, the stitch it covers`).toBeLessThan(Math.min(...under.map((q) => far(q.top, s.top))) + 0.05);
        return;
      }
      if (p.stitches[a.stitch].kind === "ring" || pieces || !part.rows[i - 1]?.stitches.includes(a.stitch)) return;
      const foot = s.feet[k], near = under.reduce((m, q) => (far(q.top, foot) < far(m.top, foot) ? q : m));
      if (a.site === "space") expect(near.stitch.kind, `${where} into a space`).toBe("ch");
      else expect(near.stitch.id, `${where}, stitch ${s.stitch.indexInRow}`).toBe(a.stitch);
    });
    // Those around it are ahead of it.
    if (round) grown.forEach((s) => expect(Math.hypot(...s.top), where).toBeGreaterThan(Math.min(...s.feet.map((f) => Math.hypot(...f)))));
  });
}

const all = (p: Pattern) => p.parts.map((q) => layChart(p, q));
const ROWS: Record<string, [string, ...string[]]> = {
  "increases and decreases": ["rows", "R0: ch 11", "R1: skip 1, sc 10", "R2: tch 1, inc x2, sc 6, inc x2", "R3: tch 1, dec x7", "R4: tch 3 as dc, dc2tog x3"],
  cables: ["rows", "R0: ch 13", "R1: skip 1, sc 12", "R2: tch 2, dc 12", "R3: tch 1, sc 12", "R4: tch 2, dc 3, skip 3, fptr 3, fptr 3 in skipped, dc 3", "R5: tch 1, sc 12"],
  "chain loops and shells": ["rows", "R0: ch 26", "R1: skip 1, sc 25", "R2: tch 1, sc, [ch 5, skip 3, sc] x6", "R3: tch 5, [sc in sp, ch 5] x5, sc in sp, ch 2, dc in next", "R4: tch 1, sc, [skip 1, (dc 5) in sp, sc in next] x6"],
  "clusters and loops": ["rows", "R0: ch 13", "R1: skip 1, sc 12", "R2: tch 1, blo sc 3, flo sc 3, bobble, puff, dc3tog in next, popcorn, sc 2", "R3: tch 1, sc 4, ch 3, slst in ch 3, sc 8"],
  "a corner in lace": ["rounds joined", "R0: ch 6, join", "R1: tch 3 as dc, dc 15 in ring, join", "R2: tch 1, [sc, ch 5, skip 1] x8, join", "R3: tch 1, [skip 1, (sc, hdc, dc 3, hdc, sc) in sp] x8, join"],
  spikes: ["rows", "R0: ch 14", "R1: skip 1, sc 13", "R2-R4: tch 1, sc 13", "R5: tch 1, sc, [sc in below 1, sc in below 2, sc in below 3, sc] x3"],
  "mosaic crochet": ["rows", "R0: ch 10", "R1: skip 1, sc 9", "R2: tch 1, sc 9", "R3: tch 1, sc, [ch 1, skip 1, sc 3] x2", "R4: tch 1, [sc 3, ch 1, skip 1] x2, sc", "R5: tch 1, sc, [flo dc in below 2, sc 3] x2"],
  "extended stitches with a crab edge": ["rows", "R0: ch 10", "R1: skip 1, esc 9", "R2: tch 2, ehdc 9", "R3: tch 3, edc 9", "R4: tch 1, rsc 9"],
  "a round of crab stitch": ["rounds joined", "R0: ch 4, join", "R1: tch 1, (sc 8) in ring, join", "R2: tch 1, inc x8, join", "R3: tch 1, rsc 16, join"],
  "lace with a crab edge": ["rounds joined", "R0: ch 5, join", "R1: tch 3 as dc, (dc 11) in ring, join", "R2: tch 1, [sc, ch 3, skip 1] x6, join", "R3: tch 1, [skip 1, (sc, hdc, dc, hdc, sc) in sp] x6, join", "R4: tch 1, rsc 30, join"],
  "a cone": ["rounds spiral", "R1: mr 6", "R2: sc 6", "R3: inc x6", "R4-R8: sc 12"],
};

describe("symbol charts", () => {
  it.each(names("examples"))("read back as the stitches of %s", (name) => { const p = compile(read(`examples/${name}.skein`)).pattern!; for (const c of all(p)) readBack(p, c); });
  it.each(Object.keys(ROWS))("read back as %s", (name) => { const p = rows(...ROWS[name]); for (const c of all(p)) readBack(p, c); });

  it("have room for their numbers", () => {
    const points = (d: string) => [...d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m): Spot => [Number(m[1]), Number(m[2])]);
    const crowded: string[] = [];
    for (const [name, [mode, ...lines]] of [...Object.entries(ROWS), ...names("examples").map((n): [string, [string]] => [n, [""]])]) {
      const source = mode ? `${HEAD}part p (${mode}):\n${lines.join("\n")}\n` : read(`examples/${name}.skein`);
      for (const { svg } of chartOp(source).charts) {
        const signs = [...svg.matchAll(/<g data-stitch="\d+">(.*?)<\/g>/g)].flatMap((g) => [...g[1].matchAll(/ d="([^"]*)"/g)].flatMap((m) => { const p = points(m[1]); return p.flatMap((q, i): Spot[] => (i ? [0, 0.25, 0.5, 0.75].map((t) => [q[0] + (p[i - 1][0] - q[0]) * t, q[1] + (p[i - 1][1] - q[1]) * t]) : [q])); }));
        for (const m of svg.matchAll(/data-row="(\d+)" d="([^"]*)"/g)) {
          const near = points(m[2]).reduce((n, q) => signs.reduce((k, s) => Math.min(k, far(q, s)), n), Infinity);
          if (near < 2.5) crowded.push(`${name} ${m[1]}: ${near.toFixed(1)}`);
        }
      }
    }
    expect(crowded).toEqual([]);
  });
  it("begin with a row from right to left, and turn after it", () => {
    const p = rows("rows", "R0: ch 6", "R1: skip 1, sc 5", "R2: tch 1, sc 5"), [c] = all(p), x = (row: number) => c.signs.filter((s) => s.row === row && s.stitch.counted).map((s) => s.top[0]);
    expect(c.leftward).toBe(true);
    // The foundation is made toward the side where row 1 begins.
    expect(x(0)[0]).toBeLessThan(x(0)[5]);
    expect(x(1)[0]).toBeGreaterThan(x(1)[4]);
    expect(x(2)[0]).toBeLessThan(x(2)[4]);
    // The skipped chain and the turning chain stand at the edge where the row begins.
    expect(Math.max(...x(0))).toBeGreaterThan(Math.max(...x(1)));
    expect(c.signs.find((s) => s.row === 2 && !s.stitch.counted)!.top[0]).toBeLessThan(Math.min(...x(2)));
  });
  it("draw a granny square as a square, and a ball as a circle with its sides unrolled", () => {
    const at = (name: string) => { const p = compile(read(`examples/${name}.skein`)).pattern!; return all(p)[0]; };
    const square = at("granny"), last = square.signs.filter((s) => s.row === 3 && s.stitch.kind === "dc").map((s) => s.top);
    // Most tops of a square lie on four straight lines, level and upright.
    const edge = Math.max(...last.map((q) => Math.abs(q[0]))), on = last.filter((q) => Math.max(Math.abs(q[0]), Math.abs(q[1])) > 0.9 * edge);
    expect(on.length / last.length).toBeGreaterThan(0.9);
    expect(square.unrolled).toBeUndefined();
    expect(at("ball").unrolled).toBe(6);
    expect(at("disc").unrolled).toBeUndefined();
  });
  it("keep short sides around the circle, and lead the eye to rows that are drawn below it", () => {
    const at = (name: string) => all(compile(read(`examples/${name}.skein`)).pattern!)[0];
    // The leg of the cat has three straight rounds.
    const leg = at("cat"), ball = at("ball");
    expect([leg.unrolled, leg.link]).toEqual([undefined, undefined]);
    expect(at("disc").link).toBeUndefined();
    const last = ball.signs.filter((s) => s.row === 5 && s.stitch.counted).pop()!, start = ball.starts.find((s) => s.row === 6)!.at, link = ball.link!;
    expect(far(link[0], last.top)).toBeLessThan(1.2);
    expect(far(link[link.length - 1], start)).toBeLessThan(1.5);
  });
  it("draw a turning chain that counts as a stitch as chains", () => {
    const p = rows("rows", "R0: ch 5", "R1: tch 3 as dc, dc 4"), { charts } = chartOp(`${HEAD}part p (rows):\nR0: ch 5\nR1: tch 3 as dc, dc 4\n`);
    expect(p.stitches.filter((s) => s.chains === 3)).toHaveLength(1);
    const first = p.stitches.find((s) => s.chains)!.id;
    expect(new RegExp(`data-stitch="${first}">((?:<path [^>]*Z"[^>]*>)+)</g>`).exec(charts[0].svg)![1].split("<path").length - 1).toBe(3);
  });
  it("show a popcorn and a bobble differently in rounds, where both stand out in front", () => {
    const p = rows("rounds spiral", "R1: mr 6", "R2: [bobble, popcorn] x3");
    expect(p.stitches.filter((s) => s.popcorn)).toHaveLength(3);
  });
  it("have a key in the terms asked for, and one chart for equal parts", () => {
    const source = read("examples/bear.skein"), us = chartOp(source), uk = chartOp(source, { terms: "uk" });
    expect(us.charts.map((c) => c.part)).toEqual(["head", "ear"]);
    expect(us.charts[0].svg).not.toBe(uk.charts[0].svg);
    expect(chartOp(source, { of: "ear.R2" }).charts.map((c) => c.part)).toEqual(["ear"]);
    expect(chartOp(source, { of: "tail" }).ok).toBe(false);
  });
});
