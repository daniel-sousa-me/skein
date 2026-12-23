// Takes the pictures of the examples that the list of patterns shows. Run it after `pnpm build` when an example or the look of the model changes. Names of examples after it take only those.
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { EXAMPLES } from "../packages/core/dist/index.js";

const dist = new URL("../packages/viewer/dist/", import.meta.url), out = new URL("../packages/viewer/public/examples/", import.meta.url);
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml" };
const server = createServer(async (q, r) => {
  const path = new URL(q.url, "http://x").pathname.slice(1) || "index.html";
  try { const body = await readFile(new URL(path, dist)); r.setHeader("content-type", TYPES[path.split(".").pop()] ?? "application/octet-stream"); r.end(body); } catch { r.statusCode = 404; r.end(); }
}).listen(0, "127.0.0.1");
await new Promise((done) => server.once("listening", done));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
const only = process.argv.slice(2);
for (const key of Object.keys(EXAMPLES)) {
  if (only.length && !only.includes(key)) continue;
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(() => { history.replaceState(null, ""); localStorage.clear(); localStorage.setItem("skein.shelf", "all"); });
  await page.reload();
  await page.locator(`.card:has(img[src="./examples/${key}.webp"])`).first().click();
  await page.locator(".size b").waitFor();
  // There is no picture until the yarn is laid through the shape.
  const url = await (await page.waitForFunction(() => window.skeinPicture())).jsonValue();
  writeFileSync(new URL(`${key}.webp`, out), Buffer.from(url.split(",")[1], "base64"));
  console.log(key);
}
await browser.close();
server.close();
