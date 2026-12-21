import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, EXAMPLES, exportWritten, REFERENCE, renderSvg, simulate, VIEWS, type Terms } from "@skein/core";
import { names, read } from "./util.js";
// @ts-expect-error A plain script without types.
import { embed } from "../scripts/embed.mjs";

const dir = new URL("./golden/", import.meta.url);
function golden(file: string, text: string): void {
  const url = new URL(file, dir);
  if (process.env.UPDATE_GOLDEN) { mkdirSync(dir, { recursive: true }); writeFileSync(url, text); return; }
  expect(existsSync(url), `${file} is missing. Run \`pnpm golden\`.`).toBe(true);
  // Byte for byte. A failed comparison of equal-looking text means line ends or encoding.
  expect(readFileSync(url).equals(Buffer.from(text)) ? text : readFileSync(url, "utf8"), file).toBe(text);
}

describe.each(names("examples"))("%s", (name) => {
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
    golden(`${name}.svg`, svg.model);
  });
});

it("embeds the current reference and examples", () => {
  expect(read("packages/core/src/embedded.ts").replace(/\r\n/g, "\n"), "Run `pnpm embed`.").toBe(embed());
  expect(Object.keys(EXAMPLES).sort()).toEqual(names("examples"));
  expect(typeof REFERENCE).toBe("string");
});
