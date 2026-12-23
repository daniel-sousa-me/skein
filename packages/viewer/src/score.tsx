import { strokes, yarnColor, type Move, type Pattern, type Sign, type Stitch, type WorkStep } from "@skein/core";
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { faint } from "./stage.js";

/*
 * The notation. A row is a line of chart symbols as wide as the stitches it ends with, and a stitch
 * that is made turns into the V it has in the fabric, in the colour of its yarn.
 */

/** Taller stitches have taller signs, though not by as much as on a chart, so that a line stays a line. */
const TALL: Record<string, number> = { slst: 0.5, sc: 0.8, rsc: 0.9, hdc: 1.2, esc: 1.2, dc: 1.45, ehdc: 1.4, edc: 1.6, tr: 1.7, dtr: 1.95 };
/** More chains than this in one move are drawn as this many. */
const CHAINS = 5;

/** One move: its sign, `units` stitches wide and `tall` high, and the Vs it leaves. */
export interface Cell { units: number; tall: number; ink: [x: number, y: number][][]; filled: boolean[]; colors: string[]; /** Where it begins in the row, in stitches and in gaps. */ x: number; gaps: number }
export interface Line { cells: Cell[]; units: number; gaps: number; /** In a pattern with more than one yarn, so what is not made yet says which. */ mixed: boolean }

export function cellOf(pattern: Pattern, move: Move): Omit<Cell, "x" | "gaps"> {
  const all = move.stitches.map((i) => pattern.stitches[i]), signs: Sign[] = [], colors: string[] = [];
  const color = (s: Stitch) => `rgb(${yarnColor(pattern, s.id).join(" ")})`;
  const loose = all.filter((s) => s.kind === "ch" && !s.anchors.length), worked = all.filter((s) => !loose.includes(s));
  // Stitches that share a foot fan out from it.
  const feet = new Map<string, Stitch[]>();
  for (const s of worked) { const key = JSON.stringify(s.anchors.length === 1 ? s.anchors : s.id); feet.set(key, [...(feet.get(key) ?? []), s]); }
  let x = 0, tall = worked.length ? 0 : 0.6;
  const crowds: number[] = [];
  const chain = (some: Stitch[]) => { for (const s of some.slice(0, CHAINS)) { signs.push({ stitch: s, row: 0, feet: [], top: [x + 0.45, 0.3], along: [1, 0] }); crowds.push(1); colors.push(color(s)); x += 0.9; } };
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
        crowds.push(1); colors.push(color(s));
        continue;
      }
      const many = s.anchors.length, h = many > 1 ? Math.max(1, TALL[s.kind] ?? 1) : TALL[s.kind] ?? 1;
      tall = Math.max(tall, h);
      signs.push({
        stitch: s, row: 0, along: [1, 0], top: [x + wide / 2 + (i - (n - 1) / 2) * 0.86, h],
        feet: many > 1 ? s.anchors.slice(0, 4).map((_, k, a) => [x + 0.12 + (0.76 * k) / (a.length - 1), 0]) : [[x + wide / 2 + (i - (n - 1) / 2) * (n > 4 ? 0.4 : 0.1), 0]],
      });
      crowds.push(n); colors.push(color(s));
    }
    x += wide;
  }
  if (!fed) chain(loose);
  const ink: Cell["ink"] = [], filled: boolean[] = [];
  signs.forEach((s, i) => { for (const k of strokes(s, crowds[i])) { ink.push(k.closed ? [...k.points, k.points[0]] : k.points); filled.push(!!k.filled); } });
  // Joining, or fastening on, makes no stitch.
  if (!signs.length) { ink.push([[0.3, 0.3], [0.5, 0.42], [0.7, 0.3]]); filled.push(false); x = 1; }
  return { units: Math.max(x, 0.9), tall, ink, filled, colors };
}

/** Takes a row apart into cells, with a gap where a repeat begins again, or after every fifth of a long run. */
export function lineOf(pattern: Pattern, step: WorkStep): Line {
  let x = 0, gaps = 0;
  const cells = step.moves.map((m, i): Cell => {
    const last = step.moves[i - 1];
    if (last && (m.repeat ? m.repeat.at !== last.repeat?.at || m.repeat.of !== last.repeat.of : last.repeat || (m.run && m.run.of >= 10 && (m.run.at - 1) % 5 === 0))) gaps++;
    const c = { ...cellOf(pattern, m), x, gaps };
    x += c.units;
    return c;
  });
  return { cells, units: x, gaps, mixed: Object.keys(pattern.yarns).length > 1 };
}

