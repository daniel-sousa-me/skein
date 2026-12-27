import { execFileSync } from "node:child_process";
import { checkOp, chooseInput, chooseSize, compile, EXAMPLES, exportWritten, inputsOf, otherChoices, setInputs, simulate, withoutChoices } from "@skein/core";
import { describe, expect, it } from "vitest";
import { HEAD } from "./util.js";

/** A pattern with lines in the header and one part. */
const file = (header: string, body: string, mode = "rounds spiral") => `${HEAD}${header}\npart p (${mode}):\n${body}\n`;
const counts = (source: string) => { const r = compile(source); expect(r.diagnostics).toEqual([]); return r.pattern!.parts[0].rows.map((q) => q.stitches.filter((id) => r.pattern!.stitches[id].counted).length); };
const codes = (source: string) => compile(source).diagnostics.map((d) => d.code);
const said = (source: string) => compile(source).diagnostics.map((d) => d.message);
const written = (source: string) => exportWritten(compile(source), { terms: "us" });

const BALL = file('input wide = 3 from 2 to 9, "Rounds that grow"', "R1: mr 6 (6)\nR2-R{wide}: [sc {row - 2}, inc] x6 ({6 x row})\nR{wide + 1}-R{wide + 2}: sc {6 x wide}\nnote \"It has {6 x wide} stitches, about {width(6 x wide)} around.\"");
const HAT = EXAMPLES["hat-to-measure"], SCARF = EXAMPLES["scarf-to-measure"];

describe("sums", () => {
  const value = (sum: string, header = "") => { const r = compile(file(`${header}\nlet n = ${sum}`, "R0: ch {n} ({n})", "rows")); expect(r.diagnostics).toEqual([]); return r.pattern!.stitches.length; };
  it("add, take away, multiply and divide, with brackets first", () => {
    expect(value("2 + 3 x 4")).toBe(14);
    expect(value("(2 + 3) x 4")).toBe(20);
    expect(value("20 - 6 - 4")).toBe(10);
    expect(value("3 * 4")).toBe(12);
    expect(value("a / 4 + 1", "let a = 24")).toBe(7);
  });
  it("round to whole numbers and to multiples", () => {
    expect(value("round(7 / 2)")).toBe(4);
    expect(value("down(7 / 2)")).toBe(3);
    expect(value("up(7 / 3)")).toBe(3);
    expect(value("round(20, 6)")).toBe(18);
    expect(value("up(20, 6)")).toBe(24);
    expect(value("down(20, 6)")).toBe(18);
    expect(value("min(4, 9) + max(4, 9)")).toBe(13);
  });
  it("go between lengths and counts with the gauge", () => {
    // 20 sc and 22 rows are 10 cm.
    expect(value("stitches(10cm)")).toBe(20);
    expect(value("round(stitches(33mm))")).toBe(7);
    expect(value("rows(5cm)")).toBe(11);
    expect(value("stitches(width(12))")).toBe(12);
    expect(value("round(rows(height(8, dc), dc))")).toBe(8);
    expect(value("round(stitches(c x 0.9))", "input c = 20cm from 10cm to 30cm")).toBe(36);
    expect(value("stitches(c + 5cm)", "input c = 20cm from 10cm to 30cm")).toBe(50);
  });
  it("keep sizes working in a line with a sum", () => {
    const s = file("sizes S, M\nlet a = 6/8\nlet b = a x 2", "R1: mr a (6/8)\nR2: inc x{a} ({b})");
    expect(counts(chooseSize(s, "S"))).toEqual([6, 12]);
    expect(counts(chooseSize(s, "M"))).toEqual([8, 16]);
  });
  it.each([
    ["let n = 3 - 4", "E_LIMIT", /./],
    ["let n = 7 / (2 - 2)", "E_SYNTAX", /divides by 0/],
    ["let n = floor(3.5)", "E_SYNTAX", /not something a sum can do/],
    ["let n = stitches(4)", "E_SYNTAX", /takes a length/],
    ["let n = 4cm + 2", "E_SYNTAX", /./],
    ["let n = 4cm x 2cm", "E_SYNTAX", /./],
    ["let n = round(2", "E_SYNTAX", /./],
    ["let n = nope + 1", "E_UNKNOWN_REF", /no number called `nope`/],
    ["let row = 3", "E_SYNTAX", /has a meaning already/],
  ])("%s is refused", (line, code, message) => {
    const found = compile(file(line, "R1: mr 6")).diagnostics;
    expect(found.map((d) => d.code)).toEqual([code]);
    expect(found[0].message).toMatch(message);
  });
  it("say once what is wrong when a name is used further down", () => {
    expect(codes(file("let a = nope\nlet b = a + 1", "R1: mr 6\nR2: sc {a}, sc {b}\nR3: sc a"))).toEqual(["E_UNKNOWN_REF"]);
  });
  it("refuse a length where a count goes, and what is not whole or below 0", () => {
    const head = "input c = 20cm from 10cm to 30cm\ninput k = 4 from 2 to 8";
    expect(said(file(head, "R1: mr 6\nR2: sc {c}"))[0]).toMatch(/length/);
    expect(said(file(head, "R1: mr 6\nR2: sc {k / 3}, inc around"))[0]).toMatch(/comes to 1\.333333/);
    expect(said(file(head, "R1: mr 6\nR2: sc {k - 10}, inc around"))[0]).toMatch(/less than 0/);
    expect(said(file(head, "R1: mr 6\nR2: sc {k"))[0]).toMatch(/./);
    // A number on the way may be a fraction. What is worked may not.
    expect(said(file("let half = 7 / 2", "R1: mr 6\nR2: sc {half}, inc around"))[0]).toMatch(/comes to 3\.5/);
    expect(counts(file("let half = 7 / 2", "R1: mr 6\nR2: sc {half x 2 - 6}, inc around"))).toEqual([6, 11]);
  });
});

