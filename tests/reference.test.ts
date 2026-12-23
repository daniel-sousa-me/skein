import { describe, expect, it } from "vitest";
import { CODES, compile, EXAMPLES, simulate, STITCH_DEFS } from "@skein/core";
import { codes, HEAD, read } from "./util.js";

const text = read("docs/REFERENCE.md").replace(/\r\n/g, "\n");
const table = new Map([...text.matchAll(/^\| `([EW]_\w+)` \| (.*) \|$/gm)].map((m) => [m[1], m[2].split(" | ").slice(1).map((c) => /^`(.*)`/.exec(c)?.[1])]));

/** Puts one line into the setting that the reference describes. */
function setting(line: string): string {
  if (line.startsWith("skein ")) return `${line}\n${HEAD}part p (rounds spiral):\nR1: mr 6\n`;
  const base = `${HEAD}part p (rounds spiral):\nR1: mr 6\nR2: inc x6\n`;
  return line.startsWith("R") ? `${base}${line}\n` : `${base}shape:\n${line}\n`;
}
const found = (source: string) => { const r = compile(source); return [...r.diagnostics, ...(r.pattern ? simulate(r.pattern).diagnostics : [])].map((d) => d.code); };

describe("the reference", () => {
  it("stays short and covers every code", () => {
    expect(text.split("\n").length).toBeLessThan(410);
    expect([...table.keys()].sort()).toEqual(Object.keys(CODES).sort());
  });
  const tried = [...table].filter(([c]) => !["W_UNSEWN_PART", "W_UNKNOWN_SITE", "W_NOT_CONVERGED"].includes(c));
  it.each(tried)("%s: the example before raises it, and the one after is clean", (code, [before, after]) => {
    expect(found(setting(before!))).toEqual([code]);
    expect(found(setting(after!))).toEqual([]);
  });
  it("has the real stitch table and examples", () => {
    for (const [kind, d] of Object.entries(STITCH_DEFS)) expect(text).toMatch(new RegExp(`\\| \`${kind}\` \\| [^|]+ \\| ${d.terms.uk} \\| ${d.terms.pt} \\| ${d.heightRows || "none"} \\|`));
    // The reference shows the short examples that were written for it, and not the patterns of other people.
    const shown = [...text.slice(text.indexOf("## Examples")).matchAll(/^### (\S+)\n\n```\n([\s\S]*?)\n```/gm)];
    expect(shown.map((m) => m[1])).toEqual(["ball", "disc", "cup", "swatch-sc", "swatch-dc", "ruffle", "granny", "beanie", "bear", "cat"]);
    for (const [, name, source] of shown) expect(source).toBe(EXAMPLES[name].trimEnd());
  });
  it("opens with a file that works", () => {
    const source = /```\n(pattern "Mushroom"[\s\S]*?)```/.exec(text)![1];
    expect(codes(source)).toEqual([]);
    expect(found(source)).toEqual([]);
  });
});
