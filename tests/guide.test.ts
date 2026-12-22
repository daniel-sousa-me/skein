import { ballEdit, colorEdit } from "../packages/viewer/src/source.js";
import { charts, compile, EXAMPLES, exportWritten, guide, GUIDE_IDS, levelOf, salvage, STITCH_DEFS, techniques, workSteps, writtenLines } from "@skein/core";
import { describe, expect, it } from "vitest";
import { rows } from "./util.js";

describe("the guide", () => {
  it("explains every stitch in each kind of terms, with nothing left to fill in", () => {
    for (const k of Object.keys(STITCH_DEFS)) expect(GUIDE_IDS).toContain(k);
    for (const id of GUIDE_IDS) for (const t of ["us", "uk", "pt"] as const) {
      const g = guide(id, t);
      expect(g.steps.length).toBeGreaterThan(1);
      expect([g.title, ...g.steps, g.note ?? ""].join(" ")).not.toMatch(/[{}]|undefined/);
    }
    expect(guide("sc", "us").title).toBe("Single crochet");
    expect(guide("sc", "uk").title).toBe("Double crochet");
  });
  it("finds what a pattern asks for, and how hard it is", () => {
    const of = (name: string) => techniques(compile(EXAMPLES[name]).pattern!);
    expect(of("bear")).toEqual(["sc", "mr", "inc", "dec", "spiral", "stuff", "sew", "finish"]);
    expect(of("granny")).toEqual(["knot", "ch", "dc", "ring", "space", "join", "finish"]);
    expect(levelOf(compile(EXAMPLES.bear).pattern!)).toBe(1);
    const cable = rows("rows", "R0: ch 13", "R1: skip 1, sc 12", "R2: tch 2, dc 4, skip 2, fptr 2, fptr 2 in skipped, bobble, blo dc 3");
    expect(techniques(cable)).toEqual(expect.arrayContaining(["cable", "frontPost", "bobble", "blo", "tr"]));
    expect(levelOf(cable)).toBe(3);
  });
  it("puts what is new in a move before the plain stitch", () => {
    const r = compile(EXAMPLES.bear), steps = workSteps(r, { terms: "us" }), at = (row: number, move: number) => techniques(r.pattern!, steps.find((s) => s.id === `head.R${row}`)!.moves[move].stitches);
    expect(at(1, 0)).toEqual(["mr", "sc"]);
    expect(at(2, 0)).toEqual(["inc", "sc"]);
    expect(at(3, 0)).toEqual(["sc"]);
    expect(at(12, 3)).toEqual(["dec", "sc"]);
  });
});

describe("a pattern written out in full", () => {
  it("has no abbreviations", () => {
    const en = exportWritten(compile(EXAMPLES.granny), { terms: "us", full: true }), pt = exportWritten(compile(EXAMPLES.bear), { terms: "pt", full: true });
    expect(en).toContain("Beginning: 4 chains, join with a slip stitch in the first stitch (4)");
    expect(en).toContain("3 chains (counts as double crochet), 4 double crochets, (2 double crochets, 2 chains, 2 double crochets) in the next chain space");
    expect(en).not.toMatch(/\b(sc|dc|ch|st|sts|Rnd|Abbreviations)\b/);
    expect(pt).toContain("Volta 4: [2 pontos baixos, aumento], 6 vezes (24)");
    expect(pt).not.toMatch(/\b(pb|aum|dim|pt|pts)\b/);
  });
  it("is worked in the same moves", () => {
    const r = compile(EXAMPLES.bear), short = workSteps(r, { terms: "us" }), full = workSteps(r, { terms: "us", full: true });
    expect(full.map((s) => [s.id, s.moves.map((m) => m.stitches)])).toEqual(short.filter((_, i) => i < full.length).map((s, i) => [full[i].moves.length ? s.id : full[i].id, s.moves.map((m) => m.stitches)]));
    expect(full[0].moves[0].text).toBe("single crochet into a magic ring");
  });
});

describe("mistakes in a file", () => {
  it("never stop what can still be shown", () => {
    for (const source of [EXAMPLES.bear, EXAMPLES.granny]) {
      const lines = source.split("\n");
      lines.forEach((line, i) => {
        for (const change of [[], [line.slice(0, line.length / 2)], [`${line} ?!`], [line.replace(/#\w+/, "#pink")]]) {
          const c = compile([...lines.slice(0, i), ...change, ...lines.slice(i + 1)].join("\n")), r = c.ok ? c : salvage(c)?.result;
          if (!r) continue;
          writtenLines(r, { terms: "us" }); workSteps(r, { terms: "pt", full: true }); charts(r, { terms: "us" });
        }
      });
    }
    const colour = salvage(compile(EXAMPLES.bear.replace("#8a5a3c", "#pink")))!;
    expect(colour.missing).toEqual([]);
    expect(colour.result.pattern!.stitches.length).toBe(compile(EXAMPLES.bear).pattern!.stitches.length);
  });
  it("in a round are told from a wrong count by the round after it", () => {
    const wrong = (from: string, to: string) => compile(EXAMPLES.bear.replace(from, to)).diagnostics[0];
    const short = wrong("R4: [sc 2, inc] x6 (24)", "R4: [sc 2, inc] x5, sc 3 (24)"), count = wrong("R4: [sc 2, inc] x6 (24)", "R4: [sc 2, inc] x6 (25)");
    expect(short.fix).toBeUndefined();
    expect(short.hint).toBe("Row 5 works into 24, so (24) is probably right, and this row is 1 stitch short.");
    expect(count.fix?.replacement).toBe("(24)");
  });
});

describe("changes made outside of the text", () => {
  const apply = (s: string, e: { from: number; to: number; insert: string } | undefined) => s.slice(0, e!.from) + e!.insert + s.slice(e!.to);
  it("leaves the rest of a yarn line alone", () => {
    for (const color of ["#b03060", "#abc"]) {
      const source = `pattern "P"\nyarn main: worsted ${color}  # soft\n`, once = apply(source, ballEdit(source, 2, 100, 170));
      expect(once.split("\n")[1]).toBe(`yarn main: worsted ${color}, 100g = 170m  # soft`);
      expect(apply(once, ballEdit(once, 2, 50, 60)).split("\n")[1]).toBe(`yarn main: worsted ${color}, 50g = 60m  # soft`);
      expect(apply(once, colorEdit(once, 2, "#112233")).split("\n")[1]).toBe("yarn main: worsted #112233, 100g = 170m  # soft");
    }
  });
});