describe("inputs", () => {
  it("are read with their range, step, unit and label", () => {
    const s = file('input chest = 34cm from 24cm to 60cm, "Around the chest"\ninput len = 300mm from 100mm to 500mm by 10mm make 320mm\ninput stripes = 4 from 1 to 12', "R1: mr 6");
    expect(compile(s).diagnostics).toEqual([]);
    expect(inputsOf(s).map(({ span: _, ...i }) => i)).toEqual([
      { id: "chest", label: "Around the chest", unit: "cm", value: 34, initial: 34, min: 24, max: 60, step: 0.5 },
      { id: "len", unit: "mm", value: 320, initial: 300, min: 100, max: 500, step: 10 },
      { id: "stripes", value: 4, initial: 4, min: 1, max: 12, step: 1 },
    ]);
  });
  it("begin with a value for each size", () => {
    const s = file("sizes S, M\ninput k = 6/8 from 4 to 10", "R1: mr {k} ({k})");
    expect(counts(chooseSize(s, "S"))).toEqual([6]);
    expect(counts(chooseSize(s, "M"))).toEqual([8]);
    expect(counts(chooseInput(chooseSize(s, "M"), "k", 5))).toEqual([5]);
  });
  it("write the choice into the line, and take it out again", () => {
    const chosen = chooseInput(BALL, "wide", 5);
    expect(chosen).toContain('input wide = 3 from 2 to 9 make 5, "Rounds that grow"');
    expect(counts(chosen)).toEqual([6, 12, 18, 24, 30, 30, 30]);
    expect(chooseInput(chosen, "wide", 4)).toBe(chooseInput(BALL, "wide", 4));
    expect(chooseInput(chosen, "wide", undefined)).toBe(BALL);
    expect(chooseInput(chosen, "wide", 3)).toBe(BALL);
    expect(withoutChoices(chosen)).toBe(BALL);
    expect(withoutChoices(chooseSize(chooseInput(file("sizes S, M\ninput k = 6/8 from 4 to 10", "R1: mr {k}"), "k", 5), "M"))).toBe(file("sizes S, M\ninput k = 6/8 from 4 to 10", "R1: mr {k}"));
  });
  it("take choices as text, with or without the unit", () => {
    expect(setInputs(HAT, ["head=57cm", "depth = 18"])).toBe(chooseInput(chooseInput(HAT, "head", 57), "depth", 18));
    expect(setInputs(HAT, ["head=570mm"])).toBe(chooseInput(HAT, "head", 57));
    expect(() => setInputs(HAT, ["head=90cm"])).toThrow(/30 cm to 64 cm/);
    expect(() => setInputs(HAT, ["hat=50"])).toThrow(/head/);
    expect(() => setInputs(HAT, ["head"])).toThrow();
    expect(() => chooseInput(BALL, "wide", 2.5)).toThrow(/whole/);
  });
  it.each([
    ["input n = 6 from 3 to 2", "E_SYNTAX", /leaves nothing to choose/],
    ["input n = 6 from 1 to 5", "E_LIMIT", /goes from 1 to 5/],
    ["input n = 3 from 1 to 5 make 9", "E_LIMIT", /made with 9/],
    ["input n = 3.5 from 1 to 5", "E_SYNTAX", /./],
    ["input n = 3 from 1 to 5 by 0", "E_SYNTAX", /./],
    ["input c = 30cm from 20 to 40cm", "E_SYNTAX", /length in cm/],
    ["input sc = 3 from 1 to 5", "E_SYNTAX", /has a meaning already/],
    ["input n = 3", "E_SYNTAX", /./],
    ["let n = 2\ninput n = 3 from 1 to 5", "E_DUPLICATE", /./],
  ])("%s is refused", (line, code, message) => {
    const found = compile(file(line, "R1: mr 6")).diagnostics;
    expect(found.map((d) => d.code)).toEqual([code]);
    expect(found[0].message).toMatch(message);
  });
});

