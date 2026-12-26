import { describe, expect, it } from "vitest";
import { cameraFor, compile, exportWritten, setsFrom, simulate, workSteps, type Pattern, type SimResult } from "@skein/core";
import { HEAD } from "./util.js";

const TUBE = `${HEAD}part t (rounds spiral):\nR1: mr 6 (6)\nR2: inc x6 (12)\nR3: [sc, inc] x6 (18)\nR4-R20: sc 18 (18)\n`;
const ARM = "part arm (rounds spiral):\nR1: mr 6 (6)\nR2: inc x6 (12)\nR3-R8: sc 12 (12)\n";
const run = (source: string): [Pattern, SimResult] => { const r = compile(source); expect(r.diagnostics).toEqual([]); return [r.pattern!, simulate(r.pattern!)]; };
const at = (p: Pattern, s: SimResult, part: string, row: number, i: number) => {
  const id = p.parts.find((q) => q.id === part)!.rows.find((r) => r.number === row)!.stitches[i - 1];
  return [s.positions[3 * id], s.positions[3 * id + 1], s.positions[3 * id + 2]];
};

describe("slant", () => {
  /** How many stitches round 20 stands back from round 4. Rounds run from +X toward -Z. */
  const drift = (cue: string) => {
    const [p, s] = run(`${TUBE}shape:\nstuff t medium\n${cue}\n`);
    expect(s.diagnostics).toEqual([]);
    const angle = (row: number) => { const [x, , z] = at(p, s, "t", row, 5); return Math.atan2(-z, x); };
    const turn = angle(4) - angle(20);
    return ((turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))) * 18) / (2 * Math.PI);
  };
  it("lets each round move back by a part of a stitch", () => {
    expect(Math.abs(drift("stiff t 1"))).toBeLessThan(0.5);
    const quarter = drift("slant t 0.25");
    expect(quarter).toBeGreaterThan(0.25 * 16 * 0.7); expect(quarter).toBeLessThan(0.25 * 16 * 1.1);
  });
});

describe("a flat seam", () => {
  const sewn = (turn: string) => {
    const [p, s] = run(`${TUBE}${ARM}shape:\nstuff t medium\nsew arm.R8 flat to t.R12[5]${turn}\n`);
    const edge = Array.from({ length: 12 }, (_, i) => at(p, s, "arm", 8, i + 1)), size = (k: number) => Math.max(...edge.map((q) => q[k])) - Math.min(...edge.map((q) => q[k]));
    return { tall: size(1), wide: Math.max(size(0), size(2)) };
  };
  it("lies along the row", () => { const { tall, wide } = sewn(""); expect(wide).toBeGreaterThan(2 * tall); });
  it("stands across the rows with `turn 90`", () => {
    const { tall, wide } = sewn(" turn 90");
    expect(tall).toBeGreaterThan(2 * wide);
    expect(tall).toBeGreaterThan(20); expect(tall).toBeLessThan(32);
  });
  it("is written down as upright", () => {
    const text = (turn: string) => { const s = `${TUBE}${ARM}shape:\nsew arm.R8 flat to t.R12[5]${turn}\n`; return exportWritten(compile(s), { terms: "us" }); };
    expect(text(" turn 90")).toContain("Sew arm, flattened and upright across the rows, to round 12");
    expect(text("")).toContain("Sew arm, flattened, to round 12");
  });
});

it("the angle of a picture does not depend on a small lean of a model that stands on its head", () => {
  const { pattern } = compile(`${TUBE}shape:\nup t.R4 to t.R20\n`);
  const eye = (lean: number, side: number) => {
    const x = new Float64Array(pattern!.stitches.length * 3);
    for (const s of pattern!.stitches) { x[3 * s.id] = lean * s.row; x[3 * s.id + 1] = -s.row; x[3 * s.id + 2] = side * s.row; }
    return cameraFor(pattern!, x, "front").eye;
  };
  for (const [lean, side] of [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0.04, -0.04]]) expect(eye(lean, side)[2]).toBeLessThan(-0.99);
});

describe("the sets that begin at a stitch", () => {
  const moves = (row: string, n = 3) => workSteps(compile(`${HEAD}part p (rounds spiral):\nR1: mr 6 (6)\nR2: inc x6 (12)\n${row && `R3: ${row}\n`}`), { terms: "us" }).find((s) => s.id === `p.R${n}`)!.moves;
  it("are the run, one time around, and the whole repeat", () => {
    const m = moves("[sc 3, inc] x3 (15)");
    expect(setsFrom(m, 0)).toEqual([3, 5, 15]);
    expect(setsFrom(m, 1)).toEqual([]);
    expect(setsFrom(m, 3)).toEqual([5]);
    expect(setsFrom(m, 5)).toEqual([8, 10]);
    expect(setsFrom(m, 14)).toEqual([]);
  });
  it("are both stitches of an increase, and then all increases", () => {
    const m = moves("", 2);
    expect(setsFrom(m, 0)).toEqual([2, 12]);
    expect(setsFrom(m, 2)).toEqual([4]);
  });
  it("are a whole round of one stitch", () => { expect(setsFrom(moves("sc 12 (12)"), 0)).toEqual([12]); expect(setsFrom(moves("sc 12 (12)"), 99)).toEqual([]); });
  it("are a group in one place", () => {
    const m = moves("sc 2, (sc, ch 2, sc) in next, sc 9 (15)");
    expect(setsFrom(m, 2)).toEqual([6]);
    expect(setsFrom(m, 3)).toEqual([5]);
  });
});
