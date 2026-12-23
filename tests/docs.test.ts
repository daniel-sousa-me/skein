import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, licenseOf, LICENSES } from "@skein/core";
// @ts-expect-error A build script, without types.
import { html } from "../scripts/docs.mjs";

const read = (name: string) => readFileSync(new URL(`../docs/${name}.md`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("the documentation pages", () => {
  it("has whole patterns in the guide that are right", () => {
    const whole = [...read("GUIDE").matchAll(/```\n([\s\S]*?)```/g)].map((m) => m[1]).filter((b) => /^pattern /m.test(b) && /^part /m.test(b));
    expect(whole.length).toBeGreaterThanOrEqual(3);
    for (const source of whole) expect(compile(source).diagnostics).toEqual([]);
  });
  it("lists every licence that has a name, as the program reads it", () => {
    const rows = [...read("GUIDE").matchAll(/^\| `([^`]+)` \| (yes|no) \| (yes|no) \| (yes|no) \|/gm)];
    expect(rows.map((r) => licenseOf(r[1])?.id)).toEqual(LICENSES.map((l) => l.id));
    for (const [, name, share, adapt, sell] of rows) expect(licenseOf(name)).toMatchObject({ share: share === "yes", adapt: adapt === "yes", sell: sell === "yes" });
  });
  it("links only to pages that are built", () => {
    for (const name of ["GUIDE", "REFERENCE", "ASSISTANTS"]) for (const [, to] of read(name).matchAll(/\]\(([^)\s]+)\)/g)) if (!to.startsWith("http")) expect(["assistants.html", "reference.html", "reference.md", "guide.md", "skein-skill.zip"]).toContain(to);
  });
  it("turns Markdown into a page", () => {
    const { body, heads } = html("# Title\n\nSome `code <b>` and **bold** and a [link](reference.html).\n\n## A part\n\n| a | b |\n| --- | --- |\n| `x \\| y` | 2 |\n\n- one\n- two\n\n```\nR1: mr 6 <6>\n```\n");
    expect(heads).toEqual([["a-part", "A part"]]);
    expect(body).toContain('<h1 id="title">Title</h1>');
    expect(body).toContain("<code>code &lt;b&gt;</code> and <b>bold</b> and a <a href=\"reference.html\">link</a>");
    expect(body).toContain("<td><code>x | y</code></td><td>2</td>");
    expect(body).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(body).toContain("<pre>R1: mr 6 &lt;6&gt;</pre>");
  });
});
