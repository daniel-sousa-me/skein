import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "../packages/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js";
import { StdioClientTransport } from "../packages/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compile, EXAMPLES, inspect, renderSvg, simulate } from "@skein/core";
import { read } from "./util.js";

const main = fileURLToPath(new URL("../packages/cli/dist/main.js", import.meta.url));
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "skein-"));
const file = join(dir, "bear.skein");
const bear = read("examples/bear.skein");
const broken = read("examples/broken/E_ROW_UNDERRUN.skein");

function run(args: string[], input?: string): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((done) => {
    const p = spawn(process.execPath, [main, ...args], { cwd: root });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => done({ code, out, err }));
    p.stdin.on("error", () => {});
    p.stdin.end(input);
  });
}

let client: Client;
beforeAll(async () => {
  writeFileSync(file, bear);
  client = new Client({ name: "test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [main, "mcp"] }));
});
afterAll(async () => { await client.close(); rmSync(dir, { recursive: true }); });

type Content = { type: string; text?: string; data?: string; mimeType?: string }[];
const call = async (name: string, args: object) => {
  const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
  return { isError: r.isError ?? false, content: r.content as Content };
};

describe("CLI and MCP agree", () => {
  it.each([
    ["check", ["check", file], {}], ["simulate", ["sim", file], {}], ["export", ["export", file, "--terms", "pt"], { terms: "pt" }],
    ["inspect", ["inspect", file, "head.R4[4]"], { ref: "head.R4[4]" }],
  ] as [string, string[], object][])("%s", async (tool, args, extra) => {
    const cli = await run([...args, "--json"]);
    expect(cli).toMatchObject({ code: 0, err: "" });
    for (const from of [{ path: file }, { source: bear }]) {
      const mcp = await call(tool, { ...from, ...extra });
      expect(mcp.isError).toBe(false);
      expect(JSON.parse(mcp.content[0].text!)).toEqual(JSON.parse(cli.out));
    }
  });
  it("reference and render", async () => {
    expect((await call("reference", {})).content[0].text).toBe(JSON.parse((await run(["reference", "--json"])).out).reference);
    const cli = JSON.parse((await run(["render", file, "--view", "front,top", "--format", "png", "--out", dir, "--json"])).out);
    const mcp = await call("render", { source: bear, views: ["front", "top"] });
    expect(cli.images.map((i: { view: string }) => i.view)).toEqual(["front", "top"]);
    expect(JSON.parse(mcp.content[0].text!).images.map((i: { view: string }) => i.view)).toEqual(["front", "top"]);
    mcp.content.slice(1).forEach((c, i) => {
      expect(c.mimeType).toBe("image/png");
      expect(Buffer.from(c.data!, "base64").equals(readFileSync(cli.images[i].path))).toBe(true);
    });
  });
  it("errors", async () => {
    for (const [tool, args, extra] of [["check", ["check", "-"], {}], ["simulate", ["sim", "-"], {}], ["export", ["export", "-"], {}], ["render", ["render", "-", "--out", dir], {}], ["inspect", ["inspect", "-", "x"], { ref: "x" }]] as [string, string[], object][]) {
      const cli = await run([...args, "--json"], broken);
      expect(cli.code, tool).toBe(1);
      const mcp = JSON.parse((await call(tool, { source: broken, ...extra })).content[0].text!);
      // The CLI also names the format and path of each picture.
      const bare = (r: { images?: { view: string; colorBy: string }[] }) => ({ ...r, ...(r.images && { images: r.images.map(({ view, colorBy }) => ({ view, colorBy })) }) });
      expect(bare(mcp), tool).toEqual(bare(JSON.parse(cli.out)));
      expect(mcp.diagnostics[0].code).toBe("E_ROW_UNDERRUN");
    }
    expect((await call("check", {})).isError).toBe(true);
    expect((await call("check", { source: "x", path: "y" })).isError).toBe(true);
    expect((await call("check", { path: "/etc/passwd" })).content[0].text).toMatch(/must name/);
  });
});

describe("CLI", () => {
  it("prints text by default", async () => {
    expect((await run(["check", "-"], broken)).out).toContain('E_ROW_UNDERRUN  line 11, row 3 of part "ball"\nRow 3 works into 10 stitches');
    expect((await run(["sim", file])).out).toMatch(/Size: 5\.\d wide/);
    expect((await run(["inspect", file, "ear[1]"])).out).toMatch(/42 stitches in 4 rows/);
    expect((await run(["examples"])).out.split("\n")).toContain("granny");
    expect((await run(["examples", "ball"])).out.trim()).toBe(EXAMPLES.ball.trim());
    expect(JSON.parse((await run(["examples", "ball", "--json"])).out).source).toBe(EXAMPLES.ball);
  });
  it("writes the model", async () => {
    const out = join(dir, "model.json");
    expect((await run(["sim", file, "--out", out])).code).toBe(0);
    const m = JSON.parse(readFileSync(out, "utf8"));
    expect(m.positions).toHaveLength(3 * m.strain.length);
    expect(m.refs).toHaveLength(m.strain.length);
  });
  it.each([[["nope"]], [["check"]], [["check", "missing.skein"]], [["export", file, "--terms", "fr"]], [["check", file, "--terms", "us"]], [["render", file, "--width", "9e9"]], [["examples", "constructor"]], [["check", file, "extra"]], [[]]])("refuses %j with exit code 2", async (args) => {
    const r = await run(args as string[]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/^skein: /);
    expect(r.err).not.toMatch(/\n\s+at /);
    if ((args as string[]).length) expect(JSON.parse((await run([...(args as string[]), "--json"])).out).error).toBeTruthy();
  });
});

describe("snapshots and inspect", () => {
  const p = compile(bear).pattern!, s = simulate(p);
  it("draws well-formed SVG", () => {
    for (const view of ["front", "side", "top", "iso", "model", "preview"] as const) {
      const svg = renderSvg({ ...p, name: '<b> & "c"' }, s, { view, colorBy: "strain", width: 300 });
      expect(svg).toContain("&lt;b&gt; &amp; &quot;c&quot;");
      // The letters of a packed picture may spell anything.
      expect(svg.replace(/base64,[^"]+/, "")).not.toMatch(/NaN|Infinity|undefined/);
    }
  });
  it("describes stitches, rows and parts", () => {
    expect(inspect(p, "head.R2[2]", s)).toMatchObject({ type: "stitch", kind: "sc", line: 9, worksInto: [{ ref: "head.R1[1]", site: "top" }], holds: ["head.R3[2]", "head.R3[3]"] });
    expect(inspect(p, "head.R4")).toMatchObject({ type: "row", count: 24, kinds: { sc: 24 }, unused: 0 });
    expect(inspect(p, "ear")).toMatchObject({ type: "part", count: 42, cues: [{ type: "sew" }, { type: "sew" }, { type: "tie" }] });
    for (const bad of ["", "head.", "head.R99", "head.R1[7]", "ear.R1", "head.R1[1] x", "[", "nose"]) expect(() => inspect(p, bad), bad).toThrow();
  });
});
