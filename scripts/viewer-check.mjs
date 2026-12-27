// Drives the built viewer as a person would: on a phone, on a wide screen, and next to a file on disk.
// Usage: node scripts/viewer-check.mjs [folder for screenshots]
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), "skein-view-"));
const file = join(dir, "bear.skein");
const bear = readFileSync(join(root, "examples/bear.skein"), "utf8").replace(/\r\n/g, "\n");
writeFileSync(file, bear);

const server = spawn(process.execPath, [join(root, "packages/cli/dist/main.js"), "view", file, "--port", "0", "--json"], { stdio: ["ignore", "pipe", "inherit"] });
const url = await new Promise((done, failed) => {
  let out = "";
  server.stdout.on("data", (d) => { out += d; try { done(JSON.parse(out).urls[0]); } catch { /* not all of it yet */ } });
  server.once("exit", () => failed(new Error("The server did not start.")));
});
const plain = url.split("?")[0];
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"], ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }) });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const pages = createServer((q, r) => {
  const path = new URL(q.url, "http://x").pathname;
  try {
    if (!path.startsWith("/skein/")) throw new Error("outside the subfolder");
    const name = path.slice("/skein/".length).replace(/(^|\/)$/, "$1index.html"), body = readFileSync(join(root, "packages/viewer/dist", name));
    r.writeHead(200, { "content-type": TYPES[extname(name)] ?? "application/octet-stream" }).end(body);
  } catch { r.writeHead(404).end(); }
});
await new Promise((done) => pages.listen(0, "127.0.0.1", done));

const problems = [];
async function open(options, address, example) {
  const context = await browser.newContext(options);
  // The yarn look is slow without a graphics card, so most steps use the plain bars.
  if (!shots) await context.addInitScript(() => { if (!localStorage.getItem("skein.settings")) localStorage.setItem("skein.settings", '{"look":"clear"}'); });
  // The steps use the patterns that test the program, which the list only shows when asked.
  await context.addInitScript(() => localStorage.setItem("skein.shelf", "all"));
  const page = await context.newPage();
  // Machines without a graphics card draw slowly.
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  await page.goto(address);
  // The list of patterns comes first, unless the address is of one of them.
  if (example) { await page.locator(".card", { hasText: example }).first().click(); await page.locator(".size b").waitFor(); }
  if (example !== null) await settled(page);
  return page;
}
const bring = (page, name, source) => page.locator("#open-file").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(source) });
const view = async (page, run) => { await page.getByRole("button", { name: "View options", exact: true }).click(); await run(page.getByRole("group", { name: "View options" })); await page.keyboard.press("Escape"); };
const readout = (page) => page.locator(".readout").innerText();
const settled = (page) => page.waitForFunction(() => /\d cm/.test(document.querySelector(".readout")?.textContent ?? ""));
// The editor only draws the lines in sight, so the page is no measure of its text.
const text = (page) => page.evaluate(() => window.skeinText());
/** Where a stitch is on the screen, once the picture has come to rest. Without a graphics card that can take a while. */
async function resting(page, id) {
  await settled(page);
  for (let last;;) {
    const p = await page.evaluate((i) => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(window.skeinScreen(i))))), id);
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 0.5) return p;
    last = p;
    await page.waitForTimeout(250);
  }
}
const snap = (page, name) => (shots ? page.screenshot({ path: join(shots, `${name}.png`) }) : undefined);
/** The three views of a pattern. Its file is behind the menu. */
const tab = async (page, name) => {
  if (name !== "Code") return page.getByRole("navigation").getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Pattern file" }).click();
};
async function changed(page, before) {
  await page.waitForFunction((b) => { const t = document.querySelector(".readout")?.textContent ?? ""; return /\d cm/.test(t) && t !== b; }, before);
}
/** Puts the cursor at the end of a line and types. */
async function edit(page, find, keys) {
  await page.locator(".cm-line", { hasText: find }).first().click();
  await page.keyboard.press("End");
  // On Android, the editor acts on Enter in the next frame, and forgets it if more text comes before. A frame can take long without a graphics card.
  const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  for (const k of keys) { if (/^(Enter|Backspace)$/.test(k)) { await page.keyboard.press(k); await frames(); } else await page.keyboard.type(k); }
}
/** Drags with one finger, through the browser's own touch input. */
async function swipe(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  const at = (t) => [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(i / 12) }); await page.waitForTimeout(25); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** One tap that is not the first or second half of a double tap. */
async function one(button) { await button.click(); await button.page().waitForTimeout(380); }
async function step(name, run) { await run(); console.log(`ok  ${name}`); }

