/**
 * The hook after one step of a stitch: how many loops are on it, and whether it is in the fabric or has caught the yarn.
 * It says what the words say, for those who would rather look.
 */
export interface Moment { loops: number; /** The yarn lies over the hook. */ over?: boolean; /** The hook is through a stitch. */ into?: boolean; /** The yarn is on its way through so many loops. */ through?: number }

export function HookPicture({ m, label }: { m: Moment; label: string }) {
  // The head of the hook is on the left, and the loops hang on its shaft from there, the newest first.
  const from = m.into ? 74 : 52, gap = 15;
  return (
    <svg className="hook-picture" viewBox="0 0 170 74" role="img" aria-label={label}>
      {m.into && <g className="stitch"><path d="M34 62q14 -30 24 -30t24 30" /><path d="M34 62q-10 8 -22 8M82 62q12 8 26 8" /></g>}
      <g className="loops">{Array.from({ length: m.loops }, (_, i) => <path key={i} d={`M${from + i * gap - 4} 24q-3 26 4 32q7 -6 4 -32`} />)}</g>
      <path className="shaft" d="M30 24H164" />
      <path className="shaft" d="M30 24q-13 0 -13 -7q0 -5 6 -5" />
      {/* In front of the shaft, so that the loops go around it. */}
      <g className="loops">{Array.from({ length: m.loops }, (_, i) => <path key={i} d={`M${from + i * gap - 4} 25q0 -10 4 -10t4 10`} />)}</g>
      {m.over && <path className="over" d="M38 60q-12 -16 -10 -34q1 -11 8 -11t5 10" />}
      {m.through !== undefined && <path className="way" d={`M${from + (m.through - 1) * gap + 6} 8H28m7 -5l-7 5l7 5`} />}
    </svg>
  );
}

const over = (loops: number): Moment => ({ loops, over: true }), into = (loops: number): Moment => ({ loops, into: true }), pull = (loops: number, through: number): Moment => ({ loops, over: true, through }), on = (loops: number): Moment => ({ loops });
/** One moment for each step of a guide, or none for a step that a hook with loops cannot show. */
export const MOMENTS: Record<string, (Moment[] | undefined)[]> = {
  ch: [[over(1)], [pull(1, 1), on(1)]],
  slst: [[into(1)], [{ loops: 1, into: true, over: true }], [on(1)]],
  sc: [[into(1)], [{ loops: 1, into: true, over: true }, on(2)], [pull(2, 2), on(1)]],
  hdc: [[on(2)], [{ loops: 2, into: true, over: true }, on(3)], [pull(3, 3), on(1)]],
  dc: [[on(2)], [{ loops: 2, into: true, over: true }, on(3)], [pull(3, 2), on(2)], [pull(2, 2), on(1)]],
  tr: [[on(3)], [{ loops: 3, into: true, over: true }, on(4)], [pull(4, 2), on(3), on(2), on(1)]],
  dtr: [[on(4)], [{ loops: 4, into: true, over: true }, on(5)], [pull(5, 2), on(4), on(3), on(2), on(1)]],
  esc: [[{ loops: 1, into: true, over: true }, on(2)], [pull(2, 1), on(2)], [pull(2, 2), on(1)]],
  ehdc: [[{ loops: 2, into: true, over: true }, on(3)], [pull(3, 1), on(3)], [pull(3, 3), on(1)]],
  edc: [[{ loops: 2, into: true, over: true }, on(3)], [pull(3, 1), on(3)], [pull(3, 2), on(2), on(1)]],
};
export const say = (m: Moment): string => `${m.loops} ${m.loops === 1 ? "loop" : "loops"} on the hook${m.into ? ", which is in the stitch" : ""}${m.over ? ", with the yarn over it" : ""}${m.through !== undefined ? `, to pull through ${m.through}` : ""}`;