export const n2 = (n: number) => Math.round(n * 100) / 100;
/** A sign as a path, with its foot at `y`. */
export function sign(c: Cell, x: number, y: number, k: number, which: boolean, high = k): string {
  let d = "";
  c.ink.forEach((p, i) => { if (c.filled[i] === which) d += p.map(([a, b], j) => `${j ? "L" : "M"}${n2(x + a * k)} ${n2(y - b * high)}`).join(""); });
  return d;
}
/** The plump V of a finished stitch, `s` wide, from its top left corner. */
export function vee(x: number, y: number, s: number, high = s): string {
  const p = (a: number, b: number) => `${n2(x + a * s)} ${n2(y + b * high)}`;
  return `M${p(0.488, 0.98)}C${p(0.325, 0.875)} ${p(0.13, 0.575)} ${p(0.05, 0.24)} ${p(0.02, 0.11)} ${p(0.095, 0.02)} ${p(0.205, 0.02)} ${p(0.315, 0.02)} ${p(0.385, 0.095)} ${p(0.415, 0.215)}L${p(0.488, 0.525)}ZM${p(0.512, 0.98)}C${p(0.675, 0.875)} ${p(0.87, 0.575)} ${p(0.95, 0.24)} ${p(0.98, 0.11)} ${p(0.905, 0.02)} ${p(0.795, 0.02)} ${p(0.685, 0.02)} ${p(0.615, 0.095)} ${p(0.585, 0.215)}L${p(0.512, 0.525)}Z`;
}
/** Draws what is made, one path for each colour. */
export function Made({ cells, at, plain }: { cells: Cell[]; /** Too small for an outline. */ plain?: boolean; at(c: Cell): (i: number) => string }) {
  const by = new Map<string, string>();
  for (const c of cells) { const d = at(c); c.colors.forEach((k, i) => by.set(k, (by.get(k) ?? "") + d(i))); }
  return <>{[...by].map(([k, d]) => <path key={k} d={d} fill={k} className="made" data-faint={plain ? undefined : faint(k)} style={{ "--yarn": k } as CSSProperties} />)}</>;
}

interface StripProps { line: Line; /** Moves made. */ done: number; room: number; big: boolean; /** Tapped, with the move that is there. */ onMove?(i: number): void }

/** How a whole row is drawn: the width of a stitch, and of a gap. */
export function scaleOf(line: Line, room: number, big: boolean): { p: number; gap: number; wide: number } {
  const most = big ? 13 : 9, gap = Math.min(big ? 6 : 4, (room * 0.22) / Math.max(1, line.gaps)), p = Math.min(most, (room - line.gaps * gap) / Math.max(line.units, 1));
  return { p, gap, wide: line.units * p + line.gaps * gap };
}

/** One row at a glance. */
export const Strip = memo(function Strip({ line, done, room, big, onMove }: StripProps) {
  const { p, gap, wide } = scaleOf(line, room, big), h = big ? 19 : 14, base = h - 1, { cells } = line;
  const left = (c: Cell) => c.x * p + c.gaps * gap, small = p < 3, high = Math.max(p, h * 0.68), now = cells[done];
  let ink = "", solid = "";
  for (let i = Math.max(done + (now ? 1 : 0), 0); i < cells.length; i++) {
    const c = cells[i];
    // Signs of long rows would be too small to tell apart. They become ticks.
    if (small) ink += `M${n2(left(c) + (c.units * p) / 2)} ${base - h * 0.55}V${base}`;
    else { ink += sign(c, left(c), base, Math.min(p, (h - 1) / c.tall), false, Math.min(high, (h - 1) / c.tall)); solid += sign(c, left(c), base, Math.min(p, (h - 1) / c.tall), true, Math.min(high, (h - 1) / c.tall)); }
  }
  return (
    <svg className="strip" width={n2(wide)} height={h} aria-hidden="true" onClick={onMove && ((e) => {
      const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
      e.stopPropagation();
      onMove(cells.reduce((best, c, i) => (Math.abs(left(c) + (c.units * p) / 2 - x) < Math.abs(left(cells[best]) + (cells[best].units * p) / 2 - x) ? i : best), 0));
    })}>
      <Made plain={small} cells={cells.slice(0, Math.max(0, done))} at={(c) => { const w = (c.units * p) / Math.max(1, c.colors.length), s = Math.min(w, p); return (i) => (small ? `M${n2(left(c) + i * w)} ${base}v${-h * 0.7}h${n2(w + 0.15)}v${h * 0.7}z` : vee(left(c) + i * w + (w - s) / 2, base - Math.max(s, high), s, Math.max(s, high))); }} />
      {ink && <path d={ink} className="ink" strokeWidth={small ? Math.min(1.2, p * 0.6) : Math.min(big ? 1.7 : 1.4, p * 0.22)} />}
      {solid && <path d={solid} className="solid" />}
      {line.mixed && cells.slice(Math.max(0, done)).map((c, i) => c.colors[0] && <rect key={i} x={left(c)} y={base + 1.5} width={c.units * p + 0.2} height="3" fill={c.colors[0]} className="made" data-faint={faint(c.colors[0])} style={{ "--yarn": c.colors[0] } as CSSProperties} />)}
      {small && done > 0 && <path className="ink" strokeWidth="1.8" d={`M0 ${h + 1.5}H${n2(now ? left(now) : wide)}`} />}
      {now && <rect className="here" x={n2(left(now) + (now.units * p) / 2 - Math.max(now.units * p + 3, 6) / 2)} y={-3} width={n2(Math.max(now.units * p + 3, 6))} height={h + 6} rx="3" />}
    </svg>
  );
});

