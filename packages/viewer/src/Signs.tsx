import { yarnColor, type Move, type Pattern, type Phrase, type WorkStep } from "@skein/core";
import { memo, type CSSProperties, type ReactNode } from "react";
import { standing, type Path } from "./Phrases.js";
import { n2, Shape, sign, type Cell, type Line } from "./score.js";

/*
 * A row in symbols, built from the same phrases as the row in words: what is repeated is drawn once,
 * in a frame with its count, and what is worked in one place has a frame of its own.
 */

/** More of the same than this is one symbol and a number. */
const RUN = 4;

const key = (path: Path) => path.map((p) => `${p.item}:${p.at ?? 1}`).join("/");
/** What can be read on a yarn, dark or light. */
const onYarn = (rgb: string) => { const [r, g, b] = rgb.match(/[\d.]+/g)!.map(Number); return r * 0.3 + g * 0.59 + b * 0.11 > 125 ? "#14265c" : "#fff"; };

/** One sign, centred on the line that signs, numbers and arrows share. With a stitch of it in hand, the others step back. */
export function Glyph({ cell: c, p, now, mixed }: { cell: Cell; p: number; now?: number; mixed: boolean }) {
  const h = p * 1.7, w = Math.max(0.9, Math.min(4.8, c.units)) * p, size = Math.min(p * 0.92, (h * 0.8) / c.tall, (w * 0.96) / c.units), left = (w - c.units * size) / 2, foot = (h + c.tall * size) / 2, thin = Math.max(1.4, p * 0.065);
  const draw = (some: (i: number) => boolean, wide: number) => <><path className="ink" strokeWidth={n2(wide)} d={sign(c, left, foot, size, (i) => !c.filled[i] && some(i))} /><path className="solid" d={sign(c, left, foot, size, (i) => c.filled[i] && some(i))} /></>;
  return (
    <svg width={n2(w)} height={n2(h)} aria-hidden="true">
      {now === undefined ? draw(() => true, thin) : <><g opacity=".5">{draw((i) => c.of[i] !== now, thin)}</g>{draw((i) => c.of[i] === now, thin * 1.7)}</>}
      {mixed && c.color && <rect x={n2(w * 0.08)} y={n2(h * 0.93)} width={n2(w * 0.84)} height={n2(p * 0.12)} rx="1.5" fill={c.color} />}
    </svg>
  );
}

/** A finished piece that the row lies on, in its shape. */
function Under({ of: q, pattern, p }: { of: Phrase; pattern: Pattern; p: number }) {
  const part = pattern.parts.find((r) => r.id === q.on!.part), rows = part?.rows.filter((r) => r.stitches.length) ?? [];
  const piece = part && { part: part.id, name: "", counts: rows.map((r) => r.stitches.filter((i) => pattern.stitches[i].counted).length || 1), colors: rows.map((r) => `rgb(${yarnColor(pattern, r.stitches[0]).join(" ")})`), made: rows.length, now: false, step: 0, rounds: true };
  return <span className="under">{piece && <Shape piece={piece} wide={p * 0.9} high={p * 1.1} />}<span>{q.text}</span>{q.on!.count !== undefined && <b className="number">{q.on!.count}</b>}</span>;
}

/** What makes no stitch: a hop over the stitches that are skipped, a turn, or the next yarn. */
function Edge({ of: q, p, pattern }: { of: Phrase; p: number; pattern: Pattern }) {
  if (q.yarn !== undefined) return <i className="yarn-dot" style={{ width: p * 0.6, height: p * 0.6, background: yarnOf(pattern, q.yarn) }} />;
  if (q.skip !== undefined) return <span className="hop"><svg width={p * 0.8} height={p * 0.49} viewBox="0 0 18 11" aria-hidden="true"><path className="ink" strokeWidth="1.7" d="M1.5 9.5C3 1 13 0 15.5 8M11.8 6.6L15.7 8.6L17 4.4" /></svg><b>{q.skip}</b></span>;
  if (q.turn) return <Turn p={p} />;
  return <Say>{q.text}</Say>;
}
/** What has no symbol is said in words, so that nothing is missing. */
const Say = ({ children }: { children: string }) => <span className="said-sign">{children}</span>;
const Turn = ({ p }: { p: number }) => <svg className="turn" width={p * 0.8} height={p * 0.8} viewBox="0 0 18 18" aria-hidden="true"><path className="ink" strokeWidth="1.7" d="M3 14.5h7.5a4.75 4.75 0 0 0 0-9.5H4M7.2 1.8L4 5l3.2 3.2" /></svg>;
const Loop = ({ p }: { p: number }) => <svg width={p * 0.56} height={p * 0.56} viewBox="0 0 18 18" aria-hidden="true"><path className="ink" strokeWidth="2.1" d="M2.5 8V7.5a3.5 3.5 0 0 1 3.5-3.5h9M12.2 1.2L15 4l-2.8 2.8M15.5 10v.5a3.5 3.5 0 0 1-3.5 3.5H3M5.8 11.2L3 14l2.8 2.8" /></svg>;

interface Props { pattern: Pattern; step: WorkStep; line: Line; /** Stitches made. Without it the row is only shown. */ done?: number; /** All of it is made. */ past?: boolean; /** The width of a stitch. */ p: number; onMove?(i: number): void }

