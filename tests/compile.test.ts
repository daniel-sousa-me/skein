import { describe, expect, it } from "vitest";
import { cameraFor, compile, exportWritten, simulate } from "@skein/core";
import { codes, HEAD, into, names, problems, read, rows } from "./util.js";

describe("examples", () => {
  it.each(names("examples"))("%s compiles without diagnostics", (n) => expect(compile(read(`examples/${n}.skein`)).diagnostics).toEqual([]));
  it("reads Windows line ends the same way", () => {
    const text = read("examples/bear.skein");
    expect(compile(text.replace(/\r?\n/g, "\r\n")).pattern).toEqual(compile(text).pattern);
  });
});

describe("broken examples", () => {
  it.each(names("examples/broken"))("%s gives one diagnostic, where and what it promises", async (n) => {
    const { simulate, CODES } = await import("@skein/core");
    const text = read(`examples/broken/${n}.skein`);
    const [, code, line] = /# expect: (\w+) line (\d+)/.exec(text)!;
    const steps = /# max-steps: (\d+)/.exec(text)?.[1];
    const r = compile(text);
    const all = r.pattern ? [...r.diagnostics, ...simulate(r.pattern, { maxSteps: steps ? Number(steps) : undefined }).diagnostics] : r.diagnostics;
    expect(code).toBe(n);
    expect(Object.keys(CODES)).toContain(code);
    expect(all.map((d) => [d.code, d.span.line])).toEqual([[code, Number(line)]]);
    expect(all[0].hint).toBeTruthy();
  });
  it("covers every code that a pattern can raise", async () => {
    const { CODES } = await import("@skein/core");
    // The language has no way to name an unknown site yet.
    expect(names("examples/broken")).toEqual(Object.keys(CODES).filter((c) => c !== "W_UNKNOWN_SITE").sort());
  });
});

describe("target rules", () => {
  it("works rounds in order and rows in reverse", () => {
    const round = rows("rounds spiral", "R1: mr 6", "R2: sc 6");
    expect([1, 2, 6].map((i) => into(round, 2, i))).toEqual([[1], [2], [6]]);
    const flat = rows("rows", "R0: ch 6", "R1: skip 1, sc 5", "R2: tch 1, sc 5");
    expect([1, 5].map((i) => into(flat, 1, i))).toEqual([[5], [1]]);
    expect([1, 5].map((i) => into(flat, 2, i))).toEqual([[5], [1]]);
  });
  it("increases, decreases and skips", () => {
    const p = rows("rounds spiral", "R1: mr 6", "R2: inc, sc2tog, skip 1, (sc, ch 2, sc) in next, leave", "R3: sc 3, (sc 2) in sp, sc");
    expect([1, 2, 3, 4, 5, 6, 7].map((i) => into(p, 2, i))).toEqual([[1], [1], [2, 3], [5], [], [], [5]]);
    expect([1, 2, 3, 4, 5, 6].map((i) => into(p, 3, i))).toEqual([[1], [2], [3], [5], [6], [7]]);
  });
  it("jumps to the next run of chains with `in sp`, dropping what lies before it", () => {
    const p = rows("rounds spiral", "R1: mr 6", "R2: sc 5, ch 1, sc", "R3: (sc 2) in sp, sc");
    expect([1, 2, 3].map((i) => into(p, 3, i))).toEqual([[6], [6], [7]]);
  });
  it("leaves `tch` out of the count, and `tch as` in it", () => {
    const p = rows("rows", "R0: ch 4", "R1-R2: tch 3 as dc, dc 3 (4)", "R3: tch 1, sc 4 (4)");
    expect(p.stitches.filter((s) => s.row === 3 && !s.counted).map((s) => s.kind)).toEqual(["ch"]);
    expect(p.stitches.filter((s) => s.row === 2 && s.counted)).toHaveLength(4);
  });
  it("takes `in <ref>` and `in ring` without using up a target", () => {
    const p = rows("rounds spiral", "R1: mr 6", "R2: sc 6, sc in p.R1[1]");
    expect(into(p, 2, 7)).toEqual([1]);
  });
  it("repeats around, nested", () => {
    const p = rows("rounds spiral", "R1: mr 6", "R2: [[inc] x2, sc] around");
    expect(p.parts[0].rows[1].stitches).toHaveLength(10);
  });
  it("records loops as sites", () => {
    const p = rows("rounds spiral", "R1: mr 6", "R2: blo sc 3, flo sc 3");
    expect(p.stitches.filter((s) => s.row === 2).map((s) => s.anchors[0].site)).toEqual(["back-loop", "back-loop", "back-loop", "front-loop", "front-loop", "front-loop"]);
  });
  it("starts a part in another yarn, and says so in the export", () => {
    const r = compile(`${HEAD.replace("hook", "yarn green: worsted #00ff00\nhook")}part a (rounds spiral):\nR1: mr 6\npart b (rounds spiral):\nR1: color green, mr 6\nshape:\nsew b.R1 to a.R1\n`);
    expect(r.diagnostics).toEqual([]);
    expect(r.pattern!.stitches.filter((s) => s.counted && s.part === "b").every((s) => r.pattern!.contexts[s.context].yarns[0] === "green")).toBe(true);
    const text = exportWritten(r, { terms: "us" });
    expect(text).toContain("- Rnd 1: with main, sc 6 in magic ring (6)");
    expect(text).toContain("- Rnd 1: with green, sc 6 in magic ring (6)");
  });
  it("closes with a cinch through the whole last round", () => {
    const p = rows("rounds spiral", "R1: mr 6", "R2: sc 6", "close");
    expect(p.stitches.at(-1)).toMatchObject({ kind: "cinch", anchors: { length: 6 } });
  });
});