describe("rows from numbers", () => {
  it("number rows and counts with sums, and know the row in hand", () => {
    expect(counts(BALL)).toEqual([6, 12, 18, 18, 18]);
    expect(counts(chooseInput(BALL, "wide", 2))).toEqual([6, 12, 12, 12]);
    expect(written(chooseInput(BALL, "wide", 4))).toContain("- Rnd 4: [sc 2, inc] x6 (24)\n- Rnds 5-6: sc 24 (24)\n- It has 24 stitches, about 12 cm around.");
  });
  it("leave out a row whose range is empty, and an item that comes to 0", () => {
    const s = file("input k = 0 from 0 to 3", "R1: mr 6\nR2: sc {k}, inc around\nR3-R{k + 2}: sc around\nR{k + 3}: sc around");
    expect(counts(s)).toEqual([6, 12, 12]);
    expect(counts(chooseInput(s, "k", 2))).toEqual([6, 10, 10, 10, 10]);
  });
  it("use sums in references and in cues", () => {
    const s = `${HEAD}input k = 3 from 2 to 6\npart a (rounds spiral):\nR1: mr 6\nR2-R{k}: [sc {row - 2}, inc] x6\nR{k + 1}: sc around\npart b (rounds spiral):\nR1: mr 6\nR2: sc 6\nshape:\nsew b.R2 to a.R{k}[{3 x k}]\n`;
    for (const k of [2, 3, 6]) { const r = compile(chooseInput(s, "k", k)); expect(r.diagnostics).toEqual([]); expect(simulate(r.pattern!).diagnostics.filter((d) => d.severity === "error")).toEqual([]); }
  });
  it.each([
    ["R1: mr 6\nR2: sc {row} {", "E_SYNTAX"],
    ["R1: mr 6\nR3-R{k}: sc around", "E_ROW_NUMBER"],
    ["R1: mr 6\nnote \"It is {q} long\"", "E_UNKNOWN_REF"],
  ])("%j is refused", (body, code) => expect(codes(file("input k = 4 from 2 to 8", body))).toEqual([code]));
  it("knows `row` only inside a row", () => {
    expect(said(file("let a = row + 1", "R1: mr 6"))[0]).toMatch(/only means something inside a row/);
  });
});

