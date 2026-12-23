import type { CompileResult } from "../compile/compile.js";
import { CONVENTIONS, type PhraseKey } from "../data/conventions.js";
import type { Terms } from "../export/written.js";
import { lettering, textWidth, wrap } from "../render/lettering.js";
import { mix, toHex, yarnColor, type Rgb } from "../render/segments.js";
import { escapeXml, f2 } from "../render/svg.js";
import type { Part, Pattern, Stitch } from "../types.js";
import { layChart, type Chart, type Sign, type Spot } from "./layout.js";
import { oval, strokes, traits, type Stroke, type Traits } from "./signs.js";

export interface PartChart { part: string; svg: string }

const PAPER: Rgb = [0xff, 0xff, 0xff], INKS: Rgb[] = [[0x1d, 0x25, 0x27], [0x1a, 0x5f, 0xb0]], GREY = "#9aa3a5";

/** A symbol chart of every part, with a key. Copies of a part look alike, so they share one. */
export function charts(result: CompileResult, opts: { terms: Terms; width?: number }): PartChart[] {
  const pattern = result.pattern!;
  return result.ast!.parts.map((p) => {
    const part = pattern.parts.find((q) => q.id === p.id || q.id === `${p.id}[1]`)!, say = speaker(opts.terms);
    const name = p.id.replace(/_/g, " "), title = name.charAt(0).toUpperCase() + name.slice(1);
    return { part: p.id, svg: draw(pattern, part, layChart(pattern, part), p.copies > 1 ? say("make", { part: title, n: p.copies }) : title, opts) };
  });
}

function speaker(terms: Terms) {
  const c = CONVENTIONS[terms];
  return (key: PhraseKey, values: Record<string, string | number> = {}) => c.phrases[key].replace(/\{(\w+)\}/g, (_, n: string) => String(values[n] ?? ""));
}

/** The abbreviation and the name of a sign, as the written pattern has them. */
function nameOf(pattern: Pattern, t: Traits, terms: Terms): string {
  const c = CONVENTIONS[terms], say = speaker(terms), st = pattern.stitchDefs[t.kind].terms[terms], name = c.names[t.kind];
  let short = st, long = name;
  if (t.form && t.form !== "cluster") { short = say(t.form, { st, n: t.legs }); long = say(`${t.form}Name`, { st, n: t.legs }); }
  else {
    if (t.post) { short = say(t.post === "front" ? "frontPost" : "backPost", { st }); long = say(t.post === "front" ? "frontPostName" : "backPostName", { name }); }
    if (t.form === "cluster") { short = say("inNext", { items: say("tog", { st: short, n: t.legs }) }); long = say("bobbleName", { st, n: t.legs }); }
    else if (t.over > 1) { long = say("togName", { st: short, n: t.over }); short = say("tog", { st: short, n: t.over }); }
  }
  if (t.loop) { short = say(t.loop === "front" ? "frontLoop" : "backLoop", { item: short }); long += `, ${say(t.loop === "front" ? "loopNameFront" : "loopNameBack")}`; }
  return `${short}: ${long}`;
}

/** Above 0, a stitch crosses in front of others. */
const lapOf = (s: Stitch) => s.lap ?? (s.below ? 1 : 0);

/** A chart ready to draw, in units of one stitch, with y going up. */
export interface Ink {
  /** In the order to draw them. */
  signs: { s: Sign; lines: Stroke[] }[];
  /** Row numbers, with half their width. */
  numbers: { row: number; at: Spot; wide: number }[];
  left: number; right: number; low: number; high: number;
  /** How many single crochets share a place, by row and stitch. */
  crowd: Map<string, number>;
}