describe("diagnostics", () => {
  it("states the arithmetic as the standard asks", () => {
    const [d, ...more] = problems("rounds spiral", "R1: mr 6 (6)", "R2: inc x6 (12)", "R3: [sc, inc] x5 (18)", "R4: sc 18");
    expect(more).toEqual([]);
    expect(d).toMatchObject({
      code: "E_ROW_UNDERRUN", part: "p", row: 3, expected: 12, actual: 10,
      message: "Row 3 works into 10 stitches, but row 2 has 12. 2 stitches are left unworked.",
      hint: "each repeat of [sc, inc] uses 2 stitches and makes 3. 6 repeats would use all 12 and make 18.",
    });
  });
  it("reports every problem in one pass", () =>
    expect(codes(`${HEAD}part p (rounds spiral):\nR1: mr 6 (6)\nR2: inc x5 (12)\nR3: foo 12 (12)\nR4: sc 13 (12)\n`)).toEqual(["E_ROW_UNDERRUN:7", "E_UNKNOWN_STITCH:8", "E_ROW_OVERRUN:9"]));
  it("offers US names for UK terms", () => {
    const [d] = problems("rounds spiral", "R1: mr 6", "R2: htr 6");
    expect(d).toMatchObject({ hint: "UK htr is `hdc` in US terms.", fix: { replacement: "hdc", span: { col: 5, endCol: 8 } } });
  });
  it("applies its own fixes cleanly", () => {
    const text = `${HEAD}part p (rounds spiral):\nR1: mr 6\nR2: htr 6\n`;
    const { span, replacement } = compile(text).diagnostics[0].fix!;
    const lines = text.split("\n");
    lines[span.line - 1] = lines[span.line - 1].slice(0, span.col - 1) + replacement + lines[span.line - 1].slice(span.endCol - 1);
    expect(compile(lines.join("\n")).diagnostics).toEqual([]);
  });
  it("keeps the pattern valid when a cue goes stale", () => {
    const r = compile(`${HEAD}part p (rounds spiral):\nR1: mr 6\nshape:\npin p.R7[1] at 0cm 0cm 0cm\nstuff p firm\n`);
    expect(r.ok).toBe(true);
    expect(r.diagnostics.map((d) => [d.code, d.severity])).toEqual([["E_UNKNOWN_REF", "warning"]]);
    expect(r.pattern!.cues.map((c) => c.type)).toEqual(["stuff"]);
  });
  it.each(["", "   \n\n", "#", "pattern", 'pattern "', "part", "shape:", "R1: mr 6", `${HEAD}`, `${HEAD}part p (rows):`, `${HEAD}part p (rows):\nR0:`, `${HEAD}part p (rounds spiral):\nR1: [[[(`, "\u0000\uffff🧶", `${HEAD}part p (rows):\nR0-R99999999: ch 1`, `${HEAD}part p (rows):\nR0: ch 99999999999999999999`])(
    "never throws and always explains itself: %j", (text) => {
      const r = compile(text);
      expect(r.ok).toBe(false);
      expect(r.diagnostics.length).toBeGreaterThan(0);
    });
  it("survives random damage to the examples", () => {
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (const n of names("examples")) for (let k = 0; k < 150; k++) {
      let t = read(`examples/${n}.skein`);
      for (let j = 0; j <= next(3); j++) {
        const at = next(t.length);
        t = t.slice(0, at) + ["", "(", "]", "9", ",", "x", " in ", "\n", "@a", ".."][next(10)] + t.slice(at + next(4));
      }
      const r = compile(t);
      expect(r.ok).toBe(!r.diagnostics.some((d) => d.severity === "error"));
      const lines = t.split("\n").length;
      for (const d of r.diagnostics) expect(d.span.line >= 1 && d.span.line <= lines + 1, `${d.code} ${d.span.line}`).toBe(true);
    }
  });
});