/** The row in hand, large, sliding under a fixed place in the middle. */
export function Tape({ line, done, wide, big, onMove }: { line: Line; done: number; wide: number; big: boolean; onMove(i: number): void }) {
  const h = big ? 84 : 66, p = big ? 68 : 52, gap = big ? 24 : 18, lens = 4, tile = h - 4, { cells } = line;
  const place = useMemo(() => { let x = 0, g = 0; return cells.map((c) => { x += (c.gaps - g) * gap; g = c.gaps; const w = Math.max(0.8, Math.min(2.4, c.units)) * p, at = x; x += w; return { x: at, w }; }).concat({ x, w: p }); }, [cells, p, gap]);
  const now = cells[done], here = place[done], mid = lens + h / 2, drag = useRef<number>(undefined), swiped = useRef(false);
  const around = 2 + Math.ceil(wide / p / 1.4), first = Math.max(0, done - around);
  return (
    <svg className="tape" width={wide} height={h + lens + 4} aria-hidden="true"
      onPointerDown={(e) => { drag.current = e.clientX; swiped.current = false; }}
      onClickCapture={(e) => { if (swiped.current) e.stopPropagation(); }}
      onPointerUp={(e) => {
        // A swipe along the row goes as far as it was pulled.
        const by = (drag.current ?? e.clientX) - e.clientX, to = here.x + here.w / 2 + by;
        if (Math.abs(by) < 12) return;
        swiped.current = true;
        onMove(cells.reduce((best, _, i) => (Math.abs(place[i].x + place[i].w / 2 - to) < Math.abs(place[best].x + place[best].w / 2 - to) ? i : best), 0));
      }}>
      <rect className="swipe" width={wide} height={h + lens + 4} fill="transparent" />
      <rect className="tile" x={wide / 2 - Math.max(tile, here.w) / 2} y={mid - tile / 2} width={Math.max(tile, here.w)} height={tile} rx="10" />
      {!now && <path className="ink current" strokeWidth="5" d={`M${wide / 2 - tile * 0.22} ${mid + tile * 0.02}l${tile * 0.15} ${tile * 0.16}l${tile * 0.29} ${-tile * 0.33}`} />}
      <g className="slide" style={{ transform: `translateX(${n2(wide / 2 - here.x - here.w / 2)}px)` }}>
        {cells.slice(first, done + around).map((c, k) => {
          const i = first + k, { x, w } = place[i], n = Math.max(1, c.colors.length), away = i < done ? -p * 0.14 : i > done ? p * 0.14 : 0;
          const s = Math.min(p * 0.96, w / n), size = Math.min(p * (i === done ? 1 : 0.86), (h * 0.7) / c.tall, (w * 0.96) / c.units), foot = mid + (c.tall * size) / 2;
          return (
            <g key={i} transform={`translate(${n2(away)} 0)`} className={i === done ? "current" : undefined} onClick={i === done ? undefined : () => onMove(i)}>
              <rect x={x} y={lens} width={w} height={h} fill="transparent" />
              {i < done ? (c.colors.length ? <Made cells={[c]} at={() => (j) => vee(x + (j + 0.5) * (w / n) - s / 2, mid - s / 2, s)} /> : <path className="ink" strokeWidth="2.6" d={sign(c, x + (w - c.units * size) / 2, foot, size, false)} />) : <>
                <path className="ink" strokeWidth={i === done ? 3.4 : 2.6} d={sign(c, x + (w - c.units * size) / 2, foot, size, false)} />
                <path className="solid" d={sign(c, x + (w - c.units * size) / 2, foot, size, true)} />
                {line.mixed && c.colors[0] && <rect x={x + 3} y={h + lens - 7} width={w - 6} height="5" rx="2.5" fill={c.colors[0]} className="made" data-faint={faint(c.colors[0])} style={{ "--yarn": c.colors[0] } as CSSProperties} />}
              </>}
            </g>
          );
        })}
      </g>
    </svg>
  );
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
