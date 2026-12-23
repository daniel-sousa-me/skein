// Turns the guide, the reference and the page for assistants into plain web pages beside the viewer,
// and puts their text there too, for assistants that read Markdown.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url), out = new URL("packages/viewer/public/docs/", root);
const PAGES = [["GUIDE", "index", "guide", "Guide"], ["REFERENCE", "reference", "reference", "Reference"], ["ASSISTANTS", "assistants", "assistants", "For assistants"]];

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Code, bold and links inside a line. */
function inline(s) {
  return s.split(/(`[^`]+`)/).map((t) => (t.startsWith("`") && t.length > 2 ? `<code>${escape(t.slice(1, -1))}</code>`
    : escape(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>').replace(/&lt;(https:\/\/[^\s&]+)&gt;/g, '<a href="$1">$1</a>'))).join("");
}
const slug = (s) => s.toLowerCase().replace(/`/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Only what these pages use of Markdown. */
export function html(text) {
  const lines = text.split("\n"), body = [], heads = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], h = /^(#{1,3}) (.*)/.exec(l);
    if (!l.trim()) continue;
    const take = (go) => { const from = i; while (i + 1 < lines.length && go(lines[i + 1])) i++; return lines.slice(from, i + 1); };
    if (h) { const n = h[1].length, id = slug(h[2]); if (n === 2) heads.push([id, h[2]]); body.push(`<h${n} id="${id}">${inline(h[2])}</h${n}>`); continue; }
    if (l.startsWith("```")) { const code = take((x) => !x.startsWith("```")).slice(1); i++; body.push(`<pre>${escape(code.join("\n"))}</pre>`); continue; }
    if (l.startsWith("|")) {
      const rows = take((x) => x.startsWith("|")).filter((_, n) => n !== 1).map((r) => r.trim().slice(1, -1).split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, "|"))));
      body.push(`<div class="table"><table><thead><tr>${rows[0].map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    const list = /^(- |\d+\. )/;
    if (list.test(l)) { const tag = l.startsWith("-") ? "ul" : "ol"; body.push(`<${tag}>${take((x) => list.test(x)).map((x) => `<li>${inline(x.replace(list, ""))}</li>`).join("")}</${tag}>`); continue; }
    body.push(`<p>${inline(take((x) => x.trim() !== "" && !/^(#|\||```|- |\d+\. )/.test(x)).join(" "))}</p>`);
  }
  return { body: body.join("\n"), heads };
}

const STYLE = `
:root { color-scheme: light dark; --paper: #fff; --ground: #f1f5fd; --ink: #14265c; --ink-2: #4b5b90; --line: #c0cdea; --key: #dde6f8; --go: #d81b54; }
@media (prefers-color-scheme: dark) { :root { --paper: #1b2f66; --ground: #0f1e49; --ink: #e6edff; --ink-2: #a9b9e6; --line: #36508f; --key: #20366f; --go: #ff7fa3; } }
* { box-sizing: border-box; } html { scroll-padding-top: 76px; }
body { margin: 0; background: var(--ground); color: var(--ink); font: 17px/1.6 "M PLUS Rounded 1c", ui-rounded, "Hiragino Maru Gothic ProN", Quicksand, "Segoe UI", system-ui, sans-serif; }
header { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 22px; padding: 10px 24px; background: var(--ground); border-bottom: 1px solid var(--line); }
.brand { display: inline-flex; align-items: center; gap: 8px; font-weight: 800; font-size: 20px; color: inherit; text-decoration: none; } .brand svg { width: 26px; height: 26px; fill: var(--go); }
nav { display: flex; gap: 4px; } nav a { padding: 8px 12px; border-radius: 9px; color: inherit; text-decoration: none; font-weight: 700; } nav a[aria-current] { background: var(--key); }
.frame { display: grid; grid-template-columns: 220px minmax(0, 760px); gap: 40px; padding: 28px 24px 80px; max-width: 1080px; margin: 0 auto; }
.toc { position: sticky; top: 84px; align-self: start; max-height: calc(100vh - 100px); overflow: auto; display: grid; gap: 2px; font-size: 15px; } .toc a { color: var(--ink-2); text-decoration: none; padding: 4px 0; } .toc a:hover { color: var(--ink); }
main > :first-child { margin-top: 0; } h1 { font-size: 38px; line-height: 1.15; margin: 0 0 16px; } h2 { font-size: 26px; margin: 48px 0 10px; line-height: 1.2; } h3 { font-size: 20px; margin: 30px 0 8px; }
a { color: inherit; text-decoration-color: var(--go); text-decoration-thickness: 2px; text-underline-offset: 3px; }
code { font: 0.88em/1.4 ui-monospace, "SF Mono", Menlo, Consolas, monospace; background: var(--key); border-radius: 5px; padding: 1px 5px; overflow-wrap: anywhere; }
pre { font: 14.5px/1.55 ui-monospace, "SF Mono", Menlo, Consolas, monospace; background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; overflow-x: auto; }
.table { overflow-x: auto; margin: 14px 0; } table { border-collapse: collapse; width: 100%; font-size: 15.5px; } th, td { text-align: left; vertical-align: top; padding: 7px 14px 7px 0; border-bottom: 1px solid var(--line); } th { font-size: 14px; color: var(--ink-2); } td:first-child code { white-space: nowrap; }
li { margin: 4px 0; } .raw { margin-top: 56px; font-size: 15px; color: var(--ink-2); }
@media (max-width: 820px) { .frame { grid-template-columns: minmax(0, 1fr); gap: 0; padding: 20px 16px 60px; } .toc { display: none; } h1 { font-size: 30px; } h2 { font-size: 23px; } header { padding: 8px 16px; } nav a { padding: 8px 9px; } }
@media print { header, .toc { display: none; } .frame { display: block; } body { background: #fff; } }`;

const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.74 22.56C8.15 20.25 3.86 13.65 2.1 6.28 1.44 3.42 3.09 1.44 5.51 1.44 7.93 1.44 9.47 3.09 10.13 5.73L11.74 12.55ZM12.26 22.56C15.85 20.25 20.14 13.65 21.9 6.28 22.56 3.42 20.91 1.44 18.49 1.44 16.07 1.44 14.53 3.09 13.87 5.73L12.26 12.55Z"/></svg>';

export function docs() {
  mkdirSync(out, { recursive: true });
  for (const [file, page, raw, title] of PAGES) {
    // In the text for assistants, the links between the pages lead to the text as well.
    const text = readFileSync(new URL(`docs/${file}.md`, root), "utf8").replace(/\r\n/g, "\n");
    writeFileSync(new URL(`${raw}.md`, out), text.replace(/\]\((assistants|reference)\.html\)/g, "]($1.md)"));
    const { body, heads } = html(text.replace(/\]\(guide\.md\)/g, "](./)").replace(/\]\((assistants|reference)\.md\)/g, "]($1.html)"));
    const name = /^# (.*)/m.exec(text)?.[1] ?? title;
    writeFileSync(new URL(`${page}.html`, out), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">
<link rel="icon" href="../icon.svg" type="image/svg+xml"><link rel="alternate" type="text/markdown" href="${raw}.md"><title>${escape(name)}</title><style>${STYLE}</style></head>
<body><header><a class="brand" href="../">${MARK}Skein</a><nav aria-label="Documentation">${PAGES.map(([, p, , t]) => `<a href="${p === "index" ? "./" : `${p}.html`}"${p === page ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav></header>
<div class="frame"><aside class="toc" aria-label="On this page">${heads.map(([id, t]) => `<a href="#${id}">${escape(t.replace(/`/g, ""))}</a>`).join("")}</aside>
<main>${body}
<p class="raw">This page as text, for an assistant: <a href="${raw}.md">${raw}.md</a></p></main></div></body></html>
`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) docs();
