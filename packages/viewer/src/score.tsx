import { strokes, yarnColor, type Move, type Pattern, type Sign, type Stitch, type WorkStep } from "@skein/core";
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { faint } from "./stage.js";

/*
 * The notation. A row is made of cells: a symbol for a single stitch, or one for all that share a
 * place, such as an increase or a fan. Each part of it knows its stitch, so that one of them can be in hand.
 */

/** Taller stitches have taller signs, though not by as much as on a chart, so that a line stays a line. */
const TALL: Record<string, number> = { slst: 0.5, sc: 0.8, rsc: 0.9, hdc: 1.2, esc: 1.2, dc: 1.45, ehdc: 1.4, edc: 1.6, tr: 1.7, dtr: 1.95 };
/** One sign: how many stitches wide and how tall it is, its strokes, and the stitch that each belongs to. */
export interface Cell { units: number; tall: number; ink: [x: number, y: number][][]; filled: boolean[]; of: (number | undefined)[]; /** The colour of its yarn. */ color: string | undefined; /** Its first move, and how many it has. */ from: number; n: number }
export interface Line { cells: Cell[]; /** In a pattern with more than one yarn, so what is not made yet says which. */ mixed: boolean }

function cellOf(pattern: Pattern, moves: Move[]): Omit<Cell, "from" | "n"> {
  const all = moves.flatMap((m) => m.stitches).map((i) => pattern.stitches[i]), signs: Sign[] = [];
  const color = (s: Stitch) => `rgb(${yarnColor(pattern, s.id).join(" ")})`;
  const loose = all.filter((s) => s.kind === "ch" && !s.anchors.length), worked = all.filter((s) => !loose.includes(s));
  // Stitches that share a foot fan out from it.
  const feet = new Map<string, Stitch[]>();
  for (const s of worked) { const key = JSON.stringify(s.anchors.length === 1 ? s.anchors : s.id); feet.set(key, [...(feet.get(key) ?? []), s]); }
  let x = 0, tall = worked.length ? 0 : 0.6;
  const crowds: number[] = [];
  const chain = (some: Stitch[]) => { for (const s of some) { signs.push({ stitch: s, row: 0, feet: [], top: [x + 0.45, 0.3], along: [1, 0] }); crowds.push(1); x += 0.9; } };
  let fed = false;
  for (const same of feet.values()) {
    // Chains between stitches that share a foot are part of the fan.
    const inner = same.length > 1 ? loose.filter((s) => s.id > same[0].id && s.id < same[same.length - 1].id) : [], group = inner.length ? [...same, ...inner].sort((a, b) => a.id - b.id) : same;
    if (inner.length) fed = true;
    // Chains in the middle of a corner are drawn in the middle.
    if (!fed && group[0].id > (loose[0]?.id ?? Infinity)) { chain(loose); fed = true; }
    const n = group.length, wide = Math.max(1, group[0].anchors.length > 1 ? 1 : n * 0.92);
    for (const [i, s] of group.entries()) {
      if (inner.includes(s)) {
        signs.push({ stitch: s, row: 0, feet: [], top: [x + wide / 2 + (i - (n - 1) / 2) * 0.86, (TALL[same[0].kind] ?? 1) * 0.87], along: [1, 0] });
        crowds.push(1);
        continue;
      }
      const many = s.anchors.length, h = many > 1 ? Math.max(1, TALL[s.kind] ?? 1) : TALL[s.kind] ?? 1;
      tall = Math.max(tall, h);
      signs.push({
        stitch: s, row: 0, along: [1, 0], top: [x + wide / 2 + (i - (n - 1) / 2) * 0.86, h],
        feet: many > 1 ? s.anchors.slice(0, 4).map((_, k, a) => [x + 0.12 + (0.76 * k) / (a.length - 1), 0]) : [[x + wide / 2 + (i - (n - 1) / 2) * (n > 4 ? 0.4 : 0.1), 0]],
      });
      crowds.push(n);
    }
    x += wide;
  }
  if (!fed) chain(loose);
  const ink: Cell["ink"] = [], filled: boolean[] = [], of: Cell["of"] = [];
  signs.forEach((s, i) => { for (const k of strokes(s, crowds[i])) { ink.push(k.closed ? [...k.points, k.points[0]] : k.points); filled.push(!!k.filled); of.push(s.stitch.id); } });
  // Joining, or fastening on, makes no stitch.
  if (!signs.length) { ink.push([[0.3, 0.3], [0.5, 0.42], [0.7, 0.3]]); filled.push(false); of.push(undefined); x = 1; }
  return { units: Math.max(x, 0.9), tall, ink, filled, of, color: all[0] && color(all[0]) };
}