export function inkOf(pattern: Pattern, part: Part, chart: Chart): Ink {
  const { stitches } = pattern, rowIndex = new Map(part.rows.map((r, i) => [r.number, i]));
  const crowd = new Map<string, number>();
  for (const s of chart.signs) if (s.stitch.kind === "sc") for (const a of s.stitch.anchors) if (a.site !== "ring" && a.site !== "space") { const k = `${s.row} ${a.stitch}`; crowd.set(k, (crowd.get(k) ?? 0) + 1); }
  const signs = chart.signs.map((s) => ({ s: withPost(s, chart, stitches), lines: [] as Stroke[] }));
  for (const q of signs) q.lines = strokes(q.s, crowd.get(`${q.s.row} ${q.s.stitch.anchors[0]?.stitch}`) ?? 1);
  // What crosses in front is drawn last in its row, and cuts what lies behind it.
  signs.sort((a, b) => rowIndex.get(a.s.row)! - rowIndex.get(b.s.row)! || lapOf(a.s.stitch) - lapOf(b.s.stitch));

  const samples: Spot[] = signs.flatMap((q) => q.lines.flatMap((l) => l.points.flatMap((p, i): Spot[] => {
    const o = l.points[i - 1] ?? p, n = Math.floor(10 * Math.sqrt((p[0] - o[0]) * (p[0] - o[0]) + (p[1] - o[1]) * (p[1] - o[1]))) + 1;
    return Array.from({ length: n }, (_, k): Spot => [p[0] + ((o[0] - p[0]) * k) / n, p[1] + ((o[1] - p[1]) * k) / n]);
  })));
  samples.push(...chart.borrowed.map((b) => b.at), ...(chart.link ?? []));
  const numbers = placeNumbers(chart, samples, part.rows[0].number === 0 && part.rows[0].offers === undefined ? 0 : undefined);
  const all = [...samples, ...numbers.flatMap((n): Spot[] => [[n.at[0] - n.wide, n.at[1] - 0.5], [n.at[0] + n.wide, n.at[1] + 0.5]])];
  if (chart.ring) all.push([-chart.ring, -chart.ring], [chart.ring, chart.ring]);
  const left = Math.min(...minmax(all, 0)), right = Math.max(...minmax(all, 0)), low = minmax(all, 1)[0], high = minmax(all, 1)[1];
  return { signs, numbers, left, right, low, high, crowd };
}