export const Signs = memo(function Signs({ pattern, step, line, done, past: over = false, p, onMove }: Props) {
  const open = done !== undefined, move: Move | undefined = open ? step.moves[done] : undefined, at = new Map<string, number[]>();
  const phrases = step.phrases!;
  // Each cell is under the path of its stitch, and under that of the place that holds it.
  line.cells.forEach((c, i) => { const { path } = step.moves[c.from]; path.forEach((_, k) => { const at_ = `${k < path.length - 1 ? "in " : ""}${key(path.slice(0, k + 1))}`; at.set(at_, [...(at.get(at_) ?? []), i]); }); });
  // A yarn that is taken up has a dot. Stitches are marked only where the row changes colour without one.
  const dots = (all: Phrase[]): boolean => all.some((q) => (q.yarn !== undefined && q.item !== undefined) || (q.phrases && dots(q.phrases)));
  const mixed = line.mixed && !dots(phrases) && new Set(line.cells.flatMap((c) => c.color)).size > 1;
  /** What is made keeps its sign, and takes the colour of its yarn. */
  const token = (k: number | string, here: boolean, cell: Cell | undefined, what: ReactNode, more = "") => <span key={k} className={`sign${more}`} data-now={here || undefined} data-made={(cell && !here) || undefined} style={cell?.color && !here ? { background: cell.color, color: onYarn(cell.color) } : undefined}
    onClick={onMove && typeof k === "number" ? () => onMove(k) : undefined}>{what}</span>;
  const number = (n: number, of?: number) => <b className="number">{n}{of !== undefined && <small>/{of}</small>}</b>;

  const list = (all: Phrase[], path: Path | undefined, over: boolean, before: Path): ReactNode => {
    const where = standing(all, path, move, over);
    const one = (q: Phrase, i: number): ReactNode => {
      const { here, past, inside } = where[i];
      if (q.edge) return token(`edge ${i}`, here, undefined, <Edge of={q} p={p} pattern={pattern} />, " edge");
      if (q.lead) return open ? <p key={i} className="lead">{q.text}.</p> : null;
      if (q.on) return <Under key={i} of={q} pattern={pattern} p={p} />;
      if (q.item === undefined) return q.yarn === undefined ? <Say key={i}>{q.text}</Say> : token(`yarn ${i}`, false, undefined, <Edge of={q} p={p} pattern={pattern} />, " edge");
      if (q.phrases && !q.place) {
        const now = inside ? path![0].at ?? 1 : past ? q.times ?? 1 : 1, many = (q.times ?? 1) > 1;
        return <span key={i} className="again" data-now={here || undefined} data-past={past || undefined}>{many && <span className="often"><Loop p={p} />{inside ? number(now - 1, q.times) : number(q.times!)}</span>}<span className="inner">{list(q.phrases, inside, past, [...before, { item: q.item, at: now }])}</span></span>;
      }
      const spot = key([...before, { item: q.item }]), mine = at.get(spot) ?? at.get(`in ${spot}`) ?? [];
      // It may make nothing, such as leaving the rest of a row.
      if (!mine.length) return <Say key={i}>{q.text}</Say>;
      const cells = mine.map((c) => line.cells[c]), turn = q.turn && token("turn", here, undefined, <Turn p={p} />, " edge"), holds = (c: Cell) => here && done! >= c.from && done! < c.from + c.n, made = (c: Cell) => past || (here && done! >= c.from + c.n);
      const now = (c: Cell) => (holds(c) && c.n > 1 ? move!.stitches[0] : undefined), far = (part: number) => <i className="far" style={{ width: `${part * 100}%` }} />;
      if (cells.length > RUN) {
        const n = here ? cells.filter(made).length : 0, cell = cells[Math.min(n, cells.length - 1)];
        return <span key={i} className="run">{token(cells[0].from, here, past ? cell : undefined, <>{here && cells.length < line.cells.length ? number(n + 1, cells.length) : number(cells.length)}<Glyph cell={cell} p={p} now={here ? now(cell) : undefined} mixed={mixed && !past} />{here && far(n / cells.length)}</>, " many")}{turn}</span>;
      }
      return <span key={i} className="run">{cells.map((c) => token(c.from, holds(c), made(c) ? c : undefined, <><Glyph cell={c} p={p} now={now(c)} mixed={mixed && !made(c)} />{holds(c) && c.n > 2 && far((done! - c.from) / c.n)}</>, `${q.place ? " place" : ""}${c.n > 2 ? " many" : ""}`))}{turn}</span>;
    };
    // A skip or a new yarn stays with the stitch it belongs to.
    const out: ReactNode[] = [];
    for (let i = 0; i < all.length;) {
      let j = i + 1;
      while (j < all.length && all[j].item !== undefined && all[j].item === all[i].item) j++;
      const some = all.slice(i, j).map((q, k) => one(q, i + k));
      out.push(j - i > 1 ? <span key={`tie ${i}`} className="tie">{some}</span> : some[0]);
      i = j;
    }
    return out;
  };
  return <span className="signs" data-open={open || undefined} style={{ "--p": `${p}px` } as CSSProperties} aria-hidden="true">{list(phrases, move?.path, over || (open && done >= step.moves.length), [])}</span>;
});

/** The colour of a yarn, from the first stitch that is made with it. */
function yarnOf(pattern: Pattern, yarn: string): string {
  const s = pattern.stitches.find((q) => pattern.contexts[q.context]?.yarns[0] === yarn);
  return s ? `rgb(${yarnColor(pattern, s.id).join(" ")})` : "currentColor";
}
