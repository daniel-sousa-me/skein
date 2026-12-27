import { crc32, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { type Pattern, buildModel, fabric, cameraFor, compile, spoken, tubes, excerpt, missingText, simulateOp, renderOp, salvage, exportWritten, pageOp, workSteps, workView, inHand, yarnNeeds, simulate, accessories, renderSvg } from "@skein/core";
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

describe("joined pieces", () => {
  const LEGS = `${HEAD}part leg x2 (rounds spiral):\nR1: mr 6\nR2: inc x6\nR3: sc 12\n`;
  const body = (...lines: string[]) => compile(`${LEGS}part body (rounds spiral):\n${lines.join("\n")}\n`);
  const bases = (lines: string[]) => { const p = body(...lines).pattern!; return p.stitches.filter((s) => s.part === "body" && s.row === 1).map((s) => `${p.stitches[s.anchors[0].stitch].part}.${p.stitches[s.anchors[0].stitch].indexInRow}${s.anchors[0].site === "underside" ? "u" : ""}`); };

  it("goes round both legs and along both sides of the chains", () => {
    const r = body("R0: on leg[1].R3, ch 3, on leg[2].R3 (30)", "R1: [sc 4, inc] around (36)");
    expect(r.diagnostics).toEqual([]);
    const all = bases(["R0: on leg[1].R3[1..2], ch 2, on leg[2].R3[5..6] (8)", "R1: sc 8"]);
    expect(all).toEqual(["leg[1].1", "leg[1].2", "body.1", "body.2", "leg[2].5", "leg[2].6", "body.2u", "body.1u"]);
  });
  it("starts at a stitch and goes all the way round", () =>
    expect(bases(["R0: on leg[1].R3[11], on leg[2].R3 (24)", "R1: sc 24"]).slice(0, 4)).toEqual(["leg[1].11", "leg[1].12", "leg[1].1", "leg[1].2"]));
  it("works chains once when they also close the round", () =>
    expect(bases(["R0: on leg[1].R3[1..2], ch 1, on leg[2].R3[1..2], ch 1 (6)", "R1: sc 6"])).toEqual(["leg[1].1", "leg[1].2", "body.1", "leg[2].1", "leg[2].2", "body.2"]));
  it.each([
    ["E_COUNT_MISMATCH", "R0: on leg[1].R3, ch 3, on leg[2].R3 (27)"],
    ["E_NO_TARGET", "R0: on leg[1].R2, on leg[2].R3"],
    ["E_UNKNOWN_REF", "R0: on leg.R3"],
    ["E_UNKNOWN_REF", "R0: on arm.R3"],
    ["E_NO_TARGET", "R0: on leg[1].R3, on leg[1].R3[4..6]"],
    ["E_MODE", "R0: ch 3, on leg[1].R3"],
    ["E_MODE", "R0: on leg[1].R3, sc 3"],
  ])("reports %s for `%s`", (code, line) => expect(body(line).diagnostics.filter((d) => d.code !== "W_UNSEWN_PART").map((d) => d.code)).toEqual([code]));
  it("asks for the right order of parts", () => {
    const d = compile(`${HEAD}part body (rounds spiral):\nR0: on leg.R1\nR1: sc 6\npart leg (rounds spiral):\nR1: mr 6\n`).diagnostics.find((q) => q.code !== "W_UNSEWN_PART");
    expect(d).toMatchObject({ code: "E_UNKNOWN_REF", hint: 'Move it above part "body".' });
  });
  it("is written out in every language", () => {
    const r = body("R0: on leg[1].R3, ch 3, on leg[2].R3 (30)", "R1: sc 30");
    expect(exportWritten(r, { terms: "us" })).toContain("- Rnd 0: join the pieces. The next round goes around round 3 of the leg 1, ch 3, round 3 of the leg 2, the other side of the ch (30)");
    expect(exportWritten(r, { terms: "pt" })).toContain("- Volta 0: unir as peças.");
  });
});

describe("rows on finished pieces", () => {
  const flat = (...lines: string[]) => compile(`${HEAD}part a (rows):\nR0: ch 11\nR1: skip 1, sc 10\nR2: tch 1, sc 10\nR3: tch 1, sc 4, leave\npart b (rows):\n${lines.join("\n")}\n`);
  it("goes back over the free stitches of a row", () => {
    const r = flat("R0: on a.R2[1..6] (6)", "R1: tch 1, sc 6", "R2: tch 1, sc 6"), p = r.pattern!;
    expect(r.diagnostics).toEqual([]);
    expect(p.stitches.filter((s) => s.part === "b" && s.row === 1 && s.counted).map((s) => p.stitches[s.anchors[0].stitch].indexInRow)).toEqual([6, 5, 4, 3, 2, 1]);
    // The other half of the same row shows the same side.
    const side = (part: string, n: number) => p.parts.find((q) => q.id === part)!.rows.find((q) => q.number === n)!.direction;
    expect([side("b", 1), side("b", 2)]).toEqual([side("a", 3), -side("a", 3)]);
    expect(exportWritten(r, { terms: "uk" })).toContain("- Row 0: join the yarn. The next row goes across row 2 of the a from stitch 1 to 6 (6)");
  });
  it("says which stitches are free", () => {
    const [d] = flat("R0: on a.R2[5..8]", "R1: tch 1, sc 4").diagnostics;
    expect(d).toMatchObject({ code: "E_NO_TARGET", message: "2 stitches of `a.R2[5..8]` have already been worked into.", hint: "Stitches 1..6 of that row are free." });
  });
  it("continues in the same way on a round", () => {
    const p = compile(`${HEAD}part a (rounds spiral):\nR1: mr 6\nR2: inc x6\npart b (rows):\nR0: on a.R2[2..5]\nR1: tch 1, sc 4\n`).pattern!;
    expect(p.stitches.filter((s) => s.part === "b" && s.counted).map((s) => p.stitches[s.anchors[0].stitch].indexInRow)).toEqual([2, 3, 4, 5]);
  });
});

describe("the sides of a piece", () => {
  const body = `${HEAD}part p (rows):\nR0: ch 9\nR1: skip 1, sc 8\nR2-R6: tch 1, sc 8\n`;
  const with_ = (rest: string) => compile(body + rest);
  const places = (r: ReturnType<typeof compile>, part: string) => { const p = r.pattern!; return p.stitches.filter((s) => s.part === part && s.row === 1 && s.counted).map((s) => { const b = p.stitches[s.anchors[0].stitch]; return `${b.row}.${b.indexInRow} ${s.anchors[0].site}`; }); };
  const border = "part b (rounds joined):\nR0: on p.R6, on side of p, on p.R0, on side of p (28)\nR1: tch 1, [(sc 3) in next, sc 7, (sc 3) in next, sc 5] x2, join\n";
  it("go on from where the last row ended, one place for each row", () => {
    const r = with_("part b (rows):\nR0: on side of p\nR1: tch 1, sc 6\npart c (rows):\nR0: on other side of p.R2..R4\nR1: tch 1, sc 3\n");
    expect(r.diagnostics).toEqual([]);
    expect(places(r, "b")).toEqual(["6.8 row-end", "5.1 row-start", "4.8 row-end", "3.1 row-start", "2.8 row-end", "1.1 row-start"]);
    expect(places(r, "c")).toEqual(["2.1 row-start", "3.8 row-end", "4.1 row-start"]);
    expect(exportWritten(r, { terms: "us" })).toContain("across the row ends along the other side of the p, rows 2 to 4 (3)");
  });
  it("let a round go all the way around, always on to the nearest corner", () => {
    const r = with_(border);
    expect(r.diagnostics).toEqual([]);
    const at = places(r, "b").filter((q, i, all) => q !== all[i - 1]);
    expect(at).toHaveLength(28);
    expect([at[0], at[7], at[8], at[13], at[14], at[21], at[22], at[27]]).toEqual(["6.8 top", "6.1 top", "6.1 row-start", "1.8 row-end", "0.1 underside", "0.8 underside", "1.1 row-start", "6.8 row-end"]);
  });
  it("carry a border that lies flat outside the piece", () => {
    const r = with_(border), p = r.pattern!, { positions: x, diagnostics } = simulate(p);
    expect(diagnostics).toEqual([]);
    const box = (part: string, k: number) => { const v = p.stitches.filter((s) => s.part === part && s.counted).map((s) => x[3 * s.id + k]); return [Math.min(...v), Math.max(...v)]; };
    for (const k of [0, 1]) { expect(box("b", k)[0]).toBeLessThan(box("p", k)[0] - 2); expect(box("b", k)[1]).toBeGreaterThan(box("p", k)[1] + 2); }
    for (const part of ["b", "p"]) expect(box(part, 2)[1] - box(part, 2)[0]).toBeLessThan(6);
  });
  it("close into a ring under a round, or where they are sewn", () => {
    const band = `${HEAD}part p (rows):\nR0: ch 7\nR1: skip 1, sc 6\nR2-R24: tch 1, blo sc 6\n`;
    const hat = "part h (rounds spiral):\nR0: on side of p (24)\nR1-R5: sc 24\n", seam = "shape:\nsew p.R24 to p.R0\n";
    const { stitchMm, rowMm } = compile(band).pattern!.contexts[0];
    for (const source of [band + hat + seam, band + hat, band + seam]) {
      const r = compile(source), p = r.pattern!, { positions: x, diagnostics } = simulate(p);
      expect([...r.diagnostics, ...diagnostics]).toEqual([]);
      const at = (i: number) => [0, 1, 2].map((k) => x[3 * i + k]), gap = (a: number, b: number) => Math.hypot(...at(a).map((v, k) => v - at(b)[k]));
      // Rows on opposite sides of the ring are a diameter apart.
      const mid = (n: number) => p.stitches.find((s) => s.part === "p" && s.row === n && s.indexInRow === 3)!.id;
      const across = (24 * rowMm) / Math.PI;
      expect(gap(mid(6), mid(18))).toBeGreaterThan(0.75 * across);
      expect(gap(mid(6), mid(18))).toBeLessThan(1.25 * across);
      if (source.includes("sew")) expect(gap(mid(24), mid(1))).toBeLessThan(3 * stitchMm);
    }
  });
  it("carry a round across two flat pieces from the right side, whichever way each was turned last", () => {
    const top = `${HEAD}part t (rounds joined):\nR1: ch 24, join\nR2-R3: tch 1, sc 24, join\npart f (rows):\nR0: on t.R3[1..10]\nR1-R4: tch 1, sc 10\npart g (rows):\nR0: on t.R3[13..22]\nR1-R5: tch 1, sc 10\n`;
    const r = compile(`${top}part b (rounds joined):\nR0: on f.R4, on g.R5 (20)\nR1-R4: tch 1, sc 20, join\n`);
    expect(r.diagnostics).toEqual([]);
    const at = places(r, "b");
    expect([at[0], at[9], at[10], at[19]]).toEqual(["4.10 top", "4.1 top", "5.1 top", "5.10 top"]);
    const p = r.pattern!, { positions: x, diagnostics } = simulate(p);
    expect(diagnostics).toEqual([]);
    // The round goes the same way around as the one at the top.
    const turn = (part: string, row: number) => {
      const s = p.stitches.filter((q) => q.part === part && q.row === row && q.counted).map((q) => [x[3 * q.id], x[3 * q.id + 2]]);
      return Math.sign(s.reduce((sum, [a, b], i) => { const [c, d] = s[(i + 1) % s.length]; return sum + a * d - b * c; }, 0));
    };
    expect(turn("b", 3)).toBe(turn("t", 3));
    expect(compile(`${top}part b (rounds joined):\nR0: on f.R4, on side of g\nR1: tch 1, sc 15, join\n`).diagnostics.map((d) => d.code)).toContain("E_UNSUPPORTED");
  });
  it("say once what is wrong", () => {
    for (const [rest, code, text] of [
      ["part b (rounds joined):\nR0: on p.R6, on side of p\nR1: tch 1, sc 14, join\n", "E_UNSUPPORTED", "on p.R6, on side of p"],
      ["part b (rows):\nR0: on side of p.R0..R5\nR1: tch 1, sc 5\n", "E_NO_TARGET", "Begin at R1"],
      ["part b (rows):\nR0: on side of p\nR1: tch 2, fpdc 6\n", "E_NO_TARGET", "plain stitch"],
      ["part b (rows):\nR0: on side of p, on side of p, on side of p\nR1: tch 1, sc 18\n", "E_NO_TARGET", "other side"],
    ]) {
      const errors = with_(rest).diagnostics.filter((d) => d.severity === "error");
      expect(errors.map((d) => d.code)).toEqual([code]);
      expect(errors[0].hint).toContain(text);
    }
  });
});

describe("the order of work", () => {
  const eyes = `${HEAD}part leg x2 (rounds spiral):\nR1: mr 6\nR2-R3: sc 6\npart body (rounds spiral):\nR0: on leg[1].R3, on leg[2].R3\nR1: sc 12\nR2: [sc, dec] x4\nR3: dec x4\nclose\npart hat (rounds spiral):\nR1: mr 6\nshape:\nstuff leg firm\nstuff body firm\nstuff hat light\neye 8mm on body.R1[2]\neye 8mm googly on body.R1[4]\nsew hat.R1 to body.R2\n`;
  it("stuffs and fastens eyes before the last way in is closed", () => {
    const r = compile(eyes);
    expect(r.diagnostics).toEqual([]);
    const text = exportWritten(r, { terms: "us" });
    expect(text).toContain("(4)\n- Fix one 8 mm eye to round 1 of the body at stitch 2.\n- Leg: stuff firmly.\n- Body: stuff firmly.\n\nCut the yarn");
    expect(text).toContain("## Finishing\n\n- Hat: stuff lightly.\n- Fix one 8 mm eye to round 1 of the body at stitch 4.\n- Sew hat");
  });
  it("can be followed one row at a time", () => {
    const r = compile(eyes), steps = workSteps(r, { terms: "us" }), n = r.pattern!.stitches.length;
    expect(steps.map((s) => s.id).slice(0, 9)).toEqual(["leg[1].R1", "leg[1].R2", "leg[1].R3", "leg[1].end", "leg[2].R1", "leg[2].R2", "leg[2].R3", "leg[2].end", "body.R0"]);
    expect(steps[6]).toMatchObject({ heading: "Leg 2 of 2", text: "Rnd 3: sc 6 (6)" });
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
    expect(steps.every((s, i) => i === 0 || s.madeTo >= steps[i - 1].madeTo)).toBe(true);
    expect(steps.every((s) => s.stitches.every((id) => id < s.madeTo))).toBe(true);
    expect(steps[steps.length - 1].madeTo).toBe(n);
  });
});

describe("counting through a row", () => {
  const moves = (source: string, id: string) => workSteps(compile(source), { terms: "us" }).find((s) => s.id === id)!.moves;
  const ball = (row: string) => moves(`${HEAD}part p (rounds spiral):\nR1: mr 6\nR2: inc x6\nR3: ${row}\n`, "p.R3");
  it("goes one stitch at a time, also within a repeat, an increase or a corner", () => {
    const m = ball("[sc 2, inc] around");
    expect(m.map((x) => x.text).slice(0, 4)).toEqual(["sc", "sc", "inc", "inc"]);
    expect(m.every((x) => x.stitches.length === 1)).toBe(true);
    expect(m[3].within).toEqual({ at: 2, of: 2, text: "inc" });
    expect(m[5]).toMatchObject({ run: { at: 2, of: 2 }, repeat: { at: 2, of: 4 } });
    expect(ball("sc 3, dec, skip 1, (dc 2, ch 1, dc 2) in next, sc 5").map((x) => x.text)).toEqual(["sc", "sc", "sc", "dec", "skip 1, dc in next st", "dc in next st", "ch", "dc in next st", "dc in next st", "sc", "sc", "sc", "sc", "sc"]);
  });
  it("gives every stitch of every example to one move", () => {
    for (const n of names("examples")) for (const s of workSteps(compile(read(`examples/${n}.skein`)), { terms: "us" })) {
      const p = compile(read(`examples/${n}.skein`)).pattern!;
      expect(s.moves.flatMap((m) => m.stitches), `${n} ${s.id}`).toEqual(s.stitches.filter((id) => !["ring", "cinch"].includes(p.stitches[id].kind)));
      // Falling back to bare stitches would lose the repeats.
      if (/\] x| around \(/.test(s.text) && s.moves.length) expect(s.moves.some((m) => m.repeat), `${n} ${s.id}`).toBe(true);
    }
  });
});

describe("holding the work", () => {
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  it("keeps the row in hand on top and works from right to left", () => {
    for (const n of ["ball", "disc", "cup", "swatch-sc", "granny"]) {
      const p = compile(read(`examples/${n}.skein`)).pattern!, x = simulate(p).positions;
      const at = (i: number) => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
      for (const s of p.stitches) {
        if (!s.counted || s.kind === "ch" || s.row < 2 || !s.anchors.length) continue;
        const v = workView(p, x, s.id), base = at(s.anchors[0].stitch);
        expect(dot(v.right, v.up)).toBeCloseTo(0);
        expect(dot(v.up, v.eye)).toBeCloseTo(0);
        if (["cup", "disc", "swatch-sc"].includes(n)) expect(dot(at(s.id).map((c, k) => c - base[k]), v.sky), `${n} ${s.row}.${s.indexInRow}`).toBeGreaterThan(0);
        const next = p.stitches[s.id + 1];
        if (next?.counted && next.row === s.row) expect(dot(at(next.id).map((c, k) => c - at(s.id)[k]), v.right), `${n} ${s.row}.${s.indexInRow}`).toBeLessThan(0);
      }
    }
  });
  it("keeps the finished fabric below the row, also while closing", () => {
    const p = compile(read("examples/ball.skein")).pattern!, x = simulate(p).positions, last = p.parts[0].rows.length;
    for (const r of p.parts[0].rows.filter((q) => q.number > 3)) for (const id of r.stitches.filter((i) => p.stitches[i].counted)) {
      const { sky } = workView(p, x, id), height = (i: number) => dot([x[3 * i], x[3 * i + 1], x[3 * i + 2]], sky);
      const under = p.stitches.filter((s) => s.row < r.number), mean = under.reduce((n, s) => n + height(s.id), 0) / under.length;
      expect(height(id), `${r.number} of ${last}`).toBeGreaterThan(mean);
    }
  });
  describe("a row taken apart", () => {
    type Phrase = NonNullable<ReturnType<typeof workSteps>[number]["phrases"]>[number];
    type Path = NonNullable<ReturnType<typeof workSteps>[number]["moves"][number]["path"]>;
    const said = (all: Phrase[]): string => all.map((p) => (p.lead ? `${p.text} ` : "") + (p.lead ? "" : (!p.phrases ? p.text : `${p.text && !p.place ? p.text : said(p.phrases)}${p.place ? ` ${p.text}` : ""}${p.times === undefined ? "" : " x"}`))).join(", ").replace(" , ", " ");
    const find = (all: Phrase[], [a, ...rest]: Path): Phrase | undefined => { const p = all.find((q) => !q.edge && q.item === a.item); return p && rest.length ? find(p.phrases!, rest) : p; };
    const nested = HEAD + "def shell = skip 2, (dc 5) in next, skip 2\npart p (rows):\n  R0: ch 37 (37)\n  R1: skip 1, sc 36 (36)\n  R2: tch 1, [[sc, hdc] x2, sc 2] x6 (36)\n  R3: tch 1, [sc, skip 2, (dc 2, ch 1, dc 2) in next, skip 2] x6 (36)\n  R4: tch 1, [sc, shell] x6 (36)\n  R5: tch 1, [sc 3, skip 1, (sc, [ch 1, sc] x1) in next, sc] x6 (42)\n  fasten off\n";
    it("says what its text says, and gives every move its phrase", () => {
      for (const [n, source] of [["nested", nested], ...names("examples").map((n) => [n, read(`examples/${n}.skein`)])]) for (const s of workSteps(compile(source), { terms: "us" })) {
        if (!s.phrases) continue;
        expect(said(s.phrases).replace(/[()]/g, ""), `${n} ${s.id}`).toBe(s.text.replace(/^[^:]*: /, "").replace(/ \(\d+\)$/, "").replace(/[[\]()]/g, "").replace(/ x\d+| (?:around|across)(?= \(|, |$)/g, " x"));
        for (const m of s.moves) expect(find(s.phrases, m.path!), `${n} ${s.id} ${m.text}`).toBeDefined();
      }
    });
    it("goes as deep as the pattern does", () => {
      const row = (n: number) => workSteps(compile(nested), { terms: "us" }).find((s) => s.id === `p.R${n}`)!;
      expect(row(2).phrases![1]).toMatchObject({ times: 6, phrases: [{ times: 2, phrases: [{ text: "sc" }, { text: "hdc" }] }, { text: "sc 2" }] });
      expect(row(2).moves[4].path).toEqual([{ item: 1, at: 1, of: 6 }, { item: 0, at: 2, of: 2 }, { item: 1 }]);
      expect(row(3).phrases![1].phrases).toEqual([
        { text: "sc", item: 0 }, { text: "skip 2", skip: 2, item: 2, edge: "first" },
        { text: "in next st", item: 2, place: true, phrases: [{ text: "dc 2", item: 0 }, { text: "ch 1", item: 1 }, { text: "dc 2", item: 2 }] },
        { text: "skip 2", skip: 2, item: 2, edge: "last" },
      ]);
      expect(row(5).phrases![1].phrases![2]).toMatchObject({ place: true, phrases: [{ text: "sc" }, { times: 1, phrases: [{ text: "ch 1" }, { text: "sc" }] }] });
    });
  });
  it("does not flip a flat piece over at a row of fans, or tip it at the ends of a row", () => {
    const whole = compile(HEAD + "part p (rows):\n  R0: ch 37 (37)\n  R1: skip 1, sc 36 (36)\n  R2-R8: tch 1, sc 36 (36)\n  R9: tch 1, [sc, skip 2, (dc 7) in next, skip 2] x6 (48)\n  R10: tch 1, sc 48 (48)\n  R11: tch 2, [dc3tog in next, ch 1, skip 1] x24 (48)\n  R12: tch 1, sc 48 (48)\n  fasten off\n");
    expect(whole.diagnostics).toEqual([]);
    for (const step of workSteps(whole, { terms: "us" }).filter((s) => s.moves.length && s.id !== "p.R0")) {
      const hand = inHand(whole, step)!, p = hand.result.pattern!, x = simulate(p).positions, line = step.stitches.map((i) => hand.id(i)!);
      const middle = (ids: number[], v: readonly number[]) => ids.reduce((n, i) => n + dot([x[3 * i], x[3 * i + 1], x[3 * i + 2]], [...v]), 0) / ids.length;
      const under = p.stitches.filter((s) => s.row < p.stitches[line[0]].row).map((s) => s.id), views = step.moves.filter((m) => m.stitches.length).map((m) => workView(p, x, hand.id(m.stitches[0])!));
      for (const [i, v] of views.entries()) {
        expect(middle(line, v.up), `${step.id} ${i}`).toBeGreaterThan(middle(under, v.up));
        // At most 45 degrees from how the row is held at its start.
        expect(dot([...v.up], [...views[0].up]), `${step.id} ${i}`).toBeGreaterThan(0.7);
      }
    }
  });
  it("looks at a wall from above, never from below", () => {
    for (const [n, part, from] of [["cup", "cup", 6], ["bear", "head", 7], ["cat", "body", 1], ["cat", "tail", 2], ["ball", "ball", 6]] as const) {
      const p = compile(read(`examples/${n}.skein`)).pattern!, x = simulate(p).positions, at = (i: number) => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
      for (const r of p.parts.find((q) => q.id === part)!.rows.filter((q) => q.number >= from)) {
        const line = r.stitches.filter((i) => p.stitches[i].counted);
        for (const [i, id] of line.entries()) {
          // The far side of the round shows above the near side.
          const { up } = workView(p, x, id), far = line[(i + Math.floor(line.length / 2)) % line.length];
          expect(dot(at(far), up), `${n} ${part} ${r.number}.${i + 1}`).toBeGreaterThan(dot(at(id), up));
        }
      }
    }
  });
  it("never has the stitch in hand at the bottom, not even in a shallow bowl", () => {
    for (const [n, part] of [["bear", "head"], ["ball", "ball"], ["cup", "cup"], ["beanie", "hat"]]) {
      const whole = compile(read(`examples/${n}.skein`));
      for (const step of workSteps(whole, { terms: "us" }).filter((s) => s.id.startsWith(`${part}.R`) && s.moves.length > 5)) {
        const hand = inHand(whole, step)!, p = hand.result.pattern!, x = simulate(p).positions, at = (i: number) => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
        const id = hand.id(step.moves[3].stitches[0])!, { up } = workView(p, x, id), mean = [0, 1, 2].map((k) => p.stitches.reduce((sum, s) => sum + x[3 * s.id + k], 0) / p.stitches.length);
        const height = dot(at(id).map((v, k) => v - mean[k]), up);
        const low = Math.min(...p.stitches.map((s) => dot(at(s.id).map((v, k) => v - mean[k]), up)));
        expect(height, `${n} ${step.id}`).toBeGreaterThan(0.5 * low);
      }
    }
  });
  it("turns the piece over between rows, but not between rounds", () => {
    const eye = (n: string, row: number) => { const p = compile(read(`examples/${n}.skein`)).pattern!, x = simulate(p).positions; return workView(p, x, p.stitches.find((s) => s.row === row && s.indexInRow === 9)!.id).eye; };
    expect(dot(eye("swatch-sc", 6), eye("swatch-sc", 7))).toBeLessThan(0);
    expect(dot(eye("disc", 5), eye("disc", 6))).toBeGreaterThan(0.5);
  });
});

describe("yarn", () => {
  const swatch = (st: string, rows: number, more = "") => yarnNeeds(compile(`${HEAD}yarn b: worsted #000000\n${more}part p (rows):\nR0: ch 41\nR1: skip 1, ${st} 40\nR2-R${rows}: tch 1, ${st} 40\n`).pattern!);
  it("covers an area with less yarn in dc than in sc, as measured", () => {
    const [sc] = swatch("sc", 80), [dc] = swatch("dc", 40);
    expect(dc.metres / sc.metres).toBeGreaterThan(0.74);
    expect(dc.metres / sc.metres).toBeLessThan(0.84);
  });
  it("is told per colour, and leaves out a yarn that is not crocheted with", () => {
    expect(swatch("sc", 2).map((y) => y.yarn)).toHaveLength(1);
    const two = yarnNeeds(compile(`${HEAD}yarn b: worsted #000000\npart p (rounds spiral):\nR1: mr 6\nR2: color b, inc x6\n`).pattern!);
    expect(two).toHaveLength(2);
    expect(two[1].yarn).toBe("b");
  });
});

describe("patterns with errors", () => {
  const src = (head: string, extra = "") => `${HEAD}part head (rounds spiral):\nR1: mr 6\nR2: inc x6\n${head}\nclose\npart leg x2 (rounds spiral):\nR1: mr 6\nR2-R4: sc 6\nfasten off\npart body (rounds spiral):\nR0: on leg[1].R4, ch 2, on leg[2].R4\nR1: sc around\n${extra}shape:\nstuff head firm\nsew leg[1].R4 to head.R2\n`;
  const of = (source: string) => { const s = salvage(compile(source)); return s && { text: missingText(s.missing), rows: s.result.pattern!.parts.map((p) => `${p.id} ${p.rows.length}`) }; };
  it("show each part up to its first mistake", () => {
    expect(of(src("R3: sc 12"))).toBeUndefined();
    expect(of(src("R3: sc 13\nR4: sc 12"))).toEqual({ text: "head from R3", rows: ["head 2", "leg[1] 4", "leg[2] 4", "body 2"] });
    expect(of(src("R3: sc 12\nR4: scc 12\nR5: sc 12", "R2: sc 5\n"))).toEqual({ text: "head from R4 and body from R2", rows: ["head 3", "leg[1] 4", "leg[2] 4", "body 2"] });
    expect(of(src("Rnd 3: sc 12"))!.text).toBe("head from R3");
  });
  it("leave out parts that stand on what is missing", () => {
    expect(of(src("R3: sc 12").replace("R2-R4: sc 6", "R2-R3: sc 6\nR4: sc 7"))).toEqual({ text: "leg from R4 and body", rows: ["head 3", "leg[1] 3", "leg[2] 3"] });
  });
  it("can be read and followed as far as they go", () => {
    for (const s of [src("R3: sc 13\nR4: sc 12"), src("R3: sc 12").replace("R2-R4: sc 6", "R2-R3: sc 6\nR4: sc 7")]) {
      const { result } = salvage(compile(s))!;
      expect(exportWritten(result, { terms: "us" })).toMatch(/Rnd 2: inc x6 \(12\)/);
      expect(workSteps(result, { terms: "us" }).length).toBeGreaterThan(5);
    }
  });
  it("are still drawn when the mistake is in the header or a cue", () => {
    expect(of(src("R3: sc 12").replace(/hook.*\n/, ""))).toMatchObject({ text: "" });
    expect(of(src("R3: sc 12") + "stuff head very\n")).toMatchObject({ text: "" });
    expect(of("nonsense")).toBeUndefined();
    expect(of(src("R3: sc 12\nR4: (sc 300000) in next, sc 11"))).toBeUndefined();
    expect(renderOp(src("R3: sc 13"))).toMatchObject({ ok: false, missing: "head from R3", images: [{ view: "model" }] });
  });
});

describe("the yarn and the symbols", () => {
  const at = (source: string, look: "yarn" | "clear" | "symbols") => { const p = compile(source).pattern!, x = simulate(p).positions; return { p, x, t: tubes(p, look)(x) }; };
  const odd = `${HEAD}part p (rows):\nR0: ch 13\nR1: skip 1, sc 12\nR2: tch 1, hdc 12\nR3: tch 2, [fpdc, bpdc] x6\nR4: tch 1, blo sc 12\nR5: tch 1, [sc 2, bobble] x4\nR6: tch 3, tr 10, dc2tog\nR7: tch 1, slst, dc3tog in next, sc 9\n`;
  it.each([...names("examples"), "odd ones"])("are smooth tubes of finite size, for every stitch of %s", (name) => {
    const source = name === "odd ones" ? odd : read(`examples/${name}.skein`);
    { const p = compile(source).pattern!, x = simulate(p).positions, beside = new Map(p.strands.flatMap((q) => q.stitches.map((id, i): [number, number[]] => [id, [q.stitches[i - 1] ?? id, q.stitches[i + 1] ?? id]]))); const near = p.stitches.map((s) => [s.id, ...(beside.get(s.id) ?? []), ...s.anchors.flatMap((a) => [a.stitch, ...p.stitches[a.stitch].anchors.map((b) => b.stitch)])]); for (const look of ["yarn", "clear", "symbols"] as const) {
      const t = tubes(p, look)(x);
      expect(t.at.every(Number.isFinite) && t.across.every(Number.isFinite)).toBe(true);
      const drawn = new Set(t.stitch);
      expect(p.stitches.filter((s) => s.kind !== "ring" && s.kind !== "cinch" && !drawn.has(s.id)).map((s) => `${s.part} R${s.row} ${s.kind}`)).toEqual([]);
      // Everything stays close to the stitch it belongs to, or to those the yarn comes from and goes to.
      const w = p.contexts[0].stitchMm;
      for (let i = 0; i < t.count; i++) {
        const s = p.stitches[t.stitch[i]];
        let far = Infinity;
        for (const q of near[s.id]) { const a = t.at[4 * i] - x[3 * q], b = t.at[4 * i + 1] - x[3 * q + 1], c = t.at[4 * i + 2] - x[3 * q + 2]; far = Math.min(far, Math.sqrt(a * a + b * b + c * c)); }
        if (far >= 4 * w) expect.fail(`${source.slice(0, 60)} ${look} ${s.part} R${s.row} ${s.kind} is ${(far / w).toFixed(1)} widths away`);
      }
    } }
  });
  it("follow one unbroken strand through each piece", () => {
    const { p, t } = at(read("examples/ball.skein"), "yarn");
    // The strand, the magic ring, and the end that closes the last round.
    expect([...t.joined].filter((j) => !j)).toHaveLength(p.strands.length + 2);
  });
  it("have the same samples whatever the shape", () => {
    const { p, x } = at(read("examples/bear.skein"), "yarn"), f = tubes(p, "yarn");
    const flat = f(new Float32Array(x.length)), stitches = [...flat.stitch];
    expect([...f(x).stitch]).toEqual(stitches);
    expect(flat.at.every(Number.isFinite)).toBe(true);
  });
  it("press yarn flat where it touches, and do not let it run through itself", () => {
    const { p, x } = at(read("examples/swatch-dc.skein"), "yarn"), { at: a, across, room, joined, count } = tubes(p, "yarn")(x), reach = room!.pressed;
    const v = (i: number, from: Float32Array) => [from[4 * i], from[4 * i + 1], from[4 * i + 2]], minus = (q: number[], r: number[]) => q.map((c, k) => c - r[k]);
    const loose = Array.from({ length: count }, (_, i) => i).filter((i) => reach.subarray(8 * i, 8 * i + 8).some((r) => r > 0.99)).length;
    expect(loose).toBeGreaterThan(0.5 * count);          // full on the side where nothing is
    let inside = 0, points = 0;
    for (let i = 5; i < count - 1; i += 41) {
      const t = minus(v(i + 1, a), v(i - 1, a)), l = Math.hypot(...t), [tx, ty, tz] = t.map((c) => c / l), s = v(i, across), b = [ty * s[2] - tz * s[1], tz * s[0] - tx * s[2], tx * s[1] - ty * s[0]];
      if (!joined[i] || !joined[i - 1] || a[4 * i + 3] < 0.8 * a[4 * 20 + 3]) continue;
      for (let k = 0; k < 8; k++) {
        const out = reach[8 * i + k] * a[4 * i + 3], spot = v(i, a).map((c, q) => c + out * (Math.cos((k * Math.PI) / 4) * s[q] + Math.sin((k * Math.PI) / 4) * b[q]));
        points++;
        // Nearer to the middle of other yarn than to its own means that it went through.
        for (let j = 0; j < count; j++) {
          const dx = a[4 * j] - spot[0], dy = a[4 * j + 1] - spot[1], dz = a[4 * j + 2] - spot[2];
          if (dx * dx + dy * dy + dz * dz < (0.85 * out) ** 2 && Math.abs(across[4 * j + 3] - across[4 * i + 3]) > 4 * a[4 * i + 3]) { inside++; break; }
        }
      }
    }
    expect(points).toBeGreaterThan(1000);
    expect(inside / points).toBeLessThan(0.05);
  });
  it("wind once around the post for each yarn over", () => {
    const row = (k: string, tch: number) => `${HEAD}part p (rows):\nR0: ch 12\nR1: skip 1, sc 11\nR2: tch ${tch}, ${k} 11\n`;
    const samples = (k: string, tch: number) => { const { p, t } = at(row(k, tch), "yarn"), s = p.stitches.find((q) => q.kind === k && q.row === 2 && q.indexInRow === 5)!; return [...t.stitch].filter((id) => id === s.id).length; };
    const [sc, dc, tr, dtr] = [["sc", 1], ["dc", 3], ["tr", 4], ["dtr", 5]].map(([k, n]) => samples(k as string, n as number));
    expect(dc).toBeGreaterThan(sc); expect(tr - dc).toBe(dtr - tr);
  });
  it("make a picture that other programs can read", () => {
    const p = compile(read("examples/disc.skein")).pattern!, svg = renderSvg(p, simulate(p), { view: "preview", width: 200 });
    const png = Buffer.from(/base64,([^"]+)/.exec(svg)![1], "base64"), [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    let at = 8; const data: Buffer[] = [];
    while (at < png.length) { const n = png.readUInt32BE(at), name = png.toString("latin1", at + 4, at + 8); expect(png.readUInt32BE(at + 8 + n)).toBe(crc32(png.subarray(at + 4, at + 8 + n))); if (name === "IDAT") data.push(png.subarray(at + 8, at + 8 + n)); at += n + 12; }
    expect(w).toBe(200);
    expect(inflateSync(Buffer.concat(data))).toHaveLength(h * (3 * w + 1));
  });
});

describe("crossed stitches", () => {
  const row = (r: string) => `${HEAD}part p (rows):\nR0: ch 9\nR1: skip 1, sc 8\nR2: tch 3, ${r}\n`;
  const feet = (r: string) => { const p = compile(row(r)).pattern!; return Array.from({ length: 8 }, (_, i) => into(p, 2, i + 1)[0]); };
  it("go back to what was skipped, the latest first", () => {
    expect(feet("dc 2, skip 2, fptr 2, fptr 2 in skipped, dc 2")).toEqual([8, 7, 4, 3, 6, 5, 2, 1]);
    expect(feet("skip 2, skip 1, fptr 2, dc in skipped behind, fptr 2 in skipped, dc 3")).toEqual([5, 4, 6, 8, 7, 3, 2, 1]);
    expect(feet("[skip 1, dc, dc in skipped] x4")).toEqual([7, 8, 5, 6, 3, 4, 1, 2]);
  });
  it("say which one lies in front", () => {
    const laps = (r: string) => compile(row(r)).pattern!.stitches.filter((s) => s.row === 2 && s.counted).map((s) => s.lap);
    expect(laps("skip 1, dc, dc in skipped, skip 1, dc, dc in skipped behind, skip 1, bpdc, bpdc in skipped, dc 2")).toEqual([undefined, 1, undefined, -1, undefined, -1, undefined, undefined]);
  });
  it("need a skipped stitch each", () => {
    expect(codes(row("skip 1, dc, dc 2 in skipped, dc 6"))).toEqual(["E_NO_TARGET:8"]);
    expect(codes(row("dc in skipped, dc 8"))).toEqual(["E_NO_TARGET:8"]);
  });
  it("lie as flat and as wide as plain ones, without strain", () => {
    const size = (r: string) => simulate(compile(row(r).replace("R2: tch 3", "R2: tch 1, sc 8\nR3: tch 3")).pattern!);
    const plain = size("dc 8").measurements, cable = size("dc 2, skip 2, fptr 2, fptr 2 in skipped, dc 2").measurements;
    expect(cable.boundsCm.x).toBeCloseTo(plain.boundsCm.x, 0);
    expect(cable.strainMax).toBeLessThan(0.05);
  });
  it("are explained in every convention", () => {
    const r = compile(row("skip 1, dc, dc in skipped behind, dc 6"));
    for (const terms of ["us", "uk", "pt"] as const) expect(exportWritten(r, { terms })).toMatch(/skipped st\(s\), behind|saltados, por trás/);
  });
});

describe("colour charts", () => {
  const F = `pattern "F"\nyarn w: worsted #ffffff\nyarn r: worsted #ff0000\nhook 4mm\ngauge 20 sc x 22 rows = 10cm\ngrid f: "." w, "x" r\n"xxx"\n"x.."\n"xx."\n"x.."\n`;
  const colours = (p: Pattern) => p.parts[0].rows.map((r) => r.stitches.filter((id) => p.stitches[id].counted).map((id) => (p.contexts[p.stitches[id].context].yarns[0] === "r" ? "x" : ".")).join(""));
  it("read odd lines from the right and even ones from the left in rows", () => {
    const p = compile(`${F}part p (rows):\nR0: ch 5\nR1: skip 1, sc 4\nR2-R5: tch 1, sc grid f, sc\n`).pattern!;
    expect(colours(p).slice(2)).toEqual(["..x.", "xx..", "..x.", "xxx."]);
  });
  it("read every line from the right in rounds, and begin again after the top", () => {
    const p = compile(`${F}part p (rounds spiral):\nR1: mr 6\nR2-R6: [sc grid f] x2\n`).pattern!;
    expect(colours(p).slice(1)).toEqual(["..x..x", ".xx.xx", "..x..x", "xxxxxx", "..x..x"]);
  });
  it.each([[true, 1], [false, 2]])("show the picture the right way round (odd: %s)", (_, first) => {
    const p = compile(`${F}part p (rows):\nR0: ch 4\nR1: ${first === 1 ? "skip 1, sc grid f" : "skip 1, sc 3"}\n${first === 1 ? "R2-R4" : "R2-R5"}: tch 1, sc grid f\n`).pattern!;
    const x = simulate(p).positions, c = cameraFor(p, x, "front"), at = (id: number, d: readonly number[]) => d[0] * x[3 * id] + d[1] * x[3 * id + 1] + d[2] * x[3 * id + 2];
    const picture = p.parts[0].rows.slice(first).map((r) => r.stitches.filter((id) => p.stitches[id].counted)).sort((a, b) => at(b[0], c.up) - at(a[0], c.up))
      .map((row) => row.sort((a, b) => at(a, c.right) - at(b, c.right)).map((id) => (p.contexts[p.stitches[id].context].yarns[0] === "r" ? "x" : ".")).join(""));
    expect(picture).toEqual(["xxx", "x..", "xx.", "x.."]);
  });
  it("are spelled out row by row, also for following along", () => {
    const r = compile(`${F}part p (rows):\nR0: ch 6\nR1: skip 1, sc 5\nR2-R3: tch 1, sc, sc grid f, sc\n`), text = exportWritten(r, { terms: "us" });
    expect(text).toContain("Row 2: ch 1, turn, sc 3 in w, sc 1 in r, sc 1 in w (5)");
    expect(text).toContain("Row 3: ch 1, turn, sc 1 in w, sc 2 in r, sc 2 in w (5)");
    const steps = workSteps(r, { terms: "us" }), moves = steps.find((s) => s.id === "p.R3")!.moves;
    expect(moves.map((m) => m.text)).toEqual(["ch", "sc in w", "sc in r", "sc in r", "sc in w", "sc in w"]);
    expect(moves[3].run).toEqual({ at: 2, of: 2 });
  });
  it.each([
    [`${F}"xx"\npart p (rows):\nR0: ch 3\n`, "E_SYNTAX:11"], [`${F}"x?x"\npart p (rows):\nR0: ch 3\n`, "E_SYNTAX:11"],
    [`${F}part p (rows):\nR0: ch 4\nR1: skip 1, sc grid g\n`, "E_UNKNOWN_REF:13"], [`${F}part p (rows):\nR0: ch 5\nR1: skip 1, sc grid f\n`, "E_ROW_UNDERRUN:13"],
    [`${F}part p (rows):\nR0: ch 4\nR1: skip 1, inc grid f\n`, "E_SYNTAX:13"], [F.replace('"x" r', '"x" red') + "part p (rows):\nR0: ch 3\n", "E_UNKNOWN_REF:6"],
  ])("report mistakes where they are", (source, code) => { expect(codes(source)[0]).toBe(code); });
});

describe("reading aloud", () => {
  it("says abbreviations in full", () => {
    for (const [text, terms, said] of [
      ["Rnd 4: [sc 2, inc] x6 (24)", "us", "round 4: single crochet 2, increase, 6 times, 24"],
      ["dc", "uk", "double crochet"], ["sc2tog", "us", "single crochet 2 together"],
      ["join with sl st in first st", "us", "join with slip stitch in first stitch"],
      ["(dc 2, ch 2, dc 2) in next ch-sp", "us", "double crochet 2, chain 2, double crochet 2, in next chain space"],
      ["Volta 4: [2 pb, aum] x6 (24)", "pt", "volta 4: 2 ponto baixo, aumento, 6 vezes, 24"],
      ["Place the eyes now.", "us", "Place the eyes now."],
    ] as const) expect(spoken(text, terms)).toBe(said);
  });
  it("leaves no abbreviation or bracket in the examples", () => {
    for (const n of names("examples")) for (const s of workSteps(compile(read(`examples/${n}.skein`)), { terms: "us" }))
      for (const t of [s.text, ...s.moves.map((m) => m.text)]) expect(spoken(t, "us"), t).not.toMatch(/[[\]()]|,,|\b(ch|sc|hdc|dc|tr|st|inc|dec|blo|flo|sp|Rnds?|x\d+)\b/);
  });
});

describe("notes between rows", () => {
  const src = `${HEAD}part p (rounds spiral):\n  note "Leave a long tail."\n  R1: mr 6\n  R2-R3: sc 6\n  note "Place the eyes now."  # as in the photo\n  note "Fill it."\n  R4: sc 6\n  close\n  note "Weave in the end."\n`;
  it("are steps of their own, and make nothing", () => {
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    const steps = workSteps(r, { terms: "us" });
    expect(steps.map((s) => s.id)).toEqual(["p.start.note1", "p.R1", "p.R2", "p.R3", "p.R3.note1", "p.R3.note2", "p.R4", "p.end", "p.end.note1"]);
    expect(steps[4]).toMatchObject({ text: "Place the eyes now.", stitches: [], moves: [], madeTo: steps[3].madeTo });
  });
  it("are in the written pattern, at their place", () => {
    const lines = exportWritten(compile(src), { terms: "us" }).split("\n"), at = (t: string) => lines.findIndex((l) => l.includes(t));
    const order = ["Leave a long tail.", "Rnd 1:", "Rnds 2-3:", "Place the eyes now.", "Fill it.", "Rnd 4:", "Cut the yarn", "Weave in the end."].map(at);
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  it("stay with the rows that are drawn", () => {
    expect(workSteps(excerpt(compile(src), "p.R2"), { terms: "us" }).map((s) => s.id)).toEqual(["p.start.note1", "p.R1", "p.R2", "p.end"]);
  });
  it("need text in quotes", () => {
    for (const bad of ["note", "note hello", 'note ""', 'note "a" b', 'note "a'])
      expect(codes(`${HEAD}part p (rounds spiral):\nR1: mr 6\n${bad}\nR2: sc 6\n`), bad).toEqual(["E_SYNTAX:7"]);
  });
});

describe("one part by itself", () => {
  const whole = (name: string) => compile(read(`examples/${name}.skein`));
  const rows_ = (r: ReturnType<typeof compile>) => r.pattern!.parts.map((p) => `${p.id} ${p.rows.length}`);
  it("comes without the others, up to the row that is named", () => {
    const r = whole("bear");
    expect(rows_(excerpt(r, "ear[2]"))).toEqual(["ear[1] 4"]);
    expect(rows_(excerpt(r, "head.R7"))).toEqual(["head 7"]);
    expect(excerpt(r, "head.R7").pattern!.cues.map((c) => c.type)).toEqual(["view"]);
    expect(excerpt(r, "head").pattern!.cues.map((c) => c.type)).toEqual(["stuff", "view"]);
    expect(rows_(r)).toEqual(["head 15", "ear[1] 4", "ear[2] 4"]);
  });
  it("brings the pieces it stands on", () => {
    expect(rows_(excerpt(whole("cat"), "body.R2")).slice(0, 2).map((t) => t.split(" ")[0])).toEqual(["leg[1]", "leg[2]"]);
  });
  it("is open while it is worked", () => {
    const src = read("examples/ball.skein"), size = (of?: string) => simulateOp(src, { of }).measurements!.boundsCm;
    expect(size("ball.R4").y).toBeLessThan(size().y / 2);
  });
  it("needs a part or a row", () => {
    const src = read("examples/bear.skein");
    for (const of of ["", "nose", "head.R99", "head.R4[2]", "head.R4 x"]) expect(renderOp(src, { of }), of).toMatchObject({ ok: false, images: [] });
  });
});

describe("the page to print", () => {
  it("has the picture, a box for each step, and no markup from the file", () => {
    const page = pageOp(`${HEAD.replace(/pattern "[^"]*"/, 'pattern "<img src=x> & co"')}part p (rounds spiral):\nR1: mr 6\nR2: inc x6\n`).text!;
    expect(page).toContain("<h1>&lt;img src=x&gt; &amp; co</h1>");
    expect(page).not.toContain("<img");
    expect(page.match(/<svg/g)).toHaveLength(1);
    expect(page.match(/<li class="do">/g)).toHaveLength(2);
    expect(page).toContain('<li class="do">Rnd 2: inc x6 (12)</li>');
  });
});

describe("post stitches", () => {
  const rib = (row: string) => compile(`${HEAD}part p (rows):\nR0: ch 14\nR1: skip 2, dc 12\nR2: ${row}\n`);
  it("go around the stitch below, from the front or the back", () => {
    const r = rib("tch 2, [fpdc 2, bpdc] x3, fpdc2tog, (fpdc, dc) in next"), p = r.pattern!;
    expect(r.diagnostics).toEqual([]);
    const made = p.stitches.filter((s) => s.row === 2 && s.counted);
    expect(made.map((s) => s.anchors[0].site[0])).toEqual([..."ffbffbffbfft"]);
    expect(made[9].anchors.map((a) => a.site)).toEqual(["front-post", "front-post"]);
    expect(exportWritten(r, { terms: "uk" })).toContain("[fptr 2, bptr] x3, fptr2tog, (fptr, tr) in next st");
    expect(exportWritten(r, { terms: "us" })).toContain("- fpdc: double crochet around the post, from the front");
  });
  it("need a post, and take no loop", () => {
    expect(rib("tch 2, blo fpdc 12").diagnostics[0]).toMatchObject({ code: "E_SYNTAX", hint: "Write `fpdc` without `blo`." });
    expect(compile(`${HEAD}part p (rows):\nR0: ch 13\nR1: skip 1, [sc, ch 1, skip 1] x6\nR2: tch 1, fpdc 12\n`).diagnostics[0].code).toBe("E_NO_TARGET");
    expect(rib("tch 2, fpslst 12").diagnostics[0].code).toBe("E_UNKNOWN_STITCH");
  });
  it("stand out of the fabric on the same side in every row", () => {
    const p = compile(`${HEAD}part p (rows):\nR0: ch 26\nR1: skip 2, dc 24\nR2-R11: tch 2, [fpdc 2, bpdc 2] x6\n`).pattern!, { positions: x } = simulate(p);
    const depth = (row: number, at: number[]) => { const ids = p.stitches.filter((s) => s.row === row && at.includes((s.indexInRow - 1) % 4)); return ids.reduce((n, s) => n + x[3 * s.id + 2], 0) / ids.length; };
    const relief = (row: number) => depth(row, [0, 1]) - depth(row, [2, 3]);
    // Turned work: the front of one row is the back of the next, and the columns swap with it.
    for (const row of [5, 6, 7, 8]) expect(Math.abs(relief(row)), `${row}`).toBeGreaterThan(1);
    expect(relief(5) * relief(7)).toBeGreaterThan(0);
    expect(relief(5) * relief(6)).toBeLessThan(0);
  });
});

describe("a round that starts in a space", () => {
  const granny = (r2: string, mode = "rounds joined") => compile(`${HEAD}part p (${mode}):\nR0: ch 4, join\nR1: tch 3 as dc, dc 2 in ring, ch 2, [dc 3 in ring, ch 2] x3, join (20)\nR2: ${r2}\nshape:\nlay p\n`);
  const corners = "[(dc 3, ch 2, dc 3) in sp, ch 1] x3, join";
  it("puts the turning chain in the group, as a classic granny square does", () => {
    const r = granny(`(tch 3 as dc, dc 2, ch 2, dc 3) in sp, ch 1, ${corners} (36)`), p = r.pattern!;
    expect(r.diagnostics).toEqual([]);
    const made = p.stitches.filter((s) => s.row === 2 && s.counted && s.anchors.length);
    expect(made.slice(0, 7).map((s) => p.stitches[s.anchors[0].stitch].indexInRow)).toEqual([4, 4, 4, 5, 5, 5, 9]);
    expect(exportWritten(r, { terms: "us" })).toContain("sl st to the next ch-sp, (ch 3 (counts as dc), dc 2, ch 2, dc 3) in next ch-sp, ch 1, [(dc 3, ch 2, dc 3) in next ch-sp, ch 1] x3");
    const step = workSteps(r, { terms: "us" }).find((s) => s.text.startsWith("Rnd 2"))!;
    expect(step.moves.slice(0, 9).map((m) => m.within?.at)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, undefined]);
    expect(step.moves.slice(0, 4).map((m) => m.text)).toEqual(["sl st to the next ch-sp, ch 3 (counts as dc) in next ch-sp", "dc in next ch-sp", "dc in next ch-sp", "ch"]);
    const { measurements, diagnostics } = simulate(p);
    expect(diagnostics).toEqual([]);
    expect(measurements.strainMax).toBeLessThan(0.1);
    expect(Math.abs(measurements.boundsCm.x / measurements.boundsCm.z - 1)).toBeLessThan(0.15);
  });
  it("takes chains that do not count as well", () => {
    const made = granny(`(tch 1, sc, ch 2, sc) in sp, [(sc, ch 2, sc) in sp] x3, join (16)`);
    expect(made.diagnostics).toEqual([]);
  });
  it("only has it at the very start", () => {
    for (const row of [`(dc, tch 3 as dc) in sp, ${corners}`, `dc 3, (tch 3 as dc, dc) in sp, ${corners}`, `[(tch 3 as dc, dc) in sp] x4, join`])
      expect(granny(row).diagnostics[0], row).toMatchObject({ code: "E_MODE" });
  });
});

describe("bobbles", () => {
  it("are one stitch that stands out, on the side its kind goes to", () => {
    const of = (mode: string, start: string, row: string) => compile(`${HEAD}part p (${mode}):\n${start}\n${row}\n`);
    const r = of("rows", "R0: ch 9", "R1: skip 1, [bobble, sc] x2, dc4popcorn, hdc4puff, (popcorn, ch 1, sc) in next, sc"), made = r.pattern!.stitches.filter((s) => s.row === 1 && s.legs);
    expect(r.diagnostics).toEqual([]);
    expect(made.map((s) => [s.kind, s.legs, s.pops])).toEqual([["dc", 5, -1], ["dc", 5, -1], ["dc", 4, 1], ["hdc", 4, 0], ["dc", 5, 1]]);
    expect(of("rounds spiral", "R1: mr 6", "R2: bobble 6").pattern!.stitches.at(-1)!.pops).toBe(1);
    const us = exportWritten(r, { terms: "us" });
    expect(us).toContain("[5-dc bobble, sc] x2, 4-dc popcorn, 4-hdc puff, (5-dc popcorn, ch 1, sc) in next st, sc");
    expect(us).toContain("- 5-dc bobble: 5 dc into one stitch, closed together as one");
    expect(of("rows", "R0: ch 9", "R1: skip 1, bo 8").diagnostics[0].hint).toContain("`bobble`");
  });
  it("leave the row they are in as tall as it is", () => {
    const size = (row: string) => { const p = compile(`${HEAD}part p (rows):\nR0: ch 13\nR1-R9: ${row}\n`.replace("R1-R9", "R1: skip 1, sc 12\nR2-R9")).pattern!; return simulate(p).measurements; };
    const plain = size("tch 1, sc 12"), dotted = size("tch 1, [sc 2, bobble] x4");
    for (const k of ["x", "y"] as const) expect(Math.abs(dotted.boundsCm[k] / plain.boundsCm[k] - 1)).toBeLessThan(0.05);
  });
});

describe("bobbles in pictures", () => {
  it("are a ball, with an eye on top of it and not inside", () => {
    const p = compile(`${HEAD}part p (rounds spiral):\nR1: mr 6\nR2: inc x6\nR3: [sc, inc] x6\nR4-R5: sc 18\nR6: sc 8, dc4bobble, sc 9\nR7-R8: sc 18\nshape:\nstuff p firm\neye 4mm on p.R6[9]\n`).pattern!, x = simulate(p).positions;
    const id = p.stitches.find((s) => s.legs)!.id, sc = p.stitches.find((s) => s.row === 6 && s.indexInRow === 1)!.id;
    const out = (a: ArrayLike<number>, i: number, step: number) => Math.hypot(a[step * i], a[step * i + 2]);
    const eye = accessories(p, x, [0, 1, 0]).positions, far = Math.max(...eye.filter((_, i) => i % 3 === 0).map((_, i) => out(eye, i, 3)));
    for (const look of ["yarn", "clear"] as const) {
      const t = tubes(p, look)(x), reach = (stitch: number) => Math.max(...Array.from(t.stitch).flatMap((s, i) => (s === stitch ? [out(t.at, i, 4) + t.at[4 * i + 3]] : [])));
      expect(reach(id)).toBeGreaterThan(reach(sc) + 2);
      expect(far).toBeGreaterThan(reach(id));
    }
  });
});

describe("clusters", () => {
  it("are one stitch with several legs in one place", () => {
    const r = compile(`${HEAD}part p (rounds spiral):\nR1: mr 6\nR2: [dc3tog in next, ch 1] x5, (dc2tog, ch 2, dc2tog) in next\n`), p = r.pattern!;
    expect(r.diagnostics).toEqual([]);
    const made = p.stitches.filter((s) => s.row === 2 && s.kind === "dc");
    expect(made.map((s) => [s.legs, s.anchors.length])).toEqual([...Array(5).fill([3, 1]), [2, 1], [2, 1]]);
    expect(exportWritten(r, { terms: "us" })).toContain("[dc3tog in next st, ch 1] x5");
  });
});

describe("picots", () => {
  it("counts chains back from the hook", () => {
    const p = rows("rows", "R0: [ch 3, hdc in ch 3] x2 (8)");
    expect([into(p, 0, 4), into(p, 0, 8)]).toEqual([[1], [5]]);
  });
  it.each(["R0: ch 2, hdc in ch 3", "R0: ch 3, hdc in ch 3, sc in ch 1"])("needs a chain there: %s", (line) => expect(problems("rows", line).map((d) => d.code)).toEqual(["E_NO_TARGET"]));
});

describe("accessories", () => {
  const dressed = (...cues: string[]) => compile(`${HEAD}yarn red: worsted #ff0000\n`.replace("hook 3.5mm\n", "").replace("yarn red", "hook 3.5mm\nyarn red") + `part p (rounds spiral):\nR1: mr 6\nR2: inc x6\nR3-R4: sc 12\nshape:\n${cues.join("\n")}\n`);
  const all = ["eye 9mm on p.R4[1]", "eye 9mm googly on p.R4[4]", "eye 9mm #5b8a3c on p.R4[7]", "bead 6mm #ff0000 on p.R1[1]", "cut ear #ffcc00: -4 0, 4 0, 0 9", "glue ear to p.R2[3] standing turn -30 lean 20 mirrored", "embroider red p.R3[1] to p.R3[4]"];

  it("reads every kind, and none changes the model", () => {
    const r = dressed(...all), plain = dressed();
    expect(r.diagnostics).toEqual([]);
    expect(r.pattern!.cues.map((c) => c.type)).toEqual(["eye", "eye", "eye", "bead", "glue", "embroider"]);
    expect(simulate(r.pattern!).positions).toEqual(simulate(plain.pattern!).positions);
  });
  it("makes closed shapes that face outward", () => {
    for (const cue of ["glue ear to p.R4[3]", "glue ear to p.R4[3] standing lean 30", "glue ear to p.R4[3] mirrored"]) {
      const p = dressed("cut ear #ffcc00 2mm: 0 0, 10 0, 10 4, 3 4, 3 12, 0 12", cue).pattern!, m = accessories(p, simulate(p).positions, [0, 1, 0]).positions;
      let volume = 0;
      for (let t = 0; t < m.length; t += 9) {
        const [a, b, c] = [m.slice(t, t + 3), m.slice(t + 3, t + 6), m.slice(t + 6, t + 9)];
        volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      }
      expect(volume, cue).toBeCloseTo((10 * 4 + 3 * 8) * 2, 6);
    }
  });
  it("lists them in the written pattern", () => {
    const text = exportWritten(dressed("eye 9mm on p.R4[1]", ...all), { terms: "us" });
    for (const line of ["- Safety eyes: 2 x 9 mm\n", "- Googly eyes: 1 x 9 mm\n", "- Beads or buttons: 1 x 6 mm, red (#ff0000)\n", "- Felt or foam for the ear: 1 x, 2 mm thick, yellow (#ffcc00)\n", "- Glue the ear to round 2 of the p at stitch 3.\n"]) expect(text).toContain(line);
  });
  it.each([["E_UNKNOWN_REF", "glue horn to p.R1[1]"], ["E_UNKNOWN_REF", "embroider blue p.R1[1] to p.R1[2]"], ["E_UNKNOWN_REF", "eye 9mm on p.R4"], ["E_SYNTAX", "cut ear #ffcc00: 0 0, 1 1"], ["E_SYNTAX", "eye 0mm on p.R4[1]"], ["E_SYNTAX", "bead 5mm on p.R4[1]"]])(
    "reports %s for `%s`", (code, cue) => expect(dressed(cue).diagnostics.map((d) => d.code)).toEqual([code]));
  it("survives an outline that crosses itself", () => {
    const p = dressed("cut bow #ffcc00: 0 0, 10 10, 10 0, 0 10", "glue bow to p.R4[1]").pattern!;
    expect(renderSvg(p, simulate(p), { view: "model" })).not.toContain("NaN");
  });
});

describe("one move for every stitch", () => {
  const cat = compile(read("examples/cat.skein")), steps = workSteps(cat, { terms: "us" });
  it("takes in every stitch of a row once, in order", () => {
    for (const s of steps.filter((s) => s.moves.length)) {
      expect(s.moves.every((m) => m.stitches.length === 1), s.id).toBe(true);
      expect(new Set(s.moves.map((m) => m.stitches[0])).size, s.id).toBe(s.moves.length);
    }
  });
  it("names every piece and the chain when legs are joined, and shows them with the chain between", () => {
    const join = steps.find((s) => s.id === "body.R0")!, on = join.phrases!.filter((p) => p.on);
    expect(join.phrases![0].lead).toBe(true);
    expect(on.map((p) => p.on!.count)).toEqual([12, 12, 3]);
    expect(join.moves.map((m) => m.text)).toEqual(["ch", "ch", "ch"]);
    const { pattern } = inHand(cat, join)!.result;
    expect(new Set(pattern!.stitches.map((s) => s.part))).toEqual(new Set(["leg[1]", "leg[2]", "body"]));
  });
});

describe("a round with as many chains and stitches as the round below", () => {
  it("has a shape", () => {
    const p = compile(`${HEAD}part p (rounds joined):\nR0: ch 8, join\nR1: tch 3, dc 8, join\nR2: tch 3, [dc, ch 1, skip 1] x4, join\n`).pattern!;
    expect(simulate(p).positions.every(Number.isFinite)).toBe(true);
  });
});

describe("holes in lace", () => {
  it("stay open in a picture of the yarn, and are filled only by stuffing", () => {
    const dark = (cue: string) => { const p = compile(`${HEAD}part p (rounds joined):\nR0: ch 6, join\nR1: tch 3 as dc, ch 1, [dc in ring, ch 1] x7, join\nR2: tch 1, [sc, sc in sp] x8, join\nR3: tch 1, sc 16, join\nR4: tch 1, sc 16, join\n${cue}`).pattern!; return fabric(p, buildModel(p).faces, true).length; };
    expect(dark("")).toBe(0);
    expect(dark("shape:\nstuff p firm\n")).toBeGreaterThan(0);
  });
});
