import { yarnColor, type Move, type Pattern, type Phrase, type WorkStep } from "@skein/core";
import { memo, type CSSProperties, type ReactNode } from "react";
import { standing, type Path } from "./Phrases.js";
import { cellOf, Made, n2, sign, vee, type Cell, type Line } from "./score.js";

/*
 * A row in symbols, built from the same phrases as the row in words: what is repeated is drawn once,
 * in a frame with its count, and what is worked in one place has a frame of its own.
 */

/** More of the same than this is one symbol and a number. */
const RUN = 4;

/** Whether each move has its place in the phrases, so that the row can be drawn from them. */
export const drawable = (step: WorkStep) => step.phrases !== undefined && step.moves.every((m) => m.path);

const key = (path: Path) => path.map((p) => `${p.item}:${p.at ?? 1}`).join("/");

/** One move, centred on the line that signs, numbers and arrows share. When it is made, it turns into the Vs of the fabric. */
function Glyph({ cell: c, p, made, mixed }: { cell: Cell; p: number; made?: boolean; mixed: boolean }) {
  const h = p * 1.7, w = Math.max(0.9, Math.min(4.8, c.units)) * p, size = Math.min(p * 0.92, (h * 0.8) / c.tall, (w * 0.96) / c.units), left = (w - c.units * size) / 2, foot = (h + c.tall * size) / 2, n = Math.max(1, c.colors.length), s = Math.min(p * 0.86, w / n), high = Math.max(s, p * 0.62), yarn = c.colors[0];
  return (
    <svg width={n2(w)} height={n2(h)} aria-hidden="true">
      {made && n > RUN ? <><text x={n2(w / 2 - p * 0.08)} y={n2(h / 2)} textAnchor="end" dominantBaseline="central" fontSize={n2(p * 0.66)} fontWeight="700" fill="currentColor">{n}</text><Made cells={[{ ...c, colors: c.colors.slice(0, 1) }]} at={() => () => vee(w / 2 + p * 0.04, (h - p * 0.86) / 2, p * 0.86)} /></> : made && c.colors.length ? <Made cells={[c]} at={() => (j) => vee((j + 0.5) * (w / n) - s / 2, (h - high) / 2, s, high)} /> : <>
        <path className="ink" strokeWidth={n2(Math.max(1.4, p * 0.065))} d={sign(c, left, foot, size, false)} />
        <path className="solid" d={sign(c, left, foot, size, true)} />
        {mixed && yarn && <rect x={n2(w * 0.08)} y={n2(h * 0.93)} width={n2(w * 0.84)} height={n2(p * 0.12)} rx="1.5" fill={yarn} className="made" style={{ "--yarn": yarn } as CSSProperties} />}
      </>}
    </svg>
  );
}

/** What makes no stitch: a hop over the stitches that are skipped, a turn, or the next yarn. */
function Edge({ of: q, p, pattern }: { of: Phrase; p: number; pattern: Pattern }) {
  if (q.yarn !== undefined) return <i className="yarn-dot" style={{ width: p * 0.6, height: p * 0.6, background: yarnOf(pattern, q.yarn) }} />;
  if (q.skip !== undefined) return <span className="hop"><svg width={p * 0.8} height={p * 0.49} viewBox="0 0 18 11" aria-hidden="true"><path className="ink" strokeWidth="1.7" d="M1.5 9.5C3 1 13 0 15.5 8M11.8 6.6L15.7 8.6L17 4.4" /></svg><b>{q.skip}</b></span>;
  if (q.turn) return <Turn p={p} />;
  return null;
}
const Turn = ({ p }: { p: number }) => <svg className="turn" width={p * 0.8} height={p * 0.8} viewBox="0 0 18 18" aria-hidden="true"><path className="ink" strokeWidth="1.7" d="M3 14.5h7.5a4.75 4.75 0 0 0 0-9.5H4M7.2 1.8L4 5l3.2 3.2" /></svg>;
const Loop = ({ p }: { p: number }) => <svg width={p * 0.56} height={p * 0.56} viewBox="0 0 18 18" aria-hidden="true"><path className="ink" strokeWidth="2.1" d="M2.5 8V7.5a3.5 3.5 0 0 1 3.5-3.5h9M12.2 1.2L15 4l-2.8 2.8M15.5 10v.5a3.5 3.5 0 0 1-3.5 3.5H3M5.8 11.2L3 14l2.8 2.8" /></svg>;

