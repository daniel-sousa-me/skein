import { sizeText, writtenLines, workSteps, CONVENTIONS, TITLE, type CompileResult, type Pattern, type SimResult, type Terms, type WorkStep } from "@skein/core";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { Lines, Said } from "./Phrases.js";
import { lineOf, piecesOf, Shape, type Cell } from "./score.js";
import { Glyph, Signs } from "./Signs.js";
import { about } from "./store.js";
import { Mark } from "./ui.js";

/** A magazine has a cover, a leaflet begins with a band and goes on in columns, and plain pages save ink. */
export type Design = "magazine" | "leaflet" | "plain";
export type Size = "a4" | "letter" | "a5" | "a6";
/** Width and height in mm, and the letters that suit them, in pt. */
export const SIZES: Record<Size, [name: string, wide: number, high: number, letters: number]> = { a4: ["A4", 210, 297, 10.5], letter: ["Letter", 215.9, 279.4, 10.5], a5: ["A5", 148, 210, 9.5], a6: ["A6", 105, 148, 8] };

export interface Choice {
  design: Design; size: Size; rows: "words" | "symbols" | "both"; terms: Terms; full: boolean;
  /** The size of the letters, where 1 is the usual one. */
  scale: number;
  /** Whether the symbol charts follow the rows, or stand for them. */
  chart: "none" | "with" | "only";
  materials: boolean; boxes: boolean; notes: boolean;
  /** The parts to leave out, by their names in the file. */
  without: string[];
}
interface Props { source: string; result: CompileResult; measured: SimResult["measurements"]; notes: Record<string, string>; /** Symbol charts as pictures, with the part each is of. */ charts: { part: string; svg: string }[]; picture: string | undefined; choice: Choice }

