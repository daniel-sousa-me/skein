import type { Pattern } from "../types.js";

/**
 * Yarn in a stitch, as multiples of the gauge: around its top, and up each leg. Both follow from two
 * published measurements, 46 mm of worsted in an sc, and 0.79 times as much yarn in dc as in sc for
 * the same area. See docs/DECISIONS.md.
 */
const AROUND = 3.2, UP = 4.85;
/** Thread left at each end of a piece, for sewing and weaving in. */
const TAILS_MM = 300;
/** Spare, because nobody crochets exactly to gauge. */
const SPARE = 1.1;

export interface YarnNeed { yarn: string; /** Rounded up, with some to spare. */ metres: number; /** If the file says what a ball weighs. */ grams?: number; balls?: number }

/** How much of each yarn the pattern takes, in the order of the file. Yarn only used to embroider is left out. */
export function yarnNeeds(pattern: Pattern): YarnNeed[] {
  const mm = new Map<string, number>(), ends = new Set<string>();
  for (const s of pattern.stitches) {
    const def = pattern.stitchDefs[s.kind];
    if (!def || s.kind === "ring" || s.kind === "cinch") continue;
    const { yarns: [yarn], stitchMm, rowMm } = pattern.contexts[s.context];
    const legs = Math.max(1, s.anchors.length) * (s.legs ?? 1);
    let need = AROUND * stitchMm * def.widthStitches + UP * rowMm * def.heightRows * legs;
    // Its loops are drawn up from further down.
    if (s.below) for (const a of s.anchors) need += UP * rowMm * Math.max(0, s.row - 1 - pattern.stitches[a.stitch].row);
    if (!ends.has(`${s.part} ${yarn}`)) { ends.add(`${s.part} ${yarn}`); need += TAILS_MM; }
    mm.set(yarn, (mm.get(yarn) ?? 0) + need);
  }
  return Object.keys(pattern.yarns).filter((y) => mm.has(y)).map((yarn) => {
    const m = (mm.get(yarn)! * SPARE) / 1000, step = m < 20 ? 1 : m < 100 ? 5 : 10;
    const metres = -Math.floor(-m / step) * step, { ball } = pattern.yarns[yarn];
    return { yarn, metres, ...(ball && { grams: -Math.floor((-m * ball.g) / ball.m), balls: -Math.floor(-m / ball.m) }) };
  });
}