describe("format", () => {
  it("accepts `skein 1` and keeps unknown header fields", () => {
    const r = compile(`skein 1\n${HEAD.replace("hook", 'author "Ana"\nhook')}part p (rounds spiral):\nR1: mr 6\n`);
    expect(r.diagnostics).toEqual([]);
    expect(Object.values(r.pattern!.meta)).toEqual(["Ana"]);
  });
  it("serialises to JSON without loss", () => {
    const p = compile(read("examples/bear.skein")).pattern!;
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });
});

describe("picture cues", () => {
  const tube = `${HEAD}part t (rounds spiral):\nR1: mr 6\nR2-R6: sc 6\nshape:\n`;
  const x = Float64Array.from({ length: 200 }, (_, i) => (i % 3 === 1 ? -i : 0));
  const near = (v: readonly number[], to: number[]) => v.forEach((n, k) => expect(n).toBeCloseTo(to[k], 9));
  it("`view` turns the model and the preview only", () => {
    const p = compile(tube + "view -90 0\n").pattern!;
    for (const v of ["model", "preview"] as const) near(cameraFor(p, x, v).eye, [-1, 0, 0]);
    near(cameraFor(p, x, "front").eye, [0, 0, 1]);
  });
  it("`up` turns every picture, even upside down", () => {
    // The rows run down, so up from the first to the last turns the model over.
    const p = compile(tube + "up t.R1 to t.R6\n").pattern!, c = cameraFor(p, x, "front");
    near(c.up, [0, -1, 0]); near(c.sky, [0, -1, 0]);
    near(cross(c.right, c.up), [...c.eye]);
  });
  it.each(["view 30", "view 400 10", "view 10 95", "up t.R1", "lay t flat"])("reports `%s`", (cue) => {
    expect(compile(`${tube}${cue}\n`).diagnostics.map((d) => d.code)).toEqual(["E_SYNTAX"]);
  });
  it("leave the model alone", () => {
    const at = (cues: string) => Buffer.from(simulate(compile(tube + cues).pattern!).positions.buffer).toString("hex");
    expect(at("view 10 10\nup t.R1 to t.R6\n")).toBe(at("stiff t 1\n"));
  });
});
const cross = (a: readonly number[], b: readonly number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