function draw(pattern: Pattern, part: Part, chart: Chart, title: string, opts: { terms: Terms; width?: number }): string {
  const say = speaker(opts.terms), { stitches } = pattern, U = 26, rowIndex = new Map(part.rows.map((r, i) => [r.number, i]));
  const { signs, numbers, left, right, low, high, crowd } = inkOf(pattern, part, chart), rank = lapOf, loop = part.mode !== "rows";

  const margin = 24, inner = Math.max((right - left) * U, 430), W = Math.round(inner + 2 * margin), out: string[] = [];
  let y = margin + 16;
  const text = (t: string, x: number, at: number, size: number, bold = 1.3, color = toHex(INKS[0])) => out.push(`<path d="${lettering(t, x, at, size)}" stroke="${color}" stroke-width="${bold}"/>`);
  text(title, margin, y, 15, 1.9);
  y += 14;
  const ox = margin + (inner - (right - left) * U) / 2 - left * U, oy = y + high * U;
  const at = (p: Spot): string => `${f2(ox + p[0] * U)} ${f2(oy - p[1] * U)}`;
  const path = (l: Stroke) => `M${l.points.map(at).join("L")}${l.closed ? "Z" : ""}`;

  // With several yarns, a stitch stands on a patch of its colour.
  const yarns = new Set(chart.signs.map((s) => pattern.contexts[s.stitch.context].yarns[0]));
  if (yarns.size > 1) for (const { s } of signs) {
    const color = toHex(mix(yarnColor(pattern, s.stitch.id), PAPER, 0.42)), foot = s.feet.length ? mid(s.feet) : undefined;
    const from: Spot = foot ?? [s.top[0] - s.along[0] * 0.42, s.top[1] - s.along[1] * 0.42], to: Spot = foot ? s.top : [s.top[0] + s.along[0] * 0.42, s.top[1] + s.along[1] * 0.42];
    out.push(`<path d="M${at(from)}L${at(to)}" stroke="${color}" stroke-width="${f2((foot ? 0.94 : 0.5) * U)}" stroke-linecap="butt"/>`);
  }
  for (const b of chart.borrowed) out.push(`<path d="${path(oval(b.at, b.along, 0.39, 0.19))}" stroke="${GREY}" stroke-width="1.4"/>`);
  if (chart.link) out.push(`<path d="M${chart.link.map(at).join("L")}" stroke="${GREY}" stroke-width="1.7" stroke-dasharray="0.1 6"/>`);
  if (chart.ring) out.push(`<path d="${path(oval([0, 0], [1, 0], chart.ring, chart.ring))}" stroke="${toHex(INKS[0])}" stroke-width="1.7"/>`);
  const ink = (s: Sign) => toHex(INKS[rowIndex.get(s.row)! % 2]);
  const pen = (l: Stroke, color: string) => `<path d="${path(l)}"${l.filled ? ` fill="${color}"` : ""} stroke="${color}" stroke-width="${f2(1.7 * (l.bold ?? 1))}"/>`;
  for (const { s, lines } of signs) {
    if (rank(s.stitch) > 0) out.push(...lines.map((l) => `<path d="${path(l)}" stroke="${toHex(PAPER)}" stroke-width="${s.stitch.below ? 3.6 : 4.5}"/>`));
    out.push(`<g data-stitch="${s.stitch.id}">${lines.map((l) => pen(l, ink(s))).join("")}</g>`);
  }
  for (const n of numbers) {
    const x = ox + (n.at[0] - n.wide) * U, d = lettering(`${n.row}`, x, oy - n.at[1] * U + 5.5, 11);
    out.push(`<path d="${d}" stroke="${toHex(PAPER)}" stroke-width="6"/>`, `<path data-row="${n.row}" d="${d}" stroke="${toHex(INKS[rowIndex.get(n.row)! % 2])}" stroke-width="1.7"/>`);
  }
  y += (high - low) * U + 34;

  const paragraph = (t: string) => { for (const l of wrap(t, 9.5, inner)) { text(l, margin, y, 9.5); y += 17; } };
  const odd = part.rows.find((r) => r.number > 0)?.number ?? 1;
  if (loop) paragraph(chart.unrolled === undefined ? say("chartRounds") : chart.unrolled === (part.rows[1] ?? part.rows[0]).number ? say("chartAllUnrolled") : `${say("chartRounds")} ${say("chartUnrolled", { n: chart.unrolled })}`);
  else if (part.rows.length > 1) paragraph(say((chart.leftward ?? true) === (odd % 2 === 1) ? "chartRowsOdd" : "chartRowsEven"));
  if (!loop && part.rows.length > 2) {
    // Crab stitch keeps the side of the row before, which went the other way.
    const crab = part.rows[part.rows.length - 1], left = ((chart.leftward ?? true) ? 1 : -1) * (part.rows[1].direction * crab.direction) === 1;
    paragraph(say(!crab.stitches.some((id) => stitches[id].kind === "rsc") ? "chartSide" : left ? "chartSideCrab" : "chartSideCrabToo"));
  };
  if (part.mode === "rounds-spiral") paragraph(say("chartSpiral"));
  if (part.rows[0].offers !== undefined) paragraph(say("chartBorrowed"));
  if (chart.signs.some((s) => s.stitch.below)) paragraph(say("chartBelow"));
  if (chart.behind) paragraph(say("chartBehind"));
  if (chart.signs.some((s) => s.stitch.kind === "rsc")) paragraph(say(!loop ? "chartCrabRow" : chart.unrolled === undefined ? "chartCrab" : "chartCrabFlat"));
  if (chart.signs.some((s) => !s.stitch.counted && s.stitch.kind === "ch")) paragraph(say(loop ? "chartLooseRounds" : "chartLoose"));
  const spaces = chart.signs.filter((s) => s.stitch.anchors[0]?.site === "space");
  if (spaces.length) paragraph(say("chartSpace"));
  else if (chart.signs.some((s) => rowIndex.get(s.row)! > 1 && !s.stitch.below && s.stitch.anchors.some((a) => stitches[a.stitch].part === part.id && stitches[a.stitch].row > 0 && stitches[a.stitch].kind === "ch"))) paragraph(say("chartIntoChain"));
  if (chart.signs.some((s) => s.stitch.anchors[0]?.site === "ring" && s.stitch.counted && !chart.ring)) paragraph(say("chartIntoRing"));
  if (!loop && chart.signs.some((s) => { const t = traits(s.stitch); return t.post || t.loop || t.form; })) paragraph(say("chartAsMade"));
  paragraph(say(part.ending === "close" ? "close" : "fastenOff"));
  y += 12;

  // The key, in the order of the stitch table.
  const seen = new Map<string, Stitch>();
  for (const { s } of signs) if (!(s.stitch.chains && s.feet.length)) { const t = traits(s.stitch); if (!seen.has(JSON.stringify(t))) seen.set(JSON.stringify(t), s.stitch); } else if (!seen.has(CHAIN_KEY)) seen.set(CHAIN_KEY, { ...s.stitch, kind: "ch", chains: undefined, anchors: [], legs: undefined });
  const order = Object.keys(pattern.stitchDefs), rest = [...seen.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.id - b.id);
  const entry = (lines: Stroke[], t: string, tall: number) => {
    const size = 0.85 * U, base = y + tall * size;
    for (const l of lines) { const d = `M${l.points.map((p) => `${f2(margin + 26 + p[0] * size)} ${f2(base - p[1] * size)}`).join("L")}${l.closed ? "Z" : ""}`; out.push(`<path d="${d}"${l.filled ? ` fill="${toHex(INKS[0])}"` : ""} stroke="${toHex(INKS[0])}" stroke-width="1.6"/>`); }
    const words = wrap(t, 9.5, inner - 62);
    words.forEach((w, i) => text(w, margin + 62, y + (tall * size) / 2 + 5 + (i - (words.length - 1) / 2) * 16, 9.5));
    y += Math.max(tall * size, words.length * 16) + 12;
  };
  if (chart.ring) entry([oval([0, 0.4], [1, 0], 0.36, 0.36)], say("chartRing"), 0.8);
  for (const s of rest) {
    const t = traits(s), tall = { ch: 0.4, slst: 0.4, sc: 1, hdc: 1.35, dc: 1.7, tr: 2.1, dtr: 2.5, esc: 1.25, ehdc: 1.6, edc: 1.95 }[s.kind] ?? 1, flat = s.kind === "ch" || s.kind === "slst";
    const feet: Spot[] = flat ? [] : Array.from({ length: t.over }, (_, i) => [(i - (t.over - 1) / 2) * 0.7, t.post || t.loop ? 0.1 : 0]);
    const lines = strokes({ stitch: { ...s, chains: undefined }, row: 0, feet, top: [0, flat ? 0.2 : tall], along: [1, 0] });
    if (t.kind === "ch" || !seen.size) { if ([...rest].filter((q) => q.kind === "ch")[0] !== s) continue; }
    entry(lines, nameOf(pattern, t, opts.terms), tall);
  }
  // Crosses into one stitch lean together, which looks like another sign.
  const most = Math.min(3, Math.max(0, ...crowd.values()));
  if (most > 1) entry(Array.from({ length: most }, (_, i): Stroke[] => strokes({ stitch: { ...chart.signs.find((s) => s.stitch.kind === "sc")!.stitch, anchors: [], below: undefined, legs: undefined }, row: 0, feet: [[0, 0]], top: [(i - (most - 1) / 2) * 0.62, 0.95], along: [1, 0] }, most)).flat(), say("chartInc", { n: most, st: pattern.stitchDefs.sc.terms[opts.terms] }), 1);
  const turning = new Map(chart.signs.filter((q) => q.stitch.chains).map((q) => [`${q.stitch.chains} ${q.stitch.kind}`, q.stitch]));
  for (const s of turning.values()) {
    const tall = 0.62 * s.chains!, st = pattern.stitchDefs;
    entry(strokes({ stitch: s, row: 0, feet: [[0, 0]], top: [0, tall], along: [1, 0] }), say("countsAs", { chains: say("stitch", { st: st.ch.terms[opts.terms], n: s.chains! }), st: st[s.kind].terms[opts.terms] }), tall);
  }
  if (yarns.size > 1) for (const id of yarns) {
    const stitch = chart.signs.find((s) => pattern.contexts[s.stitch.context].yarns[0] === id)!.stitch.id, x = margin + 15;
    out.push(`<path d="M${x} ${y}h22v18h-22Z" fill="${toHex(mix(yarnColor(pattern, stitch), PAPER, 0.42))}" stroke="none"/>`);
    text(id.replace(/_/g, " "), margin + 62, y + 14, 9.5);
    y += 30;
  }
  const H = Math.round(y + margin - 12), scale = opts.width ? opts.width / W : Math.min(1, 4000 / Math.max(W, H));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(W * scale)}" height="${Math.round(H * scale)}" viewBox="0 0 ${W} ${H}" role="img">`,
    `<title>${escapeXml(`${pattern.name}, ${title}`)}</title>`, `<rect width="${W}" height="${H}" fill="${toHex(PAPER)}"/>`,
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">`, ...out, `</g>`, `</svg>`, "",
  ].join("\n");
}
const CHAIN_KEY = JSON.stringify({ kind: "ch", over: 1, legs: 0 });