describe("`to`", () => {
  const flat = (body: string, header = "") => file(header, body, "rows");
  it("widens and narrows a row to a number, evenly", () => {
    const s = flat("R0: ch 21\nR1: skip 1, sc 20 (20)\nR2: tch 1, sc to 25 (25)\nR3: tch 1, sc to 25 (25)\nR4: tch 1, sc 2, sc to 20 (20)");
    expect(counts(s)).toEqual([21, 20, 25, 25, 20]);
    const text = written(s);
    expect(text).toContain("- Row 2: ch 1, turn, [sc 2, inc, sc] x5 (25)");
    expect(text).toContain("- Row 3: ch 1, turn, sc 25 (25)");
    expect(text).toMatch(/- Row 4: ch 1, turn, sc 2, .*dec.* \(20\)/);
  });
  it("uses the stitch it names", () => {
    const text = written(flat("R0: ch 23\nR1: skip 3, dc 20 (20)\nR2: tch 3, dc to 24 (24)\nR3: tch 3, dc to 18 evenly (18)"));
    expect(text).toContain("- Row 2: ch 3, turn, [dc 2, dc 2 in next st, dc 2] x4 (24)");
    expect(text).toContain("- Row 3: ch 3, turn, [dc, dc2tog, dc] x6 (18)");
  });
  it("shifts the shaping from row to row when scattered", () => {
    const rows = (how: string) => { const t = written(flat(`R0: ch 31\nR1: skip 1, sc 30\nR2: tch 1, sc to 33 ${how}\nR3: tch 1, sc to 36 ${how}\nR4: tch 1, sc to 39 ${how}`)); return [2, 3, 4].map((n) => new RegExp(`Row ${n}: (.*)`).exec(t)![1]); };
    const even = rows("evenly"), scattered = rows("scattered");
    expect(counts(flat("R0: ch 31\nR1: skip 1, sc 30\nR2: tch 1, sc to 33 scattered\nR3: tch 1, sc to 36 scattered"))).toEqual([31, 30, 33, 36]);
    expect(scattered).not.toEqual(even);
  });
  it("works in rounds, before the join", () => {
    expect(counts(file("", "R0: ch 4, join\nR1: tch 1, sc 8 in ring, join (8)\nR2: tch 1, sc to 16, join (16)\nR3: tch 1, sc to 20, join (20)\nR4: tch 1, sc to 10, join (10)", "rounds joined"))).toEqual([4, 8, 16, 20, 10]);
  });
  it("follows an input over its whole range", () => {
    const s = flat("R0: ch 21\nR1: skip 1, sc 20\nR2: tch 1, sc to {k}\nR3: tch 1, sc to {2 x k}\nR4: tch 1, sc to 12", "input k = 20 from 10 to 40");
    for (const k of [10, 13, 20, 27, 40]) expect(counts(chooseInput(s, "k", k))).toEqual([21, 20, k, 2 * k, 12]);
    expect(otherChoices(s, compile(s)).filter((d) => d.severity === "error")).toEqual([]);
  });
  it("is refused inside a repeat, and reaches far numbers", () => {
    expect(codes(flat("R0: ch 21\nR1: skip 1, sc 20\nR2: tch 1, [sc to 9] x2"))).toEqual(["E_MODE"]);
    expect(counts(flat("R0: ch 21\nR1: skip 1, sc 20\nR2: tch 1, sc to 50\nR3: tch 1, sc to 7"))).toEqual([21, 20, 50, 7]);
    expect(compile(flat("R0: ch 21\nR1: skip 1, sc 20\nR2: tch 1, sc to 0")).diagnostics.length).toBe(1);
  });
});

