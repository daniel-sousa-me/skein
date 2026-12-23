// Pictures for the skill: the rasteriser as WebAssembly, which runs wherever Node does.
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { readFile } from "node:fs/promises";

let ready;
export async function toPng(svg) {
  await (ready ??= initWasm(readFile(new URL("./resvg.wasm", import.meta.url))));
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}
export function runStdio() { throw new Error("The MCP server is not part of the skill. Use the commands."); }
