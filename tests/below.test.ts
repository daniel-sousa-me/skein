import { compile, exportWritten, simulate, workSteps, yarnNeeds } from "@skein/core";
import { describe, expect, it } from "vitest";
import { HEAD, problems, rows } from "./util.js";

const flat = (...more: string[]) => rows("rows", "R0: ch 11", "R1: skip 1, sc 10", "R2-R4: tch 1, sc 10", ...more);
const base = (p: ReturnType<typeof rows>, row: number, i: number) => { const s = p.stitches.find((q) => q.row === row && q.indexInRow === i)!, a = p.stitches[s.anchors[0].stitch]; return [a.row, a.indexInRow, s.anchors[0].site]; };

describe("stitches into rows further down", () => {
  it("go under the stitch they cover, and use it up", () => {
    const p = flat("R5: tch 1, sc 2, sc in below, sc in below 2, flo dc 2 in below 1, sc 4 (10)");
    // Row 5 runs over row 4 backwards, and each row turns.
    expect(base(p, 5, 3)).toEqual([3, 3, "top"]);
    expect(base(p, 5, 4)).toEqual([2, 7, "top"]);
    expect(base(p, 5, 5)).toEqual([3, 5, "front-loop"]);
  });
  it("find the stitch that a chain was made over", () => {
    const p = rows("rows", "R0: ch 8", "R1: skip 1, sc 7", "R2: tch 1, sc 2, ch 3, skip 3, sc 2", "R3: tch 1, sc 2, ch 3, skip 3, sc 2", "R4: tch 1, sc 2, dc 3 in below 2, sc 2 (7)");
    // Rows 1 and 4 run in opposite directions.
    expect([3, 4, 5].map((i) => base(p, 4, i).slice(0, 2))).toEqual([[1, 5], [1, 4], [1, 3]]);
  });
  it("say when there is nothing that far down", () => {
    expect(problems("rows", "R0: ch 5", "R1: skip 1, sc 4", "R2: tch 1, sc in below 2, sc 3").map((d) => d.code)).toEqual(["E_NO_TARGET"]);
    expect(problems("rows", "R0: ch 5", "R1: skip 1, sc 4", "R2: tch 1, sc in below 0, sc 3").map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });
  it("leave the fabric as flat and as wide as without them", () => {
    const size = (r5: string) => simulate(flat(r5, "R6-R8: tch 1, sc 10")).measurements, plain = size("R5: tch 1, sc 10"), spiked = size("R5: tch 1, [sc in below 1, sc in below 2] x5");
    for (const k of ["x", "y", "z"] as const) expect(Math.abs(plain.boundsCm[k] - spiked.boundsCm[k])).toBeLessThan(0.3);
    expect(spiked.strainMax).toBeLessThan(0.15);
  });
});

describe("crab stitch", () => {
  it("goes backwards along the round, and lies flat around a disc", () => {
    const lines = ["R1: mr 6", "R2: inc x6", "R3: [sc, inc] x6"], p = rows("rounds spiral", ...lines, "R4: rsc 18");
    expect([1, 2, 18].map((i) => base(p, 4, i)[1])).toEqual([18, 17, 1]);
    const lay = (...l: string[]) => simulate(compile(`${HEAD}part p (rounds spiral):\n${l.join("\n")}\nshape:\nlay p`).pattern!), edged = lay(...lines, "R4: rsc 18");
    expect(edged.measurements.boundsCm.x).toBeGreaterThan(lay(...lines).measurements.boundsCm.x + 0.3);
    expect(edged.measurements.strainMax).toBeLessThan(0.2);
  });
  it("starts in rows where the row before ended", () => {
    const p = flat("R5: tch 1, rsc 10");
    expect(base(p, 5, 1)[1]).toBe(10);
    // There is no turn before it.
    const text = exportWritten(compile(`${HEAD}part p (rows):\nR0: ch 5\nR1: skip 1, sc 4\nR2: tch 1, sc 4\nR3: tch 1, rsc 4\n`), { terms: "us" });
    expect(text).toContain("Row 2: ch 1, turn, sc 4");
    expect(text).toContain("Row 3: ch 1, do not turn, rsc 4");
  });
  it("comes last, and alone", () => {
    const wrong = (...l: string[]) => problems("rounds spiral", "R1: mr 6", ...l).map((d) => d.code);
    expect(wrong("R2: rsc 5, sc")).toEqual(["E_MODE"]);
    expect(wrong("R2: rsc 6", "R3: sc 6")).toEqual(["E_MODE"]);
  });
});

describe("named groups", () => {
  const file = (def: string, ...l: string[]) => compile(`${HEAD}${def}\npart p (rows):\n${l.join("\n")}\n`);
  const shells = file("def shell = (dc 5) in next", "R0: ch 14", "R1: skip 1, sc 13", "R2: tch 1, sc, [skip 2, shell, skip 2, sc] x2 (13)", "R3: tch 1, sc 13");
  it("work like the stitches they stand for", () => {
    expect(shells.diagnostics).toEqual([]);
    const plain = file("", "R0: ch 14", "R1: skip 1, sc 13", "R2: tch 1, sc, [skip 2, (dc 5) in next, skip 2, sc] x2 (13)", "R3: tch 1, sc 13");
    const graph = (r: typeof plain) => r.pattern!.stitches.map((s) => [s.kind, s.anchors, s.row]);
    expect(graph(shells)).toEqual(graph(plain));
    // They belong to the line that uses them.
    expect(shells.pattern!.stitches.filter((s) => s.kind === "dc").every((s) => s.span.line === 9)).toBe(true);
  });
  it("keep their name in the written pattern, and explain it", () => {
    const text = exportWritten(shells, { terms: "us" });
    expect(text).toContain("- shell: dc 5 in next st");
    expect(text).toContain("[skip 2, shell, skip 2, sc] x2");
    expect(workSteps(shells, { terms: "us" }).flatMap((s) => s.moves).filter((m) => m.within?.at === 1 && m.within.text === "dc 5 in next st").length).toBe(2);
  });
  it("can be repeated, hold other groups, and are checked", () => {
    expect(file("def pair = (sc 2) in next\ndef two = pair, sc", "R0: ch 9", "R1: skip 1, two x4 (12)").diagnostics).toEqual([]);
    expect(file("def shell = (dc 5) in next", "R0: ch 5", "R1: skip 1, shel, sc 3").diagnostics[0].hint).toContain("`shell`");
    expect(file("def sc = dc 5", "R0: ch 5").diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
    expect(file("def a = sc 2, leave", "R0: ch 5").diagnostics.map((d) => d.code)).toEqual(["E_MODE"]);
  });
});

describe("the size of a ball", () => {
  it("gives the yarn in grams and balls", () => {
    const r = compile(`${HEAD.replace(/(yarn [^\n]*)/, "$1, 50g = 100m")}part p (rows):\nR0: ch 101\nR1: skip 1, sc 100\nR2-R40: tch 1, sc 100\n`), [need] = yarnNeeds(r.pattern!);
    expect(need.grams! / need.metres).toBeCloseTo(0.5, 1);
    expect(need.balls).toBe(-Math.floor(-need.metres / 100));
    expect(exportWritten(r, { terms: "us" })).toContain(`, or ${need.grams} g (balls of 50 g: ${need.balls})`);
    expect(compile(`${HEAD.replace(/(yarn [^\n]*)/, "$1, 50g")}`).diagnostics[0].code).toBe("E_SYNTAX");
  });
});
