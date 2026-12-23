import { yarnColor, type Move, type Pattern, type Phrase, type WorkStep } from "@skein/core";
import { memo, type CSSProperties, type ReactNode } from "react";
import { standing, type Path } from "./Phrases.js";
import { Made, n2, sign, vee, type Cell, type Line } from "./score.js";

/*
 * A row in symbols, built from the same phrases as the row in words: what is repeated is drawn once,
 * in a frame with its count, and what is worked in one place has a frame of its own.
 */

/** Longer runs are one symbol and a number. */
const RUN = { open: 10, small: 5 };

/** Whether each move has its place in the phrases, so that the row can be drawn from them. */
export const drawable = (step: WorkStep) => step.phrases !== undefined && step.moves.every((m) => m.path);

const key = (path: Path) => path.map((p) => `${p.item}:${p.at ?? 1}`).join("/");

/** One move. When it is made, it turns into the Vs of the fabric. */
function Glyph({ cell: c, p, state, mixed }: { cell: Cell; p: number; state?: "here" | "past"; mixed: boolean }) {
  const h = p * 1.7, w = Math.max(0.95, Math.min(3.4, c.units)) * p, size = Math.min(p, (h * 0.86) / c.tall, (w * 0.94) / c.units), left = (w - c.units * size) / 2, foot = (h + c.tall * size) / 2, n = Math.max(1, c.colors.length), s = Math.min(p * 0.95, w / n), yarn = c.colors[0];
  return (
    <svg width={n2(w)} height={n2(h)} aria-hidden="true">
      {state === "past" && c.colors.length ? <Made cells={[c]} at={() => (j) => vee((j + 0.5) * (w / n) - s / 2, (h - Math.max(s, p * 0.6)) / 2, s, Math.max(s, p * 0.6))} /> : <>
        <path className="ink" strokeWidth={n2(Math.max(1.4, p * (state === "here" ? 0.075 : 0.06)))} d={sign(c, left, foot, size, false)} />
        <path className="solid" d={sign(c, left, foot, size, true)} />
        {mixed && yarn && <rect x="2" y={n2(h - p * 0.12)} width={n2(w - 4)} height={n2(p * 0.12)} rx="1.5" fill={yarn} stroke={state === "here" ? "currentColor" : undefined} className="made" style={{ "--yarn": yarn } as CSSProperties} />}
      </>}
    </svg>
  );
}

/** What makes no stitch: a hop over the stitches that are skipped, a turn, or the next yarn. */
function Edge({ of: q, p, pattern }: { of: Phrase; p: number; pattern: Pattern }) {
  if (q.yarn !== undefined) return <i className="yarn-dot" style={{ width: p * 0.6, height: p * 0.6, background: yarnOf(pattern, q.yarn) }} />;
  if (q.skip !== undefined) return <span className="hop"><svg width={p * 0.9} height={p * 0.55} viewBox="0 0 18 11" aria-hidden="true"><path className="ink" strokeWidth="1.7" d="M1.5 9.5C3 1 13 0 15.5 8M11.8 6.6L15.7 8.6L17 4.4" /></svg><b>{q.skip}</b></span>;
  if (q.turn) return <Turn p={p} />;
  return null;
}
const Turn = ({ p }: { p: number }) => <svg className="turn" width={p * 0.8} height={p * 0.8} viewBox="0 0 18 18" aria-hidden="true"><path className="ink" strokeWidth="1.7" d="M3 14.5h7.5a4.75 4.75 0 0 0 0-9.5H4M7.2 1.8L4 5l3.2 3.2" /></svg>;
const Loop = ({ p }: { p: number }) => <svg width={p * 0.56} height={p * 0.56} viewBox="0 0 18 18" aria-hidden="true"><path className="ink" strokeWidth="2.1" d="M2.5 8V7.5a3.5 3.5 0 0 1 3.5-3.5h9M12.2 1.2L15 4l-2.8 2.8M15.5 10v.5a3.5 3.5 0 0 1-3.5 3.5H3M5.8 11.2L3 14l2.8 2.8" /></svg>;

interface Props { pattern: Pattern; step: WorkStep; line: Line; /** The move in hand. Without it the row is still to come. */ done?: number; /** The width of a stitch. */ p: number; onMove?(i: number): void }

export const Signs = memo(function Signs({ pattern, step, line, done, p, onMove }: Props) {
  const open = done !== undefined, move: Move | undefined = open ? step.moves[done] : undefined, most = open ? RUN.open : RUN.small, at = new Map<string, number[]>();
  step.moves.forEach((m, i) => { const k = key(m.path!); at.set(k, [...(at.get(k) ?? []), i]); });
  const token = (k: number | string, here: boolean, past: boolean, to: number | undefined, what: ReactNode, more?: string) => <span key={k} className={`sign${more ?? ""}`} data-now={here || undefined} data-past={past || undefined} onClick={onMove && to !== undefined ? () => onMove(to) : undefined}>{what}</span>;

  const list = (all: Phrase[], path: Path | undefined, over: boolean, before: Path): ReactNode => {
    const where = standing(all, path, move?.run, over);
    return all.map((q, i) => {
      const { here, past, inside } = where[i];
      if (q.edge) return token(i, here, past, undefined, <Edge of={q} p={p} pattern={pattern} />);
      if (q.item === undefined) return null;
      if (q.phrases && !q.place) {
        const now = inside ? path![0].at ?? 1 : past ? q.times ?? 1 : 1, many = (q.times ?? 1) > 1;
        return <span key={i} className="again" data-now={here || undefined} data-past={past || undefined}>{many && <b className="often"><Loop p={p} />{inside ? <>{now}<small>/{q.times}</small></> : q.times}</b>}{list(q.phrases, inside, past, [...before, { item: q.item, at: now }])}</span>;
      }
      const mine = at.get(key([...before, { item: q.item }])) ?? [], first = mine[0];
      if (first === undefined) return null;
      const turn = q.turn && token("turn", here, past, undefined, <Turn p={p} />);
      if (mine.length > most) {
        const made = !open ? 0 : past ? mine.length : here ? done - first : 0;
        return token(i, here, past, first, <><b>{here && mine.length < step.moves.length ? <>{made + 1}<small>/{mine.length}</small></> : mine.length}</b><Glyph cell={line.cells[first]} p={p} state={past ? "past" : here ? "here" : undefined} mixed={line.mixed} />{open && <i className="far" style={{ width: `${(made / mine.length) * 100}%` }} />}</>, " many");
      }
      return <span key={i} className="run">{mine.map((m, j) => token(j, here && m === done, past || (here && m < done!), m, <Glyph cell={line.cells[m]} p={p} state={past || (here && m < done!) ? "past" : here && m === done ? "here" : undefined} mixed={line.mixed} />, `${q.place ? " place" : ""}${j && j % 5 === 0 ? " fifth" : ""}`))}{turn}</span>;
    });
  };
  return <span className="signs" data-open={open || undefined} style={{ "--p": `${p}px` } as CSSProperties} aria-hidden="true">{list(step.phrases!, move?.path, open && done >= step.moves.length, [])}</span>;
});

/** The colour of a yarn, from the first stitch that is made with it. */
function yarnOf(pattern: Pattern, yarn: string): string {
  const s = pattern.stitches.find((q) => pattern.contexts[q.context]?.yarns[0] === yarn);
  return s ? `rgb(${yarnColor(pattern, s.id).join(" ")})` : "currentColor";
}