/** All that goes on the paper, one block after the other. `paginate` then puts the blocks on pages. */
export function Flow({ source, result, measured, notes, charts, picture, choice }: Props) {
  const { design, terms, full, rows, boxes, without } = choice, pattern = result.pattern!, ast = result.ast!, { phrases } = CONVENTIONS[terms];
  const lines = useMemo(() => writtenLines(result, { terms, full }), [result, terms, full]), steps = useMemo(() => workSteps(result, { terms, full }), [result, terms, full]), pieces = useMemo(() => piecesOf(pattern, steps, steps.length), [pattern, steps]);
  const text = about(source), size = sizeText(measured.boundsCm, terms);
  const facts = <ul className="p-facts">{ast.yarns.map((y) => <li key={y.id}><i style={{ background: y.yarn.color }} />{y.id === "main" ? "" : `${y.id.replace(/_/g, " ")}, `}{y.yarn.weight}</li>)}<li>{phrases.hook.replace("{mm}", String(ast.hookMm))}</li><li>{size}</li></ul>;
  const image = picture && <div className="p-picture"><img src={picture} alt="" /></div>;
  const brand = <strong className="p-brand"><Mark />{TITLE}</strong>;
  const out: ReactNode[] = [<div key="brand" data-page="brand">{brand}</div>, design === "magazine" ? <section key="cover" data-page="cover" className="p-cover">{brand}<h1>{ast.name}</h1>{text && <p>{text}</p>}<div className="p-art"><Doily />{image}</div>{facts}<Edging shells={Math.round(SIZES[choice.size][1] / 10)} /></section>
    : <header key="band" className="p-band" data-page="band"><div><h1>{ast.name}</h1>{text && <p>{text}</p>}{design === "leaflet" ? facts : <p>{size}</p>}</div>{image && <div className="p-art">{design === "leaflet" && <Doily />}{image}</div>}{design === "leaflet" && <Edging shells={Math.round(SIZES[choice.size][1] / 8)} />}</header>];
  if (choice.notes && notes[""]) out.push(<p key="notes" className="p-note">{notes[""]}</p>);

  let skip = false, part: string | undefined;
  const key = (rows !== "words" && choice.materials && <Key pattern={pattern} steps={steps} />) || undefined;
  let keyed = !key;
  if (choice.chart !== "only") lines.forEach((l, i) => {
    if (l.text.startsWith("# ") || !l.text) return;
    if (l.text.startsWith("## ")) {
      const own = l.source === undefined ? undefined : ast.parts.find((p) => p.span.line === l.source), title = l.text.slice(3);
      part = own?.id;
      skip = own ? without.includes(own.id) : title === phrases.finishing ? without.length > 0 : !choice.materials;
      if (own && !keyed) { keyed = true; out.push(<div key="key" className="p-key">{key}</div>); }
      if (skip) return;
      const piece = own && pieces.find((p) => p.part.replace(/\[\d+\]$/, "") === own.id);
      out.push(<h2 key={i} data-with-next>{piece && <Shape piece={{ ...piece, made: Infinity, colors: piece.colors.map(() => "currentColor") }} wide={34} high={34} />}<span>{title}</span>{design !== "plain" && <Chain />}</h2>);
      return;
    }
    if (skip || l.text.startsWith("Finished size") || l.text === size) return;
    const words = l.text.replace(/^- /, ""), yarn = ast.yarns.find((y) => y.span.line === l.source), does = l.source !== undefined && !yarn;
    if (!does) { out.push(<div key={i} className={l.text.startsWith("- ") ? "p-need" : "p-text"}>{yarn && <i style={{ background: yarn.yarn.color }} />}{words}</div>); return; }
    // A line for many rows stands for all of them, and has a box for each.
    const of = l.row && steps.find((s) => s.source === l.source && s.id.endsWith(`.R${/\d+/.exec(l.row!.label)?.[0] ?? 0}`)), again = l.row ? new Set(steps.filter((s) => s.source === l.source && /\d+/.exec(l.row!.label) && s.moves.length && (l.row!.label.match(/\d+/g)!.length > 1 || s === of)).map((s) => s.id.replace(/^.*\.R/, ""))).size : 1;
    const mine = choice.notes ? [...new Set(steps.filter((s) => s.source === l.source && notes[s.id]).map((s) => notes[s.id]))] : [], ticks = Math.min(60, Math.max(1, again));
    const number = l.row && (l.row.label.match(/\d+/g)?.join("–") ?? "•"), sign = rows !== "words" && of?.phrases && pattern.stitches.length < 60000;
    out.push(<div key={i} className="p-row" data-part={part}>
      {l.row && <b className="p-n">{number}</b>}
      <div className="p-what">
        {sign && <Signs pattern={pattern} step={of} line={lineOf(pattern, of)} p={rows === "both" ? 15 : 18} />}
        {(!sign || rows === "both") && (l.row ? l.row.phrases[0]?.lead ? <Lines phrases={l.row.phrases} /> : <Said phrases={l.row.phrases} /> : words)}
        {boxes && ticks > 1 && <span className="p-ticks">{Array.from({ length: ticks }, (_, k) => <i key={k} />)}</span>}
        {mine.map((n, k) => <em key={k}>{n}</em>)}
      </div>
      {l.row && <small>{l.row.count}</small>}
      {boxes && <i className="p-tick" data-none={ticks > 1 || undefined} />}
    </div>);
  });
  if (choice.chart !== "none") for (const c of charts) if (!without.includes(c.part.replace(/\[\d+\]$/, ""))) {
    const [, w, h] = /width="(\d+)" height="(\d+)"/.exec(c.svg)!;
    out.push(<figure key={`chart ${c.part}`} className="p-chart" data-page="chart" style={{ "--w": w, "--ratio": Number(w) / Number(h) } as CSSProperties} dangerouslySetInnerHTML={{ __html: c.svg }} />);
  }
  return <>{out}</>;
}

