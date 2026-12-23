// Builds the skill for assistants: its instructions, the documentation, and the command line tool as one file
// that runs without installing anything. The folder is skill/dist, and a zip of it goes beside the documentation.
import { build } from "esbuild";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

const root = new URL("../", import.meta.url), out = new URL("skill/dist/skein-pattern/", root), path = (u) => fileURLToPath(new URL(u, root));

/** A zip file with what is in a folder, under one top folder. Dates are fixed, so that the same input gives the same bytes. */
export function zip(files) {
  const parts = [], central = [];
  let at = 0;
  for (const [name, data] of files) {
    const packed = deflateRawSync(data, { level: 9 }), n = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    for (const [b, o] of [[head, 0], [entry, 2]]) { b.writeUInt16LE(20, 4 + o); b.writeUInt16LE(0x800, 6 + o); b.writeUInt16LE(8, 8 + o); b.writeUInt16LE(0, 10 + o); b.writeUInt16LE(0x21, 12 + o); b.writeUInt32LE(crc32(data), 14 + o); b.writeUInt32LE(packed.length, 18 + o); b.writeUInt32LE(data.length, 22 + o); b.writeUInt16LE(n.length, 26 + o); }
    head.writeUInt32LE(0x04034b50, 0); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt32LE(at, 42);
    parts.push(head, n, packed); central.push(entry, n); at += 30 + n.length + packed.length;
  }
  const list = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}

export async function skill() {
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  // The viewer server and the MCP server stay out: an assistant with this skill runs the commands itself.
  const left = (name) => ({ contents: `export function serve() { throw new Error("${name} is not part of the skill. Use the commands."); } export const runStdio = serve;`, loader: "js" });
  await build({
    entryPoints: [path("packages/cli/src/main.ts")], outfile: fileURLToPath(new URL("skein.mjs", out)), bundle: true, platform: "node", format: "esm", target: "node22", minify: true, legalComments: "none", logLevel: "warning",
    plugins: [{ name: "skill", setup(b) {
      b.onResolve({ filter: /^@skein\/core$/ }, () => ({ path: path("packages/core/src/index.ts") }));
      b.onResolve({ filter: /^@skein\/mcp$/ }, () => ({ path: path("scripts/skill-png.mjs") }));
      b.onResolve({ filter: /^\.\/view\.js$/ }, () => ({ path: "view", namespace: "left" }));
      b.onLoad({ filter: /.*/, namespace: "left" }, () => left("The viewer"));
    } }],
  });
  copyFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm"), new URL("resvg.wasm", out));
  copyFileSync(new URL("skill/SKILL.md", root), new URL("SKILL.md", out));
  for (const [from, to] of [["REFERENCE", "reference"], ["GUIDE", "guide"], ["ASSISTANTS", "assistants"]])
    writeFileSync(new URL(`${to}.md`, out), readFileSync(new URL(`docs/${from}.md`, root), "utf8").replace(/\r\n/g, "\n").replace(/\]\((assistants|reference)\.html\)/g, "]($1.md)"));
  const files = readdirSync(out).sort().map((name) => [`skein-pattern/${name}`, readFileSync(new URL(name, out))]);
  const docs = new URL("packages/viewer/public/docs/", root);
  mkdirSync(docs, { recursive: true });
  writeFileSync(new URL("skein-skill.zip", docs), zip(files));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await skill();