/** Takes a row apart into cells. */
export function lineOf(pattern: Pattern, step: WorkStep): Line {
  const cells: Cell[] = [];
  step.moves.forEach((m, from) => {
    if (m.within && m.within.at > 1) return;
    const n = m.within?.of ?? 1;
    cells.push({ ...cellOf(pattern, step.moves.slice(from, from + n)), from, n });
  });
  return { cells, mixed: Object.keys(pattern.yarns).length > 1 };
}

export const n2 = (n: number) => Math.round(n * 100) / 100;
/** The strokes of a sign that `which` picks, as a path with its foot at `y`. */
export function sign(c: Cell, x: number, y: number, k: number, which: (i: number) => boolean): string {
  let d = "";
  c.ink.forEach((p, i) => { if (which(i)) d += p.map(([a, b], j) => `${j ? "L" : "M"}${n2(x + a * k)} ${n2(y - b * k)}`).join(""); });
  return d;
}
/** The plump V of a finished stitch, `s` wide, from its top left corner. */
export function vee(x: number, y: number, s: number, high = s): string {
  const p = (a: number, b: number) => `${n2(x + a * s)} ${n2(y + b * high)}`;
  return `M${p(0.488, 0.98)}C${p(0.325, 0.875)} ${p(0.13, 0.575)} ${p(0.05, 0.24)} ${p(0.02, 0.11)} ${p(0.095, 0.02)} ${p(0.205, 0.02)} ${p(0.315, 0.02)} ${p(0.385, 0.095)} ${p(0.415, 0.215)}L${p(0.488, 0.525)}ZM${p(0.512, 0.98)}C${p(0.675, 0.875)} ${p(0.87, 0.575)} ${p(0.95, 0.24)} ${p(0.98, 0.11)} ${p(0.905, 0.02)} ${p(0.795, 0.02)} ${p(0.685, 0.02)} ${p(0.615, 0.095)} ${p(0.585, 0.215)}L${p(0.512, 0.525)}Z`;
}
/** One piece as a small shape: a bar for each row, as wide as the row has stitches. */
export interface Piece { part: string; name: string; counts: number[]; colors: string[]; /** Rows made. */ made: number; /** The row in hand is one of these. */ now: boolean; /** Its first step. */ step: number; rounds: boolean }

export function piecesOf(pattern: Pattern, steps: WorkStep[], at: number): Piece[] {
  const out: Piece[] = [];
  steps.forEach((s, i) => {
    const part = /^(.*)\.R\d+$/.exec(s.id)?.[1];
    if (part === undefined || !s.moves.length) return;
    let p = out.find((q) => q.part === part);
    if (!p) out.push((p = { part, name: s.heading, counts: [], colors: [], made: 0, now: false, step: i, rounds: pattern.parts.find((q) => q.id === part)?.mode !== "rows" }));
    p.counts.push(s.stitches.filter((q) => pattern.stitches[q].counted).length || s.stitches.length || 1);
    p.colors.push(s.stitches.length ? `rgb(${yarnColor(pattern, s.stitches[Math.floor(s.stitches.length / 2)]).join(" ")})` : "currentColor");
    if (i < at) p.made++; else if (i === at) p.now = true;
  });
  return out;
}

export function Shape({ piece, wide, high, most = Math.max(...piece.counts) }: { piece: Piece; wide: number; high: number; /** The widest row to compare with. */ most?: number }) {
  const { counts, colors, made, now } = piece, n = Math.min(counts.length, Math.floor(high / 3)), each = counts.length / n;
  // Few rows stay thin, and do not become blocks.
  const step = Math.min(high / n, wide / 7), gap = Math.min(1.5, step * 0.34), h = step * n - gap;
  return (
    <svg className="shape" width={wide} height={n2(h)} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const row = Math.min(counts.length - 1, Math.floor((i + 0.5) * each)), w = Math.max(3, (counts[row] / most) * wide), current = now && made >= Math.floor(i * each) && made < Math.floor((i + 1) * each), done = !current && row < made;
        return <rect key={i} x={n2((wide - w) / 2)} y={n2(i * step)} width={n2(w)} height={n2(step - gap)} rx={Math.min(1.5, (step - gap) / 2)} fill={done ? colors[row] : current ? undefined : "currentColor"} className={current ? "row-now" : done ? "made" : "to-do"} data-faint={done ? faint(colors[row]) : undefined} style={{ "--yarn": colors[row] } as CSSProperties} />;
      })}
    </svg>
  );
}

/** The width of something, as it changes. */
export function useWidth(of: RefObject<HTMLElement | null>): number {
  const [wide, setWide] = useState(0), last = useRef(0);
  useLayoutEffect(() => {
    const el = of.current!, look = () => { const w = el.clientWidth; if (w && w !== last.current) { last.current = w; setWide(w); } };
    look();
    const seen = new ResizeObserver(look);
    seen.observe(el);
    return () => seen.disconnect();
  }, [of]);
  return wide;
}