const ray = (a: number, r: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
/** A doily in chart symbols, for a model to stand in front of. Lines take little ink, and no page is soaked. */
function Doily() {
  const d: string[] = [], ovals: [number, number, number][] = [];
  const posts = (n: number, from: number, to: number, bars: number) => { for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n, w = 1.5; d.push(`M${ray(a, from)}L${ray(a, to)}M${ray(a - w / to, to)}L${ray(a + w / to, to)}`); for (let b = 0; b < bars; b++) { const r = from + (to - from) * (0.5 + 0.16 * b); d.push(`M${ray(a - 1.2 / r, r - 0.6)}L${ray(a + 1.2 / r, r + 0.6)}`); } } };
  const chains = (n: number, r: number) => { for (let i = 0; i < n; i++) ovals.push([r, (i * 360) / n, 1.9]); };
  const fans = (n: number, from: number, to: number) => { for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n; for (let k = -3; k <= 3; k++) { const b = a + (k / 7) * ((2 * Math.PI) / n), top = to - 0.45 * k * k; d.push(`M${ray(a, from)}L${ray(b, top)}M${ray(b - 1.2 / top, top)}L${ray(b + 1.2 / top, top)}`); } } };
  posts(16, 6, 17, 1); chains(32, 20); posts(32, 23, 36, 2); chains(56, 39.500); fans(16, 43, 57); chains(80, 61); posts(80, 64.500, 75, 1); chains(104, 78.500); fans(24, 82, 97);
  return <svg className="p-doily" viewBox="-100 -100 200 200" aria-hidden="true"><circle r="4" /><path d={d.join("")} />{ovals.map(([r, a, w], i) => <ellipse key={i} cx={r} rx="0.85" ry={w} transform={`rotate(${a.toFixed(2)})`} />)}</svg>;
}
/** A border of shells. */
function Edging({ shells }: { shells: number }) {
  const d = Array.from({ length: shells }, (_, i) => { const x = 20 * i + 10; return `M${x - 10} 13q5 3 10 0q5 3 10 0` + [-3, -2, -1, 0, 1, 2, 3].map((k) => { const a = -Math.PI / 2 + k * 0.42, c = Math.cos(a), s = Math.sin(a); return `M${x} 13L${(x + 9 * c).toFixed(2)} ${(13 + 10.5 * s).toFixed(2)}m${(1.2 * s).toFixed(2)} ${(-1.2 * c).toFixed(2)}l${(-2.4 * s).toFixed(2)} ${(2.4 * c).toFixed(2)}`; }).join(""); }).join("");
  return <svg className="p-edging" viewBox={`0 0 ${20 * shells} 16`} aria-hidden="true"><path d={d} /></svg>;
}
/** A chain that goes on from a heading to the edge. */
function Chain() { return <svg className="p-chain" viewBox="0 0 1200 10" preserveAspectRatio="xMinYMid slice" aria-hidden="true">{Array.from({ length: 80 }, (_, i) => <ellipse key={i} cx={8 + 15 * i} cy="5" rx="6.6" ry="3" />)}</svg>; }

