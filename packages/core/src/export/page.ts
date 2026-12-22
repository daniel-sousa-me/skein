import { charts } from "../chart/chart.js";
import type { CompileResult } from "../compile/compile.js";
import { renderSvg } from "../render/svg.js";
import type { SimResult } from "../sim/simulate.js";
import { sizeText, writtenLines, type WriteOptions } from "./written.js";

const STYLE = `
:root { color-scheme: light; font: 11.5pt/1.5 system-ui, sans-serif; color: #1d2527; background: #fff; }
body { max-width: 720px; margin: 0 auto; padding: 24px; }
h1 { font-size: 24pt; line-height: 1.15; margin: 0 0 12pt; }
h2 { font-size: 13pt; margin: 16pt 0 4pt; break-after: avoid; }
p { margin: 6pt 0; }
figure { margin: 0 0 12pt; } figure svg { display: block; width: 100%; height: auto; max-height: 95mm; }
figure.chart svg { width: auto; max-width: 100%; max-height: 240mm; margin: 0 auto; } figure.chart { break-inside: avoid; }
ul { margin: 0; padding: 0; list-style: none; }
li { padding: 1.5pt 0 1.5pt 18pt; position: relative; break-inside: avoid; }
li::before { content: "\\2022"; position: absolute; left: 5pt; }
li.do::before { content: ""; left: 0; top: 5pt; width: 8pt; height: 8pt; border: 1pt solid #4c585b; border-radius: 2pt; }
li em, p em { display: block; color: #1f5f5b; }
.boxes { display: block; line-height: 0; padding: 2pt 0; } .boxes i { display: inline-block; width: 8pt; height: 8pt; margin: 0 4pt 4pt 0; border: 1pt solid #4c585b; border-radius: 2pt; } .boxes i:nth-child(5n) { margin-right: 10pt; }
@page { margin: 16mm; }
@media print { body { max-width: none; padding: 0; } }
`;

/** `notes` are the reader's own: about everything, and about the steps on one line of the file. */
export interface PageOptions extends WriteOptions { charts?: boolean; notes?: { all?: string | undefined; line(n: number): string[] } }

/** The written pattern as one web page to print, with a picture, a box to tick for each step, and symbol charts if asked for. */
export function exportPage(result: CompileResult, sim: SimResult, opts: PageOptions): string {
  const pattern = result.pattern!;
  const out: string[] = [];
  let list = false;
  const close = () => { if (list) out.push("</ul>"); list = false; };
  for (const { text, source } of writtenLines(result, opts)) {
    if (!text) continue;
    if (text.startsWith("- ")) {
      if (!list) out.push("<ul>");
      list = true;
      // Yarns come from a line of the file too, but are not steps.
      const step = source !== undefined && !(result.ast!.yarns.some((y) => y.span.line === source));
      // A line for many rows has a box for each of them.
      const rows = step ? Math.max(0, ...pattern.parts.map((p) => p.rows.filter((r) => r.stitches.length > 0 && pattern.stitches[r.stitches[0]].span.line === source).length)) : 0;
      const boxes = rows > 1 && rows <= 200 ? `<span class="boxes">${"<i></i>".repeat(rows)}</span>` : "";
      const notes = step ? opts.notes?.line(source!) ?? [] : [];
      out.push(`<li${step && !boxes ? ' class="do"' : ""}>${escape(text.slice(2))}${boxes}${notes.map((n) => `<em>${escape(n)}</em>`).join("")}</li>`);
      continue;
    }
    close();
    if (text.startsWith("## ")) out.push(`<h2>${escape(text.slice(3))}</h2>`);
    else if (text.startsWith("# ")) out.push(`<h1>${escape(text.slice(2))}</h1>`, `<figure>${renderSvg(pattern, sim, { view: "preview" })}</figure>`, `<p>${escape(sizeText(sim.measurements.boundsCm, opts.terms))}</p>`, ...(opts.notes?.all ? [`<p><em>${escape(opts.notes.all)}</em></p>`] : []));
    else out.push(`<p>${escape(text)}</p>`);
  }
  close();
  if (opts.charts) for (const c of charts(result, opts)) out.push(`<figure class="chart">${c.svg}</figure>`);
  return `<!DOCTYPE html>
<html lang="${opts.terms === "pt" ? "pt" : opts.terms === "uk" ? "en-GB" : "en-US"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(pattern.name)}</title><style>${STYLE}</style></head>
<body>
${out.join("\n")}
</body>
</html>
`;
}

function escape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