/** Stitches around a post begin on the stem below, and not on top of it. */
function withPost(s: Sign, chart: Chart, stitches: Stitch[]): Sign {
  const site = s.stitch.anchors[0]?.site;
  if (site !== "front-post" && site !== "back-post") return s;
  const feet = s.stitch.anchors.map((a, i): Spot => {
    const base = chart.signs.find((q) => q.stitch === stitches[a.stitch]);
    if (!base?.feet.length) return s.feet[i];
    const f = mid(base.feet);
    return [base.top[0] + (f[0] - base.top[0]) * 0.42, base.top[1] + (f[1] - base.top[1]) * 0.42];
  });
  return { ...s, feet };
}

/** Numbers stand where their row begins. In rounds they look for the emptiest spot there. */
function placeNumbers(chart: Chart, samples: Spot[], skip: number | undefined): { row: number; at: Spot; wide: number }[] {
  const taken: Spot[] = [];
  return chart.starts.filter((s) => s.row !== skip).map(({ row, at }) => {
    const wide = textWidth(`${row}`, 11) / 52;
    let best = at;
    if (chart.part.mode !== "rows" && !(chart.unrolled !== undefined && row >= chart.unrolled)) {
      const near = samples.filter((p) => (p[0] - at[0]) * (p[0] - at[0]) + (p[1] - at[1]) * (p[1] - at[1]) < 9);
      let most = -Infinity;
      // Mostly outwards and inwards, so that the number stays between the last stitch and the first.
      const l = Math.sqrt(at[0] * at[0] + at[1] * at[1]) || 1, way = chart.part.rows.find((r) => r.number === row)!.direction;
      for (let k = 0; k < 13; k++) for (const side of [0, 0.15, -0.15, -0.3 * way, -0.45 * way, -0.6 * way]) {
        const ring = k >> 1, out = 0.2 * (k % 2 ? ring + 1 : -ring), c: Spot = [at[0] + (out * at[0] - side * at[1]) / l, at[1] + (out * at[1] + side * at[0]) / l];
        const room = [...near, ...taken].reduce((m, p) => { const x = Math.max(0, Math.abs(p[0] - c[0]) - wide), v = Math.max(0, Math.abs(p[1] - c[1]) - 0.2); return Math.min(m, Math.sqrt(x * x + v * v)); }, 0.45);
        const worth = room - 0.06 * ring - 0.1 * Math.max(0, Math.abs(side) - 0.15);
        if (worth > most) { most = worth; best = c; }
      }
    }
    taken.push(best);
    return { row, at: best, wide };
  });
}

function mid(all: Spot[]): Spot { return [all.reduce((t, p) => t + p[0], 0) / all.length, all.reduce((t, p) => t + p[1], 0) / all.length]; }
function minmax(all: Spot[], k: 0 | 1): [number, number] { let a = Infinity, b = -Infinity; for (const p of all) { a = Math.min(a, p[k]); b = Math.max(b, p[k]); } return a > b ? [0, 0] : [a, b]; }
