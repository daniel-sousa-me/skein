import { describe, expect, it } from "vitest";
import { compile, simulate, Simulation, type Pattern, type SimResult } from "@skein/core";
import { HEAD, names, read } from "./util.js";

const solved = new Map<string, { p: Pattern; s: SimResult }>();
function solve(name: string) {
  let r = solved.get(name);
  if (!r) { const p = compile(read(`examples/${name}.skein`)).pattern!; solved.set(name, (r = { p, s: simulate(p) })); }
  return r;
}
const row = (s: SimResult, part: string, n: number) => s.measurements.rows.find((r) => r.part === part && r.row === n)!;
function within(value: number, target: number, percent: number) {
  expect(value).toBeGreaterThanOrEqual(target * (1 - percent / 100));
  expect(value).toBeLessThanOrEqual(target * (1 + percent / 100));
}

describe("shape tests of the spec", () => {
  it.each(names("examples"))("%s settles without strain, the same way twice", (name) => {
    const { p, s } = solve(name);
    expect(s.diagnostics).toEqual([]);
    expect(s.converged).toBe(true);
    const again = simulate(p);
    expect(Buffer.from(again.positions.buffer).equals(Buffer.from(s.positions.buffer))).toBe(true);
  });
  it("ball", () => {
    const { s } = solve("ball"), b = s.measurements.boundsCm;
    within(Math.max(...s.measurements.rows.map((r) => r.circumferenceCm)), 12, 10);
    const ratio = b.y / Math.max(b.x, b.z);
    expect(ratio).toBeGreaterThan(0.7); expect(ratio).toBeLessThan(1.3);
  });
  it("disc", () => {
    const b = solve("disc").s.measurements.boundsCm;
    within(b.x, 5.5, 10); within(b.z, 5.5, 10);
    expect(b.y).toBeLessThan(0.15 * b.x);
  });
  it("cup", () => {
    const { s } = solve("cup");
    within(s.measurements.boundsCm.y, 3.6, 15);
    within(row(s, "cup", 12).circumferenceCm, 12, 5);
  });
  it.each(["swatch-sc", "swatch-dc"])("%s", (name) => {
    const b = solve(name).s.measurements.boundsCm;
    within(b.x, 10, 5); within(b.y, 9.1, 5);
    expect(b.z).toBeLessThan(0.5);
  });
  it("ruffle", () => {
    const b = Object.values(solve("ruffle").s.measurements.boundsCm);
    expect(Math.min(...b)).toBeGreaterThan(0.2 * Math.max(...b));
  });
  it("granny", () => {
    const b = solve("granny").s.measurements.boundsCm;
    within(b.x, b.z, 5);
    expect(b.y).toBeLessThan(0.5);
  });
  it("beanie", () => within(row(solve("beanie").s, "hat", 18).circumferenceCm, 30, 5));
  it("bear", () => {
    const { p, s } = solve("bear");
    const at = (id: number) => [0, 1, 2].map((k) => s.positions[3 * id + k]);
    const gap = (a: number, b: number) => Math.hypot(...at(a).map((v, k) => v - at(b)[k]));
    const ids = (part: string, n: number) => p.parts.find((q) => q.id === part)!.rows.find((r) => r.number === n)!.stitches;
    within(gap(ids("ear[1]", 1)[0], ids("ear[2]", 1)[0]), 60, 5);
    const head = p.stitches.filter((t) => t.part === "head").map((t) => t.id);
    for (const ear of ["ear[1]", "ear[2]"]) for (const e of ids(ear, 4)) expect(Math.min(...head.map((h) => gap(e, h)))).toBeLessThan(3);
  });
});

describe("solver", () => {
  it("is fast enough", () => {
    let t = performance.now();
    simulate(compile(read("examples/bear.skein")).pattern!);
    expect(performance.now() - t).toBeLessThan(1000);
    let text = `${HEAD}part b (rounds spiral):\nR1: mr 6\n`;
    for (let r = 2; r <= 16; r++) text += `R${r}: [sc ${r - 1}, inc] x6\n`.replace("R2: [sc 1, inc]", "R2: [inc]").replace(/sc (\d+)/, (_, n) => `sc ${n - 1}`);
    text += "R17-R53: sc 96\nfasten off\nshape:\nstuff b firm\n";
    const big = compile(text);
    expect(big.diagnostics).toEqual([]);
    t = performance.now();
    const s = simulate(big.pattern!);
    expect(big.pattern!.stitches.length).toBeGreaterThan(4300);
    expect(performance.now() - t).toBeLessThan(10_000);
    expect(s.converged).toBe(true);
  });
  it("uses only operations that agree on every engine", async () => {
    const { readdirSync } = await import("node:fs");
    const root = new URL("../packages/core/src/", import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) {
      if (f === "embedded.ts") continue;
      const text = read(`packages/core/src/${f.replaceAll("\\", "/")}`).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
      expect(text.match(/Math\.(?!sqrt|floor|round|min|max|abs|imul)\w+|\*\*|Date|localeCompare/g), f).toBeNull();
    }
  });
  it("accepts any starting positions", () => {
    const { p, s } = solve("cup");
    const start = s.positions.map((v, i) => v + ((i * 7919) % 13) / 13);
    const sim = new Simulation(p, start);
    while (!sim.settled && sim.steps < 1500) sim.step();
    within(sim.result().measurements.boundsCm.y, s.measurements.boundsCm.y, 5);
  });
  it("follows a drag, and goes back when let go", () => {
    const { p } = solve("cup");
    const sim = new Simulation(p);
    const run = () => { for (let i = 0; i < 1500 && !sim.settled; i++) sim.step(); };
    run();
    const id = p.parts[0].labels.x ?? p.stitches.length - 1, before = sim.positions[3 * id];
    sim.pull(id, [before + 10, sim.positions[3 * id + 1], sim.positions[3 * id + 2]]);
    run();
    expect(sim.positions[3 * id] - before).toBeGreaterThan(5);
    sim.release(); run();
    expect(Math.abs(sim.positions[3 * id] - before)).toBeLessThan(2.5);
  });
  it("reports cues the yarn cannot follow, and stays in one piece", () => {
    const text = read("examples/bear.skein").replace("6cm", "60cm");
    const s = simulate(compile(text).pattern!);
    expect(s.diagnostics.map((d) => d.code)).toContain("W_STRAIN");
    expect(s.measurements.strainMax).toBeLessThan(1);
    expect(s.measurements.hotSpots.length).toBeGreaterThan(0);
  });
  it("makes a weaker cue pull less", () => {
    const reach = (strength: string) => {
      const p = compile(read("examples/cup.skein") + `\nshape:\npin cup.R12[1] at 6cm -3cm 0cm ${strength}\n`).pattern!;
      const s = simulate(p), id = p.cues[0].type === "pin" ? p.cues[0].stitch : 0;
      return s.positions[3 * id];
    };
    expect(reach("")).toBeGreaterThan(reach("strength 0.3") + 0.5);
  });
});
