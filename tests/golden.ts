import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, exportWritten, renderSvg, simulate, VIEWS, type Terms } from "@skein/core";
import { names, read } from "./util.js";

const dir = new URL("./golden/", import.meta.url);
function golden(file: string, text: string): void {
  const url = new URL(file, dir);
  if (process.env.UPDATE_GOLDEN) { mkdirSync(dir, { recursive: true }); writeFileSync(url, text); return; }
  expect(existsSync(url), `${file} is missing. Run \`pnpm golden\`.`).toBe(true);
  // Byte for byte. A failed comparison of equal-looking text means line ends or encoding.
  expect(readFileSync(url).equals(Buffer.from(text)) ? text : readFileSync(url, "utf8"), file).toBe(text);
}

/** Examples whose drawing is kept as a file, so that a change can be looked at. */
const DRAWN = new Set(["ball", "bear", "beanie", "belt", "bugdroid", "cat", "cup", "disc", "edging", "filet", "granny", "konqui", "ruffle", "swatch-dc", "swatch-sc", "tux"]);

/** One part of the examples, so that several files can work side by side. */
export const goldenPart = (part: number, of: number) => describe.each(names("examples").filter((_, i) => i % of === part))("%s", (name) => {
  const r = compile(read(`examples/${name}.skein`).replace(/\r\n/g, "\n"));
  it.each(["us", "uk", "pt"] as Terms[])("exports %s", (terms) => golden(`${name}.${terms}.md`, exportWritten(r, { terms })));
  it("simulates and draws", () => {
    const s = simulate(r.pattern!);
    const hash = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");
    const svg = Object.fromEntries(VIEWS.map((view) => [view, renderSvg(r.pattern!, s, { view })]));
    golden(`${name}.json`, JSON.stringify({
      steps: s.steps, measurements: s.measurements,
      sha256: { positions: hash(new Uint8Array(s.positions.buffer)), strain: hash(new Uint8Array(s.strain.buffer)), svg: Object.fromEntries(VIEWS.map((v) => [v, hash(svg[v])])) },
    }, null, 2) + "\n");
    // The drawings of the rest are large, and their hashes above say as much.
    if (DRAWN.has(name)) golden(`${name}.svg`, svg.model);
  });
});