describe("`as`", () => {
  it("works earlier rows again, in turn", () => {
    const s = file("", "R0: ch 11\nR1: skip 1, sc 10\nR2: tch 1, sc 10\nR3: tch 2, hdc 10\nR4-R9: as R2-R3\nR10: as R3", "rows");
    const r = compile(s);
    expect(r.diagnostics).toEqual([]);
    expect(r.pattern!.parts[0].rows.map((q) => r.pattern!.stitches[q.stitches.find((id) => r.pattern!.stitches[id].counted)!].kind)).toEqual(["ch", "sc", "sc", "hdc", "sc", "hdc", "sc", "hdc", "sc", "hdc", "hdc"]);
  });
  it("is said in one line in the written pattern, in each language", () => {
    expect(written(SCARF)).toContain("- Rows 6-72: repeat rows 2-5 (22)\n- The scarf is now about 60 cm long.");
    expect(exportWritten(compile(SCARF), { terms: "pt" })).toContain("- Carreiras 6-72: repetir as carreiras 2-5 (22)");
  });
  it("is refused for rows that are not there yet", () => {
    expect(codes(file("", "R1: mr 6\nR2-R4: as R12"))).not.toEqual([]);
    expect(codes(file("", "R1: mr 6\nR2-R4: as R2-R3"))).not.toEqual([]);
    // A row that is wrong itself leaves a gap, which is said once and does not break the rest.
    expect(codes(file("", "R1: mr 6\nR2: inc x6\nR3: sc {nope}\nR4: sc 12\nR5-R8: as R2-R4"))).toContain("E_UNKNOWN_REF");
  });
});

describe("the check of every choice", () => {
  it("names the choice that a row fails for", () => {
    const s = file("input k = 6 from 4 to 9", "R1: mr {k} ({k})\nR2: [sc, inc] x3 (9)");
    const r = compile(s), others = otherChoices(s, r);
    expect(r.diagnostics).toEqual([]);
    expect(others.length).toBeGreaterThan(0);
    expect(others[0].message).toMatch(/^With k at \d: /);
    expect(checkOp(s).ok).toBe(false);
  });
  it("tries sizes and inputs together", () => {
    const s = file("sizes S, M\ninput k = 2 from 1 to 3", "R1: mr 6/8\nR2: [sc {k}, inc] x2/2, sc around (8/11)");
    expect(otherChoices(s, compile(s)).some((d) => /size M/.test(d.message))).toBe(true);
  });
  it("passes the examples that are made to measure, and reports their inputs", () => {
    for (const s of [HAT, SCARF]) { const o = checkOp(s); expect(o.ok).toBe(true); expect(o.diagnostics).toEqual([]); expect(o.inputs!.length).toBe(2); }
  });
  it("gives the hat the stitches its measurements ask for", () => {
    for (const [head, brim] of [[30, 40], [54, 80], [64, 90]] as const) { const c = counts(chooseInput(HAT, "head", head)); expect(Math.max(...c)).toBe(brim); expect(c[c.length - 1]).toBe(brim); }
    const size = (head: number) => { const sim = simulate(compile(chooseInput(HAT, "head", head)).pattern!); return sim.measurements.boundsCm; };
    expect(size(64).x).toBeGreaterThan(size(30).x * 1.6);
  });
});

describe("the command line", () => {
  const run = (...args: string[]) => { try { return execFileSync("node", ["packages/cli/dist/main.js", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { return String((e as { stderr: string }).stderr); } };
  it("sets inputs for one run", () => {
    expect(run("check", "examples/hat-to-measure.skein")).toMatch(/Made with: head 54 cm \(30 cm to 64 cm\), depth 20 cm/);
    expect(run("check", "examples/hat-to-measure.skein", "--set", "head=40cm", "--set", "depth=12cm")).toMatch(/Made with: head 40 cm .*depth 12 cm/);
    expect(run("export", "examples/hat-to-measure.skein", "--set", "head=40cm")).toContain("- Around the head: 40 cm");
    expect(run("check", "examples/hat-to-measure.skein", "--set", "head=90cm")).toMatch(/30 cm to 64 cm/);
  });
});