try {
  const phone = await open(devices["Pixel 7"], plain, null);
  await step("phone: the list of patterns comes first", async () => {
    await phone.getByText("counts every stitch with you").waitFor();
    await phone.waitForFunction(() => [...document.images].slice(0, 4).every((i) => i.complete && i.naturalWidth > 100));
    await snap(phone, "phone-home");
    await phone.locator(".card", { hasText: "Bear head" }).click();
    await phone.getByText("414 stitches").waitFor();
    await phone.locator(".size b").waitFor();
  });
  // The counted stitch that starts the second ear.
  const tip = 330 + 1 + 1 + 42 + 1 + 1;
  await step("phone: the overview says how large it gets and what it takes", async () => {
    assert.match(await readout(phone), /5\.\d × 4\.\d × 4\.\d cm/);
    await phone.getByText("about 19 m or 21 yards").waitFor();
    await phone.getByText("Stuffing", { exact: true }).waitFor();
    await snap(phone, "phone-overview");
  });
  await step("phone: editing a row changes the model", async () => {
    const before = await readout(phone);
    await tab(phone, "Code");
    await snap(phone, "phone-pattern");
    await edit(phone, "R6-R11: sc 30", ["Enter", "R12: sc 30"]);
    await phone.locator(".note").first().waitFor();
    await tab(phone, "Overview");
    await phone.locator(".chip.error").waitFor();
    await snap(phone, "phone-error");
    await tab(phone, "Code");
    await phone.locator(".cm-content").focus();
    for (let i = 0; i < 5 && (await text(phone)) !== bear; i++) await phone.keyboard.press("ControlOrMeta+z");
    assert.equal(await text(phone), bear);
    await tab(phone, "Overview");
    await phone.waitForFunction((b) => document.querySelector(".readout").textContent === b, before);
    await tab(phone, "Code");
    // A shorter head: the middle rows and those after them are renumbered.
    await phone.locator(".cm-content").click();
    await phone.keyboard.press("ControlOrMeta+a");
    const shorter = bear.replace("R6-R11", "R6-R8").replace("R12:", "R9:").replace("R13:", "R10:").replace("R14:", "R11:").replace("R15:", "R12:");
    await phone.evaluate((t) => { const d = new DataTransfer(); d.setData("text/plain", t); document.querySelector(".cm-content").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, shorter);
    await tab(phone, "Overview");
    await changed(phone, before);
  });
  await step("phone: the editor offers the names in the file", async () => {
    const page = await open(devices["Pixel 7"], plain, "Bear head"), first = async () => { const l = page.locator(".cm-tooltip-autocomplete li"); await l.first().waitFor(); return l.allInnerTexts(); };
    await tab(page, "Code");
    await edit(page, "stuff head", ["Enter", "sew ea"]);
    assert.match((await first()).join(), /^ear/);
    await page.keyboard.type("r.R2");
    await page.waitForFunction(() => /R2/.test(document.querySelector(".cm-tooltip-autocomplete li")?.textContent ?? ""));
    await snap(page, "phone-complete");
    // The list ignores keys at first, so that nobody picks from it by accident.
    await page.waitForTimeout(300);
    await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
    assert.match(await text(page), /\nsew ear\.R2\n|\n *sew ear\.R2\n/);
    await page.context().close();
  });
  await step("phone: tapping a stitch links to its line", async () => {
    const p = await phone.evaluate(() => window.skeinScreen(300 - 90));
    await phone.touchscreen.tap(p.x, p.y);
    await phone.locator(".chip b").waitFor();
    await snap(phone, "phone-tap");
    await phone.getByRole("button", { name: "Show in the file" }).click();
    await phone.locator(".cm-line.linked").waitFor();
    await tab(phone, "Read");
    await phone.locator(".written-body .linked").waitFor();
    await phone.getByLabel("Terms").selectOption("pt");
    await phone.getByText("Volta 3", { exact: true }).waitFor();
    await snap(phone, "phone-written");
    await phone.getByRole("button", { name: "More", exact: true }).click();
    await phone.getByRole("button", { name: "Print" }).click();
    const paper = phone.frameLocator("iframe.print"), pages = paper.locator(".page"), choose = (row, what) => phone.getByLabel(row, { exact: true }).getByText(what, { exact: true }).click();
    // The whole pattern is on the pages, and nothing is cut off, whatever the paper.
    const whole = () => paper.locator("body").evaluate(() => {
      const flow = document.querySelectorAll("#flow .p-row, #flow h2").length, made = document.querySelectorAll(".page .p-row, .page h2").length;
      return flow > 20 && flow === made && [...document.querySelectorAll(".p-body")].every((b) => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1);
    });
    await phone.locator(".print-go:enabled").waitFor({ timeout: 40000 });
    await paper.locator(".page.cover img").waitFor();
    await snap(phone, "phone-print");
    for (const [design, size] of [["Magazine", "A5"], ["Leaflet", "A4"], ["Plain", "A6"]]) {
      await phone.getByRole("radio", { name: design, exact: true }).click();
      await choose("Paper", size);
      await phone.waitForTimeout(500);
      assert.ok(await whole(), `${design} on ${size}`);
    }
    assert.ok(await pages.locator(".p-tick:visible").count() > 5);
    await phone.getByRole("checkbox", { name: "Boxes to tick" }).uncheck();
    await pages.locator(".p-tick").first().waitFor({ state: "detached" });
    await choose("Chart", "With rows");
    await pages.locator(".p-chart svg").first().waitFor();
    assert.ok(await whole(), "with charts");
    await choose("Chart", "Alone");
    await pages.locator("h2").first().waitFor({ state: "detached" });
    assert.ok(await pages.locator(".p-chart").count() > 1);
    await choose("Chart", "None");
    await pages.locator("h2").first().waitFor();
    const all = await pages.locator("h2").count();
    await phone.getByRole("checkbox", { name: /^ear$/i }).uncheck();
    await pages.locator("h2", { hasText: "Ear" }).first().waitFor({ state: "detached" });
    assert.ok(await pages.locator("h2").count() < all);
    await phone.locator(".sheet").getByRole("button", { name: "Close" }).click();
    await tab(phone, "Overview");
  });
  await step("phone: dragging an ear tip and keeping the pin adds a `pin` line", async () => {
    const before = await readout(phone);
    const id = tip - 90;                   // three rounds of 30 fewer in the head
    await tab(phone, "Code");
    await phone.getByRole("button", { name: "Make the model larger" }).click();
    await phone.getByRole("button", { name: "Pull into shape" }).click();
    const p = await resting(phone, id);
    await swipe(phone, p, { x: p.x + 40, y: p.y - 70 });
    await phone.locator(".chip.pulling").waitFor();
    await settled(phone);
    await snap(phone, "phone-pull");
    const name = await phone.locator(".chip.pulling b").innerText();
    assert.match(name, /^ear\[\d\]\.R\d\[\d+\]$/);
    await phone.getByRole("button", { name: "Keep" }).click();
    await phone.waitForFunction((n) => [...document.querySelectorAll(".cm-line")].some((l) => l.textContent.includes(`pin ${n} at `)), name);
    await phone.waitForTimeout(400);
    await snap(phone, "phone-pin");
    await changed(phone, before);
    assert.equal(await phone.locator(".chip.pulling").count(), 0);
  });
  await step("phone: `Let go` puts the model back", async () => {
    const before = await readout(phone);
    const p = await resting(phone, 100);
    await swipe(phone, p, { x: p.x - 60, y: p.y + 40 });
    await phone.locator(".chip.pulling").waitFor();
    await changed(phone, before);
    await phone.getByRole("button", { name: "Let go" }).click();
    await phone.waitForFunction((b) => document.querySelector(".readout").textContent === b, before);
  });
  await step("phone: turning does not pull", async () => {
    await phone.getByRole("button", { name: "Pull into shape" }).click();
    const box = await phone.locator("canvas").boundingBox();
    const before = await phone.evaluate(() => window.skeinScreen(50));
    await swipe(phone, { x: box.x + 150, y: box.y + 300 }, { x: box.x + 280, y: box.y + 320 });
    const after = await phone.evaluate(() => window.skeinScreen(50));
    assert.ok(Math.hypot(after.x - before.x, after.y - before.y) > 5);
    assert.equal(await phone.locator(".chip.pulling").count(), 0);
  });
  await step("phone: following the pattern row by row keeps the place", async () => {
    await tab(phone, "Overview");
    await phone.getByLabel("Names of stitches").selectOption("us");
    await phone.getByRole("button", { name: "Start making" }).click();
    const now = phone.locator(".open"), row = async () => `${await now.locator(".n").innerText()}: ${await now.locator(".open-words").innerText()}`, next = phone.getByRole("button", { name: "Next stitch" }), at = phone.locator(".count"), count = async () => (await at.innerText()).split("\n").slice(0, 2).join(" "), done = phone.getByRole("button", { name: "Round done" });
    await phone.getByText(/^Make the marked stitch/).waitFor();
    await phone.getByRole("button", { name: "How to: Magic ring" }).click();
    await snap(phone, "phone-guide");
    await phone.keyboard.press("Escape");
    // A row is in symbols or in words, and the choice is kept.
    assert.equal(await now.locator(".open-words").count(), 0);
    assert.ok(await phone.locator(".row .signs").count() > 3);
    await phone.getByRole("button", { name: "Show words" }).click();
    assert.equal(await phone.locator(".signs").count(), 0);
    for (let i = 0; i < 6; i++) await one(next);
    await phone.getByText("Count them, then go on").waitFor();
    assert.equal(await phone.getByText(/^Make the marked stitch/).count(), 0);
    await phone.getByRole("button", { name: "Go on", exact: true }).click();
    assert.match(await row(), /^2: Repeat 6 times, 0 done\s+increase/i);
    // A double tap at the start of an increase takes both of its stitches, a third tap all six increases, and there is a way back.
    await next.click(); await next.click();
    assert.equal(await count(), "2 of 12");
    await phone.getByRole("button", { name: "Go back to stitch 1" }).click();
    assert.equal(await count(), "0 of 12");
    await phone.waitForTimeout(380);
    await next.click(); await next.click(); await next.click();
    await phone.getByText("Count them, then go on").waitFor();
    await phone.getByRole("button", { name: "Go back to stitch 1" }).click();
    // In the middle of a set, two quick taps are two stitches.
    await one(next); await next.click(); await next.click();
    assert.equal(await count(), "3 of 12");
    await phone.getByRole("button", { name: "Round back" }).click();
    assert.equal(await count(), "0 of 12");
    for (let i = 0; i < 6; i++) await done.click();
    for (let i = 0; i < 9; i++) await one(next);
    assert.match(await row(), /^8: 30 single/);
    assert.equal(await count(), "9 of 30");
    // The stitch in hand is in front, and the round is seen from above, so its far side shows higher up.
    await phone.waitForTimeout(700);
    const [near, far] = await phone.evaluate(() => [160, 175].map((i) => window.skeinScreen(i)));
    assert.ok(far.y < near.y - 20, `${far.y} ${near.y}`);
    assert.ok(Math.abs(near.x - far.x) < 60, `${near.x} ${far.x}`);
    await snap(phone, "phone-follow");
    await tab(phone, "Overview");
    assert.equal(await phone.locator(".follow").count(), 0);
    // The time spent is kept with the pattern.
    const key = await phone.evaluate(() => { const k = Object.keys(localStorage).find((n) => n.startsWith("skein.time.")); const kept = Number(localStorage.getItem(k)); localStorage.setItem(k, String(kept + 65 * 60e3)); return kept; });
    assert.ok(key > 500 && key < 60e3, `${key} ms`);
    await phone.getByRole("button", { name: "Continue" }).click();
    await phone.getByRole("button", { name: /^The whole pattern, \d+% done/ }).click();
    await phone.getByText("1 h 5 min").waitFor();
    // Another piece is a tap away, and so is the way back.
    await phone.locator(".sheet .pieces button", { hasText: "Ear 1" }).click();
    assert.match(await row(), /^1: /);
    await phone.getByRole("button", { name: /^Go back to / }).click();
    assert.equal(await count(), "9 of 30");
    await phone.getByRole("button", { name: "Stitch back" }).click();
    assert.equal(await count(), "8 of 30");
    await phone.keyboard.press("PageDown");
    assert.equal(await count(), "9 of 30");
    // This browser has no voices, so one is put in its place.
    const settings = phone.getByRole("button", { name: "Settings" });
    await settings.click();
    await phone.getByRole("button", { name: "Add a note" }).waitFor();
    assert.equal(await phone.getByRole("button", { name: "Read aloud" }).count(), 0);
    await settings.click();
    await phone.evaluate(() => {
      window.said = [];
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      speechSynthesis.getVoices = () => [{ lang: "en-US", localService: true }, { lang: "pt-PT", localService: true }];
      speechSynthesis.speak = (u) => window.said.push(u.text);
      speechSynthesis.dispatchEvent(new Event("voiceschanged"));
    });
    await settings.click();
    await phone.getByRole("button", { name: "Read aloud" }).click();
    await phone.keyboard.press("PageDown");
    await phone.waitForFunction(() => window.said.length === 2);
    assert.deepEqual(await phone.evaluate(() => window.said), ["10", "11"]);
    await phone.keyboard.press("PageUp");
    await settings.click();
    await phone.getByRole("button", { name: "Add a note" }).click();
    await phone.getByRole("textbox", { name: "Your note" }).fill("with the small hook");
    // Any row can be the next one, from the list or from the written pattern, which shows the note.
    await phone.getByRole("button", { name: "Done", exact: true }).click();
    await phone.getByRole("button", { name: /^Go to round 7:/ }).first().click();
    assert.match(await row(), /^7: /);
    await phone.getByRole("button", { name: "Go back to round 8" }).click();
    assert.equal(await count(), "9 of 30");
    // Back to the start of this round first, and then to the one before.
    await phone.getByRole("button", { name: "Round back" }).click();
    assert.equal(await count(), "0 of 30");
    await phone.getByRole("button", { name: "Round back" }).click();
    assert.match(await row(), /^7: /);
    await tab(phone, "Read");
    await phone.getByText("with the small hook").waitFor();
    await phone.getByLabel("Terms").selectOption("us short");
    await phone.locator(".written-body button", { hasText: /^Rnd 3/ }).first().click();
    await phone.getByRole("button", { name: "Make it from here" }).click();
    assert.match(await row(), /^3: /);
    // The list shows the work as it stands, and leads back to it.
    await phone.waitForTimeout(1200);
    await phone.locator(".home-button").click();
    const card = phone.locator(".mine .card", { hasText: "Bear head" });
    await card.getByText("Head, round 3").waitFor();
    assert.match(await card.locator("img").getAttribute("src"), /^data:image/);
    await snap(phone, "phone-mine");
    await card.click();
    await phone.getByRole("button", { name: "Continue" }).waitFor();
    await settled(phone);
  });
  await step("phone: one part by itself, and as it is after a round", async () => {
    await view(phone, (v) => v.getByLabel("Parts to show").selectOption("ear"));
    await phone.getByText(/^After round 4$/).waitFor();
    const size = async () => { await phone.waitForFunction(() => /cm$/.test(document.querySelector(".readout")?.firstChild?.textContent ?? "")); return phone.locator(".readout").innerText(); };
    const before = await size();
    await phone.getByRole("button", { name: "One row less" }).click();
    await phone.getByText(/^After round 3$/).waitFor();
    await phone.waitForFunction((b) => { const t = document.querySelector(".readout").innerText; return /cm/.test(t) && t !== b; }, before);
    await snap(phone, "phone-part");
    await phone.getByRole("button", { name: "Show all" }).click();
    assert.equal(await phone.getByRole("button", { name: "One row less" }).count(), 0);
  });
  await step("phone: how to crochet from the start, and what was tapped by mistake can be taken back", async () => {
    const page = await open({ ...devices["Pixel 7"] }, plain, "Ball"), at = page.locator(".count");
    await page.getByRole("button", { name: "how to crochet" }).click();
    await page.getByRole("button", { name: "1. Hold the hook" }).click();
    await page.getByRole("button", { name: "Next: Yarn over" }).click();
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Start making" }).click();
    for (let i = 0; i < 3; i++) await one(page.getByRole("button", { name: "Next stitch" }));
    assert.match(await at.innerText(), /^3/);
    await page.getByRole("button", { name: "Round done" }).click();
    await page.getByRole("button", { name: "Stitch back" }).click();
    assert.match(await at.innerText(), /^3/);
    await tab(page, "Overview");
    await page.getByRole("button", { name: "Start again" }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    assert.match(await at.innerText(), /^3/);
    await page.context().close();
  });
  await step("phone: symbol charts lead back to their lines", async () => {
    await tab(phone, "Read");
    await phone.getByRole("button", { name: "Chart", exact: true }).click();
    assert.equal(await phone.locator(".chart svg").count(), 2);
    await phone.locator(".chart [data-stitch='20']").first().click();
    assert.ok(await phone.locator(".chart .lit").count() > 5);
    await snap(phone, "phone-symbols");
    await phone.getByRole("button", { name: "Text", exact: true }).click();
    assert.equal(await phone.locator(".written-body .linked").count(), 1);
    await phone.getByRole("button", { name: "Counts", exact: true }).click();
    await phone.locator(".counts tr", { hasText: /^2\s*12\s*\+6$/ }).first().waitFor();
  });

  await phone.context().close();
  await step("phone: choosing a size changes the file and the model", async () => {
    const page = await open({ ...devices["Pixel 7"] }, plain, null);
    await bring(page, "tube.skein", 'pattern "Tube"\nyarn main: worsted #c8553d\nhook 3.5mm\ngauge 20 sc x 22 rows = 10cm\nsizes S, L\npart tube (rounds spiral):\nR1: mr 6\nR2-R4/12: sc 6');
    await page.getByLabel("Size to make").selectOption("L");
    await page.waitForFunction(() => /sizes S, L make L/.test(window.skeinText()));
    await view(page, (v) => v.getByLabel("Parts to show").selectOption("tube"));
    await page.getByText(/^After round 12$/).waitFor();
    await page.context().close();
  });

  await step("phone: a measurement changes the file and the model, and goes back", async () => {
    const page = await open({ ...devices["Pixel 7"] }, plain, "Hat to measure"), before = await readout(page), head = page.getByLabel("Around the head", { exact: true });
    // A pattern that is added asks for the measurements first.
    const asked = page.getByRole("dialog", { name: "Your measurements" }), first = asked.getByLabel("Around the head", { exact: true });
    assert.equal(await first.inputValue(), "54");
    await first.fill("50");
    await first.press("Enter");
    await page.waitForFunction(() => /make 50cm/.test(window.skeinText()));
    await asked.getByRole("button", { name: "Use these measurements" }).click();
    await asked.waitFor({ state: "detached" });
    // They stay at the top of the overview until the first stitch.
    assert.equal(await page.locator(".measures").count(), 1);
    assert.equal(await head.inputValue(), "50");
    await head.fill("40");
    await head.press("Enter");
    await page.waitForFunction(() => /input head = 54cm from 30cm to 64cm make 40cm, /.test(window.skeinText()));
    await changed(page, before);
    // The slider follows the hand, and the file follows when it rests.
    const slider = page.getByLabel("From the crown to the brim, by hand");
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => /input depth = 20cm from 10cm to 28cm make 21cm, /.test(window.skeinText()));
    // Out of range is not taken, and choosing is not changing the pattern.
    await head.fill("90");
    await head.press("Enter");
    assert.match(await text(page), /make 40cm/);
    assert.equal(await page.getByText("This copy has changes of your own.").count(), 0);
    await page.getByRole("button", { name: "Back to 54 cm" }).click();
    await page.waitForFunction(() => !/make 40cm/.test(window.skeinText()));
    assert.equal(await head.inputValue(), "54");
    await page.context().close();
  });

  await step("phone: a colour and a gauge from the overview, and a broken colour is no trap", async () => {
    const page = await open({ ...devices["Pixel 7"] }, plain, "Bear head"), before = await readout(page);
    await page.getByLabel("Colour of brown").fill("#ff88aa");
    await page.waitForFunction(() => /yarn brown: worsted #ff88aa/.test(window.skeinText()));
    await page.getByText("Use your own yarn").click();
    await page.getByLabel("Stitches in 10 cm").fill("10");
    await page.getByLabel("Stitches in 10 cm").press("Enter");
    await page.waitForFunction(() => /gauge 10 sc x 22 rows = 10cm/.test(window.skeinText()));
    await changed(page, before);
    for (const [label, n] of [["One ball", "100"], ["and in m", "170"]]) { const field = page.getByLabel(label).first(); await field.fill(n); await field.press("Enter"); }
    await page.waitForFunction(() => /yarn brown: worsted #ff88aa, 100g = 170m\n/.test(window.skeinText()));
    await tab(page, "Code");
    await edit(page, "yarn brown", ["Backspace", "Backspace", "nk"]);
    await page.reload();
    await page.locator(".chip.error").waitFor();
    await tab(page, "Overview");
    await page.getByText("The pattern file has an error").waitFor();
    await tab(page, "Make");
    await page.getByRole("button", { name: "Next stitch" }).waitFor();
    await page.goBack();
    await page.locator(".mine .card").waitFor();
    await page.getByRole("button", { name: "More for Bear head" }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    assert.equal(await page.locator(".mine .card").count(), 0);
    await page.getByRole("button", { name: "Undo" }).click();
    assert.equal(await page.locator(".mine .card").count(), 1);
    await page.context().close();
  });

  const wide = await open({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: shots ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] }, url);
  await step("wide: the file on disk appears, and edits reach it", async () => {
    assert.match(await text(wide), /Bear head/);
    await edit(wide, "stuff head firm", ["Enter", "stiff head 2"]);
    await wide.getByText("bear.skein is up to date").waitFor();
    await wide.waitForTimeout(600);
    assert.match(readFileSync(file, "utf8"), /stuff head firm\n\s*stiff head 2\n/);
  });
  await step("wide: an edit on disk reaches the viewer", async () => {
    const before = await readout(wide);
    writeFileSync(file, readFileSync(file, "utf8").replace("6cm", "4cm"));
    await wide.waitForFunction(() => document.querySelector(".cm-content").textContent.includes("4cm"));
    await changed(wide, before);
  });
  await step("wide: a cursor on a row lights up its stitches, with strain and the written pattern", async () => {
    await wide.locator(".cm-line", { hasText: "R6-R11" }).click();
    await wide.waitForTimeout(400);
    await snap(wide, "wide-row");
    // Nothing slides the page away under a cursor.
    assert.equal(await wide.evaluate(() => document.querySelector(".app").scrollLeft + document.scrollingElement.scrollLeft), 0);
    await tab(wide, "Read");
    await wide.locator(".written-body .linked").waitFor();
    await tab(wide, "Code");
    await wide.getByRole("button", { name: "Help", exact: true }).click();
    await wide.getByLabel("Go to").selectOption({ label: "Grammar" });
    await wide.getByRole("button", { name: "Close help" }).click();
    await view(wide, (v) => v.getByRole("button", { name: "Realistic" }).click());
    await wide.waitForTimeout(300);
    await snap(wide, "wide-yarn");
    await view(wide, (v) => v.getByRole("button", { name: /^Symbols/ }).click());
    await snap(wide, "wide-symbols");
    await view(wide, (v) => v.getByRole("button", { name: "Tension" }).click());
    await wide.locator(".cm-line", { hasText: "# A stuffed head" }).click();
    await wide.getByRole("button", { name: /^Show the tightest stitch, \d+%/ }).waitFor();
    await snap(wide, "wide-strain");
    await view(wide, (v) => v.getByRole("button", { name: "Stitch types" }).click());
    assert.match(await wide.getByRole("list", { name: "Stitch types" }).innerText(), /single crochet\s*\d+/);
    await snap(wide, "wide-stitches");
  });
  await wide.context().close();

  const sharing = await open({ viewport: { width: 1360, height: 820 }, permissions: ["clipboard-read", "clipboard-write"] }, plain, "Granny square");
  const flat = await open({ viewport: { width: 1280, height: 800 } }, plain, null);
  await step("wide: the flat chart follows the work, and a tap goes to a stitch", async () => {
    await flat.locator(".card", { hasText: "Granny" }).click();
    await flat.getByRole("button", { name: "Start making" }).click();
    for (let i = 0; i < 2; i++) await flat.getByRole("button", { name: "Round done" }).click();
    await flat.getByRole("button", { name: "Settings" }).click();
    await flat.getByRole("button", { name: /^Chart/ }).click();
    const canvas = flat.getByRole("img", { name: "Chart of Square" }), spot = async () => { await flat.waitForTimeout(400); return (await canvas.getAttribute("data-now")).split(" ").map(Number); }, count = () => flat.locator(".count").innerText(), next = flat.getByRole("button", { name: "Next stitch" });
    await flat.locator(".flat-chart canvas[data-now]").waitFor();
    for (let i = 0; i < 2; i++) await one(next);
    const before = await spot(), where = await count();
    for (let i = 0; i < 3; i++) await one(next);
    assert.notEqual(await count(), where);
    assert.notDeepEqual(await spot(), before);
    await canvas.click({ position: { x: before[0], y: before[1] } });
    assert.equal(await count(), where);
    assert.deepEqual(await spot(), before);
    // Looking around keeps the place, and one button leads back.
    await canvas.hover({ position: { x: 300, y: 400 } });
    await flat.mouse.wheel(0, -300);
    await flat.getByRole("button", { name: "Follow the work" }).click();
    assert.deepEqual(await spot(), before);
    assert.equal(await count(), where);
    await snap(flat, "wide-chart");
    // A corner is made one stitch at a time.
    await flat.getByRole("button", { name: "Round back" }).click();
    for (let i = 0; i < 9; i++) { assert.equal((await count()).split(/\s/)[0], `${i}`); await one(next); }
  });
  await step("wide: joining says so in both forms, and an eye turns the model to its place", async () => {
    await flat.locator(".home-button").click();
    await flat.locator(".card", { hasText: "Little cat" }).click();
    await flat.getByRole("button", { name: "Start making" }).click();
    await flat.locator(".row", { hasText: /round 5 of the leg 1/i }).click();
    for (const other of ["Show words", "Show symbols"]) {
      await flat.locator(".open", { hasText: /Join the pieces.*round 5 of the leg 1.*round 5 of the leg 2.*other side of the chain/is }).waitFor();
      await flat.getByRole("button", { name: other }).click();
    }
    const middle = await flat.locator("canvas").first().evaluate((el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; });
    for (const [n, id] of [[26, 534], [4, 512]]) {
      await flat.locator(".row", { hasText: `round 15 of the body at stitch ${n}.` }).click();
      await flat.locator(".open", { hasText: `at stitch ${n}.` }).waitFor();
      // The model of a round settles first, which takes longer on a slow machine. At rest, the eye stays where it is.
      const place = async () => (await flat.evaluate((i) => window.skeinScreen(i), id))?.x ?? NaN;
      let x = NaN, still = 0;
      for (let i = 0; i < 80 && still < 5; i++) { await flat.waitForTimeout(300); const now = await place(); still = Math.abs(now - x) < 0.5 ? still + 1 : 0; x = now; }
      assert.ok(still === 5, `stitch ${n} does not come to rest`);
      assert.ok(Math.abs(x - middle) < 60, `stitch ${n} at ${x}, middle ${middle}`);
    }
  });
  await flat.context().close();
  await step("wide: a shared link opens the same pattern", async () => {
    await sharing.locator(".title, .overview h1", { hasText: "Granny square" }).first().waitFor();
    await sharing.getByRole("button", { name: "More", exact: true }).click();
    await sharing.getByRole("button", { name: "Share a link" }).click();
    await sharing.getByText("Link copied").waitFor();
    const link = await sharing.evaluate(() => navigator.clipboard.readText());
    assert.match(link, /#p=[\w-]+$/);
    const other = await open({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: shots ? 2 : 1 }, link);
    assert.match(await text(other), /Granny square/);
    assert.equal(new URL(other.url()).hash, "");
    await snap(other, "wide-granny");
    await other.context().close();
  });
  await step("wide: a file with errors shows what comes before them", async () => {
    const before = await readout(sharing);
    await sharing.locator(".home-button").click();
    await bring(sharing, "broken.skein", bear.replace("R12: [sc 3, dec]", "R12: [sc 4, dec]"));
    await sharing.locator(".chip.error", { hasText: "Not shown: head from R12." }).waitFor();
    await changed(sharing, before);
    await snap(sharing, "wide-partial");
  });
  const chart = await open({ ...devices["Pixel 7"] }, plain, null);
  await step("phone: a row in two colours shows them in the list", async () => {
    const source = `pattern "Letter"\nyarn white: worsted #efe9dc\nyarn red: worsted #c8373d\nhook 4mm\ngauge 16 sc x 18 rows = 10cm\ngrid f: "." white, "x" red\n"xxx"\n"x.."\n"xx."\n"x.."\npart p (rows):\nR0: ch 8\nR1: skip 1, sc 7\nR2-R5: tch 1, sc 2, sc grid f, sc 2\n`;
    await bring(chart, "letter.skein", source);
    await chart.getByRole("heading", { name: "Letter" }).waitFor();
    await chart.getByRole("button", { name: "Start making" }).click();
    for (let i = 0; i < 3; i++) await chart.getByRole("button", { name: "Row done" }).click();
    for (let i = 0; i < 3; i++) await one(chart.getByRole("button", { name: "Next stitch" }));
    assert.match(await chart.locator(".what .unseen").textContent(), /^single crochet in red$/i);
    // Where a row changes colour, each sign has a band in the colour of its yarn.
    assert.deepEqual(await chart.locator(".row[data-past] .signs").last().locator("[data-made]").evaluateAll((all) => [...new Set(all.map((p) => p.style.background))].sort()), ["rgb(200, 55, 61)", "rgb(239, 233, 220)"]);
    assert.ok(await chart.locator(".open .signs rect[fill='rgb(200 55 61)']").count() > 0);
    await snap(chart, "phone-chart");
  });
  await chart.context().close();

  await step("the file cannot be reached without the key", async () => {
    const refused = await sharing.evaluate(() => new Promise((done) => { const w = new WebSocket(`ws://${location.host}/sync?key=wrong`); w.onopen = () => done(false); w.onerror = () => done(true); }));
    assert.equal(refused, true);
    problems.splice(0, problems.length, ...problems.filter((p) => !p.includes("/sync?key=wrong")));
  });
  await step("wide: a photo of the original stays with its pattern", async () => {
    const picture = await sharing.locator(".model canvas").screenshot();
    await sharing.getByLabel("Photo of the original").setInputFiles({ name: "original.png", mimeType: "image/png", buffer: picture });
    await sharing.getByAltText("The original").waitFor();
    // The whole model moves over, so that nothing of it is behind the photo.
    await sharing.waitForFunction(() => {
      const canvas = document.querySelector(".model canvas").getBoundingClientRect(), photo = document.querySelector(".photo").getBoundingClientRect();
      const across = Array.from({ length: 200 }, (_, id) => window.skeinScreen(id).x);
      return canvas.right <= photo.left && Math.min(...across) > canvas.left && Math.max(...across) < canvas.right;
    }, undefined, { timeout: 5000 });
    await sharing.waitForTimeout(200);
    await snap(sharing, "wide-photo");
    await sharing.locator(".home-button").click();
    await sharing.locator(".card", { hasText: "Beanie" }).click();
    await settled(sharing);
    assert.equal(await sharing.getByAltText("The original").count(), 0);
    await sharing.goBack();
    await sharing.locator(".mine .card", { hasText: "Bear head" }).click();
    await sharing.reload();
    await sharing.getByRole("button", { name: "Make the photo larger" }).click();
    await sharing.getByRole("button", { name: "Remove photo" }).click();
    await sharing.getByAltText("The original").waitFor({ state: "detached" });
    await sharing.getByLabel("Photo of the original").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
    await sharing.getByText("not a picture this browser can show").waitFor();
  });
  await sharing.context().close();
  await step("a plain web server can host it in a subfolder, as GitHub Pages does", async () => {
    const page = await open({ viewport: { width: 1360, height: 820 } }, `http://127.0.0.1:${pages.address().port}/skein/`, "Bear head");
    assert.match(await text(page), /Bear head/);
    await page.context().close();
  });
  await step("a pattern made again is a project of its own, and a newer file keeps the progress", async () => {
    const page = await open({ viewport: { width: 1360, height: 820 } }, plain, "Ball");
    await page.getByRole("button", { name: "Start making" }).click();
    for (let i = 0; i < 8; i++) await page.locator(".keys .go").click();
    await page.locator(".home-button").click();
    await page.getByRole("button", { name: "More for Ball" }).click();
    await page.getByRole("button", { name: /Make another/ }).click();
    await page.locator(".projects li").nth(1).waitFor();
    assert.match(await page.locator(".projects li").first().innerText(), /Number 2\s+Not started/);
    assert.match(await page.locator(".projects li").nth(1).innerText(), /Number 1\s+\d+% done, started on/);
    await page.locator(".projects input").fill("for Ana");
    await page.locator(".home-button").click();
    assert.equal(await page.locator(".mine .card").count(), 2);
    await page.locator(".mine .card", { hasText: "for Ana" }).waitFor();
    // A file with the same name asks first, and takes the place of both.
    await bring(page, "ball.skein", readFileSync(join(root, "examples/ball.skein"), "utf8").replace("#c8553d", "#3355cc"));
    await page.getByRole("button", { name: "Replace it" }).click();
    await page.getByText("Progress and notes are kept").waitFor();
    assert.equal(await page.locator(".mine .card").count(), 2);
    await page.locator(".mine .card", { hasText: "round" }).click();
    await page.getByRole("button", { name: "Continue" }).waitFor();
    await page.waitForFunction(() => /#3355cc/.test(window.skeinText()));
    assert.match(await page.locator(".start small").innerText(), /% done, started on/);
    await page.context().close();
  });
  await step("installed, it opens without a connection, and says which files it opens", async () => {
    const at = `http://127.0.0.1:${pages.address().port}/skein/`, page = await open({ viewport: { width: 1360, height: 820 } }, at, null);
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
    assert.equal(manifest.display, "standalone");
    assert.deepEqual(manifest.file_handlers[0].accept, { "text/plain": [".skein"] });
    // The page is in the hands of the worker once all files are kept.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.context().setOffline(true);
    await page.reload();
    await page.locator(".card", { hasText: "Granny" }).click();
    await page.locator(".size b").waitFor();
    await page.goto(`${at}docs/`);
    await page.getByRole("heading", { name: "Writing a pattern for Skein" }).waitFor();
    await page.context().close();
  });
  assert.deepEqual(problems, []);
} finally {
  pages.close();
  pages.closeAllConnections();
  await browser.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