/** What each symbol stands for. */
function Key({ pattern, steps }: { pattern: Pattern; steps: WorkStep[] }) {
  const found = new Map<string, Cell>();
  for (const s of steps) for (const c of s.moves.length ? lineOf(pattern, s).cells : []) {
    const m = s.moves[c.from], name = (m.within?.text ?? m.text).replace(/^.*?, (?=\S)/, "").replace(/ \(.*\)$/, "").replace(/ (?:in|into|em|no|na|num|numa) .*$/, "");
    // Groups are drawn from the same symbols, and need no line of their own.
    if (/^\(|\d/.test(name) || !name || found.has(name)) continue;
    found.set(name, c);
  }
  return <>{[...found].map(([name, c]) => <span key={name}><Glyph cell={c} p={15} mixed={false} />{name}</span>)}</>;
}

/**
 * Moves the blocks of the flow onto pages of a fixed size, so that what is on the screen is what the
 * printer gets. A heading goes with what follows it.
 */
export function paginate(doc: Document, flow: HTMLElement, name: string, design: Design): number {
  doc.querySelectorAll(".page").forEach((p) => p.remove());
  let body: HTMLElement | undefined, count = 0;
  const open = (kind = "") => {
    const page = doc.createElement("section");
    page.className = `page ${kind}`;
    body = doc.createElement("div");
    body.className = "p-body";
    page.append(body);
    count++;
    if (!kind.includes("cover")) { const foot = doc.createElement("footer"); foot.innerHTML = "<span></span><b></b>"; foot.firstElementChild!.textContent = name; foot.lastElementChild!.textContent = String(count); foot.prepend(flow.querySelector(".p-brand")!.cloneNode(true)); page.append(foot); }
    doc.body.append(page);
    return page;
  };
  const over = () => body!.scrollHeight > body!.clientHeight + 1 || body!.scrollWidth > body!.clientWidth + 1;
  let single = false;
  for (const from of [...flow.children] as HTMLElement[]) {
    const block = from.cloneNode(true) as HTMLElement, kind = block.dataset.page;
    if (kind === "brand") continue;
    if (kind === "cover") { open("cover"); body!.append(block); body = undefined; continue; }
    if (kind === "band") { const page = open("first"); page.insertBefore(block, body!); body!.style.top = `calc(${block.offsetHeight}px + ${design === "plain" ? 0 : 6}mm)`; continue; }
    if (kind === "chart") {
      // Small charts share a page, and the first may go below the title.
      if (!body) open("wide"); else if (!single) { if (body.children.length) open("wide"); else body.parentElement!.classList.add("wide"); }
      single = true;
      body!.append(block);
      if (over() && body!.children.length > 1) { open("wide"); body!.append(block); }
      if (over()) block.style.width = `${(block.offsetWidth * body!.clientHeight * 0.98) / body!.scrollHeight}px`;
      continue;
    }
    if (!body || single) { open(); single = false; }
    body!.append(block);
    if (!over() || body!.children.length === 1) continue;
    const moved = [block];
    for (let before = block.previousElementSibling as HTMLElement | null; before?.dataset.withNext !== undefined && before.previousElementSibling; before = before.previousElementSibling as HTMLElement | null) moved.unshift(before);
    open();
    body!.append(...moved);
  }
  return count;
}

/** The styles of the app without those for some screens, and those of the paper. */
export function paperStyle({ design, size, scale }: Choice, main: string): string {
  const own: string[] = [];
  for (const sheet of document.styleSheets) {
    try { for (const r of sheet.cssRules) if (!(r instanceof CSSMediaRule)) own.push(r.cssText.replace(/url\("?([^")]+)"?\)/g, (_, u: string) => `url("${new URL(u, sheet.href ?? document.baseURI)}")`)); } catch { /* a style sheet of an extension */ }
  }
  const [, wide, high, letters] = SIZES[size], small = wide < 160, edge = wide < 120 ? 8 : small ? 11 : 15, columns = design === "leaflet" && !small ? 2 : 1;
  return `${own.join("\n")}
@page { size: ${wide}mm ${high}mm; margin: 0; }
:root { color-scheme: light; font-size: ${letters * scale}pt; line-height: 1.42; --main: ${main}; --deep: color-mix(in oklab, ${main} 55%, #14265c); --key: color-mix(in oklab, ${main} 11%, #fff); --ink: #1b2440; --ink-2: #56607e; --line: color-mix(in oklab, ${main} 45%, #fff); }
html, body { height: auto; } body { overflow: auto; margin: 0; background: #b9c1cd; color: var(--ink); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
#flow { position: absolute; visibility: hidden; width: ${wide}mm; height: 0; overflow: hidden; }
.page { position: relative; width: ${wide}mm; height: ${high - 0.2}mm; overflow: hidden; background: #fff; break-after: page; margin: 7mm auto; box-shadow: 0 2px 14px rgb(0 0 0 / .25); }
.page:last-child { break-after: auto; }
@media print { body { background: none; } .page { margin: 0; box-shadow: none; } #flow { display: none; } }
.p-body { position: absolute; inset: ${edge}mm ${edge}mm ${edge + 5}mm; ${columns > 1 ? `columns: ${columns}; column-gap: 9mm; column-fill: auto;` : ""} } .wide .p-body { columns: auto; }
.page > footer { position: absolute; inset: auto ${edge}mm ${edge * 0.5}mm; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 4mm; font-size: .85em; color: var(--ink-2); }
.p-brand { display: inline-flex; align-items: center; gap: .3em; font-size: 1.15em; color: var(--ink); } .p-brand .logo { width: 1.15em; height: 1.15em; } .p-cover .p-brand { font-size: 1.6em; color: inherit; margin-bottom: 6mm; } .p-cover .p-brand .logo { fill: currentColor; }
.page > footer b { justify-self: end; min-width: 2.1em; text-align: center; border: .35mm solid var(--main); border-radius: 1em; padding: .05em .4em; color: var(--ink); }
.page h1 { font-size: ${small ? 2.2 : 2.9}em; line-height: 1.05; text-wrap: balance; }
.page h2 { display: flex; align-items: center; gap: 3mm; margin: 6mm 0 1.5mm; font-size: 1.45em; break-after: avoid; break-inside: avoid; } .page h2:first-child { margin-top: 0; } .page h2 .shape { flex: none; color: var(--main); }
.p-chain { flex: 1; min-width: 0; width: 0; height: 2.8mm; } .p-chain, .p-edging, .p-doily { fill: none; stroke: var(--main); stroke-linecap: round; } .p-chain { stroke-width: 1.3; } .p-edging { display: block; width: 100%; stroke-width: .75; } .p-doily { position: absolute; inset: 0; width: 100%; height: 100%; stroke-width: .5; opacity: .75; }
.p-art { position: relative; } .p-art .p-picture { position: absolute; inset: 9%; }
.p-facts { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 1.5mm 5mm; } .p-facts li { display: flex; align-items: center; gap: 2mm; } .p-facts i, .p-need i { width: 1.25em; height: 1.25em; flex: none; border-radius: 50%; box-shadow: 0 0 0 .5mm #fff, 0 0 0 .7mm rgb(0 0 0 / .25); }
.p-picture img { display: block; width: 100%; height: 100%; object-fit: contain; }
.cover .p-body { inset: 0; } .p-cover { height: 100%; padding: ${edge * 1.2}mm ${edge * 1.1}mm; display: flex; flex-direction: column; } .p-cover h1 { font-size: ${small ? 3.4 : 5.4}em; } .p-cover > p { font-size: 1.3em; line-height: 1.35; max-width: 32em; margin: 4mm 0 0; } .p-cover .p-art { flex: 1; min-height: 0; margin: 4mm 0; } .p-cover .p-edging { margin-top: 5mm; } .p-cover .p-facts { font-size: 1.1em; }
.p-band { position: relative; background: none; border: 0; display: grid; grid-template-columns: minmax(0, 1fr) ${small ? "34%" : "38%"}; gap: 5mm; align-items: center; padding: ${edge * 0.7}mm ${edge}mm 0; } .p-band .p-edging { grid-column: 1 / -1; } .p-band:not(:has(.p-art)) { grid-template-columns: 1fr; } .p-band p { margin: 2mm 0 3mm; line-height: 1.35; } .p-band .p-art { aspect-ratio: 1; }
.p-need, .p-text { padding: .8mm 2mm; display: flex; gap: 2.5mm; align-items: center; break-inside: avoid; } .p-text { color: var(--ink-2); padding-block: 2mm; }
.p-row { display: flex; align-items: flex-start; gap: 3mm; padding: 1.5mm 2mm; border-bottom: .25mm solid var(--line); break-inside: avoid; } .p-n { flex: none; min-width: 2.1em; text-align: center; color: var(--deep); } .p-what { flex: 1; min-width: 0; } .p-what > * + * { margin-top: 1mm; } .p-row > small { font-size: 1em; font-weight: 800; color: var(--deep); padding-top: .05em; } .p-row em { display: block; font-style: normal; color: var(--deep); } .p-row em::before { content: "✎ "; }
.p-what .said { display: block; } .p-what .phrases { font-size: 1em; } .p-what .phrases li:not(.block) { padding: .2mm 0; } .p-what .phrases .lead { padding: 0 !important; font-size: 1em; } .p-what .signs { padding-block: .4mm; } .page .phrases small { font-size: 1em; }
.p-tick, .p-ticks i { flex: none; display: inline-block; width: 1.15em; height: 1.15em; border: .35mm solid var(--deep); border-radius: .3em; background: #fff; margin-top: .12em; } .p-tick[data-none] { visibility: hidden; } .p-ticks { display: flex; flex-wrap: wrap; gap: 1.2mm; } .p-ticks i { margin: 0; } .p-ticks i:nth-child(5n) { margin-right: 1.6mm; }
.p-key { display: flex; flex-wrap: wrap; gap: 1mm 6mm; margin: 4mm 0 0; padding: 2mm 4mm; border: .3mm solid var(--line); border-radius: 3mm; break-inside: avoid; } .p-key span { display: inline-flex; align-items: center; gap: 2mm; } .p-note { margin: 0 0 3mm; padding: 2.5mm 4mm; border: .3mm solid var(--line); border-radius: 3mm; break-inside: avoid; }
/* A symbol is about 5 mm wide, or 8 on a page of its own, and less only where the paper ends. */
.p-chart { margin: 0; --u: .18mm; width: min(100%, var(--w) * var(--u), (${high - 0.2 - 2 * edge - 5}mm - 10mm) * var(--ratio) + 10mm); } .p-chart:only-child { --u: .3mm; } .p-chart svg { display: block; width: 100%; height: auto; }
.wide .p-body { display: flex; flex-wrap: wrap; gap: 4mm; justify-content: space-evenly; align-content: space-evenly; align-items: center; }
${design !== "plain" ? "" : `:root { --main: #111; --deep: #333; --key: #ededed; --line: #ccc; --ink: #111; --ink-2: #444; }
.page h2 { padding: 0 0 1mm; border-bottom: .5mm solid #111; } .page h2 .shape { display: none; } .p-band .p-art { width: 80%; justify-self: end; } .p-art .p-picture { inset: 0; } .signs [data-made] { background: none !important; color: inherit !important; }`}
`;
}