interface Props { pattern: Pattern; step: WorkStep; line: Line; /** The move in hand. Without it the row is only shown. */ done?: number; /** The width of a stitch. */ p: number; onMove?(i: number): void }

export const Signs = memo(function Signs({ pattern, step, line, done, p, onMove }: Props) {
  const open = done !== undefined, move: Move | undefined = open ? step.moves[done] : undefined, at = new Map<string, number[]>();
  step.moves.forEach((m, i) => { const k = key(m.path!); at.set(k, [...(at.get(k) ?? []), i]); });
  // A yarn that is taken up has a dot. Stitches are marked only where the row changes colour without one.
  const dots = (all: Phrase[]): boolean => all.some((q) => q.yarn !== undefined || (q.phrases && dots(q.phrases)));
  const mixed = line.mixed && !dots(step.phrases!) && new Set(line.cells.flatMap((c) => c.colors)).size > 1;
  const token = (k: number | string, here: boolean, past: boolean, to: number | undefined, what: ReactNode, more = "") => <span key={k} className={`sign${more}`} data-now={here || undefined} data-past={past || undefined} onClick={onMove && to !== undefined ? () => onMove(to) : undefined}>{what}</span>;
  const number = (n: number, of?: number) => <b className="number">{n}{of !== undefined && <small>/{of}</small>}</b>;

  const list = (all: Phrase[], path: Path | undefined, over: boolean, before: Path): ReactNode => {
    const where = standing(all, path, move?.run, over);
    const one = (q: Phrase, i: number): ReactNode => {
      const { here, past, inside } = where[i];
      if (q.edge) return q.yarn === undefined && q.skip === undefined && !q.turn ? null : token(i, here, past, undefined, <Edge of={q} p={p} pattern={pattern} />, " edge");
      if (q.item === undefined) return null;
      if (q.phrases && !q.place) {
        const now = inside ? path![0].at ?? 1 : past ? q.times ?? 1 : 1, many = (q.times ?? 1) > 1;
        return <span key={i} className="again" data-now={here || undefined} data-past={past || undefined}>{many && <span className="often"><Loop p={p} />{inside ? number(now, q.times) : number(q.times!)}</span>}<span className="inner">{list(q.phrases, inside, past, [...before, { item: q.item, at: now }])}</span></span>;
      }
      const mine = at.get(key([...before, { item: q.item }])) ?? [], first = mine[0];
      if (first === undefined) return null;
      const turn = q.turn && token("turn", here, past, undefined, <Turn p={p} />, " edge"), { stitches } = step.moves[first];
      // Chains are one move, and a long string of them is a number too.
      const chains = mine.length === 1 && stitches.length > RUN && !q.place && stitches.every((s) => pattern.stitches[s].kind === "ch" && !pattern.stitches[s].anchors.length);
      if (mine.length > RUN || chains) {
        const all = chains ? stitches.length : mine.length, made = past ? all : here && !chains ? done! - first : 0, cell = chains ? { ...cellOf(pattern, { ...step.moves[first], stitches: [stitches[0]] }), x: 0, gaps: 0 } : line.cells[first];
        return <span key={i} className="run">{token(0, here, past, first, <>{here && !chains && all < step.moves.length ? number(made + 1, all) : number(all)}<Glyph cell={cell} p={p} made={past} mixed={mixed} />{here && !chains && <i className="far" style={{ width: `${(made / all) * 100}%` }} />}</>, " many")}{turn}</span>;
      }
      return <span key={i} className="run">{mine.map((m, j) => { const made = past || (here && m < done!); return token(j, here && m === done, made, m, <Glyph cell={line.cells[m]} p={p} made={made} mixed={mixed} />, q.place ? " place" : ""); })}{turn}</span>;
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
  return <span className="signs" data-open={open || undefined} style={{ "--p": `${p}px` } as CSSProperties} aria-hidden="true">{list(step.phrases!, move?.path, open && done >= step.moves.length, [])}</span>;
});

/** The colour of a yarn, from the first stitch that is made with it. */
function yarnOf(pattern: Pattern, yarn: string): string {
  const s = pattern.stitches.find((q) => pattern.contexts[q.context]?.yarns[0] === yarn);
  return s ? `rgb(${yarnColor(pattern, s.id).join(" ")})` : "currentColor";
}
