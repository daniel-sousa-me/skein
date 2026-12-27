import { checkOp, chooseSize, compile, exportWritten, otherChoices } from "@skein/core";
import { describe, expect, it } from "vitest";
import { HEAD } from "./util.js";

/** A pattern with lines in the header and one part. */
const file = (header: string, body: string, mode = "rounds spiral") => `${HEAD}${header}\npart p (${mode}):\n${body}\n`;
const inSize = (s: string, size: string) => compile(chooseSize(s, size));
const TUBE = file("sizes S, M, L", "R1: mr 6/7/8 (6/7/8)\nR2: inc x6/7/8 (12/14/16)\nR3-R5/6/8: sc 12/14/16 (12/14/16)\nR6/7/9: [sc, dec] x0/0/1, sc around");

describe("sizes", () => {
  it("gives every size its own numbers, rows and repeats", () => {
    const made = ["S", "M", "L"].map((s) => { const r = inSize(TUBE, s); expect(r.diagnostics).toEqual([]); return r.pattern!.parts[0].rows.map((q) => q.stitches.filter((id) => r.pattern!.stitches[id].counted).length); });
    expect(made).toEqual([[6, 12, 12, 12, 12, 12], [7, 14, 14, 14, 14, 14, 14], [8, 16, 16, 16, 16, 16, 16, 16, 15]]);
  });
  it("makes the first size unless the file says another", () => {
    expect(compile(TUBE).pattern!.size).toBe("S");
    expect(inSize(TUBE, "l").pattern!.size).toBe("L");
    expect(chooseSize(chooseSize(TUBE, "L"), "M")).toBe(chooseSize(TUBE, "M"));
    expect(exportWritten(inSize(TUBE, "M"), { terms: "us" })).toContain("Size: M");
    expect(() => chooseSize(TUBE, "XL")).toThrow(/no size "XL"/);
    expect(() => chooseSize(HEAD, "M")).toThrow(/only one size/);
  });
  it("takes any text as a name, and keeps a comment", () => {
    const s = TUBE.replace("sizes S, M, L", 'sizes 0-3 months, "3, 4", 2T  # of the child');
    expect(compile(s).ast!.sizes).toEqual(["0-3 months", "3, 4", "2T"]);
    expect(chooseSize(s, "3, 4")).toContain('2T make "3, 4"  # of the child');
    expect(inSize(s, "0-3 months").pattern!.size).toBe("0-3 months");
  });
  it("leaves out rows and stitches that a size does not have", () => {
    const s = file("sizes S, L", "R1: mr 6\nR2: sc 6\nR3-R2/4: sc 6\nR3/5: sc 4/6, dec x1/0");
    expect(inSize(s, "S").pattern!.parts[0].rows.length).toBe(3);
    expect(inSize(s, "L").pattern!.parts[0].rows.length).toBe(5);
    expect(checkOp(s).diagnostics).toEqual([]);
  });
  it("finds mistakes in the sizes that are not being made", () => {
    const s = TUBE.replace("(12/14/16)\nR3", "(12/14/17)\nR3"), r = compile(s), other = otherChoices(s, r);
    expect(r.diagnostics).toEqual([]);
    expect(other.every((d) => d.message.startsWith("In size L: "))).toBe(true);
    expect(other[0].message).toMatch(/Row 2 makes 16/);
    expect(other[0].fix!.replacement).toBe("(12/14/16)");
    expect(checkOp(s).ok).toBe(false);
    expect(checkOp(TUBE)).toMatchObject({ ok: true, size: "S", sizes: ["S", "M", "L"] });
  });
  it("changes only one number in a fix", () => {
    const s = chooseSize(file("sizes S, M", "R1: mr 6/7\nR2: inc x6/6 (12/14)"), "M");
    expect(compile(s).diagnostics[0].fix!.replacement).toBe("x6/7");
  });
  it("explains a wrong number of numbers once", () => {
    expect(compile(TUBE.replace("mr 6/7/8", "mr 6/7")).diagnostics.map((d) => d.message)).toEqual([expect.stringMatching(/has 2 numbers, but there are 3 sizes: S, M, L/)]);
    expect(compile(file("", "R1: mr 6/7")).diagnostics[0].message).toMatch(/does not name its sizes/);
  });
  it("leaves slashes in free text alone", () => {
    expect(compile(`${HEAD}date 2024/05/06\npart p (rounds spiral):\nR1: mr 6`).diagnostics).toEqual([]);
  });
});

describe("variables", () => {
  it("stand for a number, and can differ between sizes", () => {
    const s = file("sizes S, M\nlet pattern_repeat = 6\nlet body = pattern_repeat x 2/3 + 2\nlet rest = body - 2", "R0: ch body\nR1: skip 1, sc rest, sc 1/1 (13/19)", "rows");
    expect(inSize(s, "S").pattern!.stitches.filter((q) => q.kind === "ch").length).toBe(14);
    expect(inSize(s, "M").pattern!.stitches.filter((q) => q.kind === "ch").length).toBe(20);
    expect(inSize(s, "M").diagnostics).toEqual([]);
  });
  it("work as repeats and counts, and are not confused with names", () => {
    expect(compile(file("let n = 6\nlet p = 12", "R1: mr n\nR2: inc x n (p)\nR3: sc 11, sc @p\nR4: sc p")).diagnostics).toEqual([]);
  });
  it("reject names with a meaning, repeats and negative numbers", () => {
    const wrong = (l: string) => compile(file(l, "R1: mr 6")).diagnostics.map((d) => d.code);
    expect(wrong("let sc = 3")).toEqual(["E_SYNTAX"]);
    expect(wrong("let a = 3\nlet a = 4")).toEqual(["E_DUPLICATE"]);
    expect(wrong("let a = 3 - 4")).toEqual(["E_LIMIT"]);
    expect(wrong("let a = b")).toEqual(["E_UNKNOWN_REF"]);
  });
});
