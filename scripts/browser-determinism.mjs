// Runs the examples in real browsers and compares every byte with the golden files made in Node.
// Usage: node scripts/browser-determinism.mjs [chromium] [firefox] [webkit]
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import * as playwright from "playwright";

const root = new URL("../", import.meta.url);
const names = process.argv.slice(2);
const browsers = names.length ? names : ["chromium", "firefox", "webkit"];

const bundle = await build({
  stdin: {
    resolveDir: fileURLToPath(root), contents: `
      import { compile, EXAMPLES, exportWritten, renderSvg, simulate, VIEWS } from "./packages/core/src/index.ts";
      const hex = (a) => Array.from(new Uint8Array(a.buffer), (b) => b.toString(16).padStart(2, "0")).join("");
      globalThis.examples = Object.keys(EXAMPLES);
      globalThis.solve = (name) => {
        const r = compile(EXAMPLES[name]), s = simulate(r.pattern);
        return {
          steps: s.steps, measurements: s.measurements, positions: hex(s.positions), strain: hex(s.strain),
          svg: Object.fromEntries(VIEWS.map((view) => [view, renderSvg(r.pattern, s, { view })])),
          text: Object.fromEntries(["us", "uk", "pt"].map((terms) => [terms, exportWritten(r, { terms })])),
        };
      };`,
  },
  bundle: true, write: false, format: "iife", target: "es2022",
});
const sha = (data) => createHash("sha256").update(data).digest("hex");
const golden = (file) => readFileSync(new URL(`tests/golden/${file}`, root), "utf8");

let failed = 0;
for (const name of browsers) {
  // CHROMIUM_PATH points at an installed browser when Playwright has not downloaded its own.
  const browser = await playwright[name].launch(name === "chromium" && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  let bad = 0;
  const examples = await page.evaluate(() => globalThis.examples);
  for (const example of examples) {
    const r = await page.evaluate((n) => globalThis.solve(n), example);
    const ours = {
      steps: r.steps, measurements: r.measurements,
      sha256: { positions: sha(Buffer.from(r.positions, "hex")), strain: sha(Buffer.from(r.strain, "hex")), svg: Object.fromEntries(Object.entries(r.svg).map(([v, s]) => [v, sha(s)])) },
    };
    const same = JSON.stringify(ours, null, 2) + "\n" === golden(`${example}.json`) && Object.entries(r.text).every(([t, s]) => s === golden(`${example}.${t}.md`));
    if (!same) { bad++; console.error(`${name}: ${example} differs from the golden files`); }
  }
  console.log(`${name} ${browser.version()}: ${examples.length - bad} of ${examples.length} examples identical`);
  failed += bad;
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
