/** Techniques the language knows about but does not implement yet. Name -> description. */
export const UNSUPPORTED: Record<string, string> = {
  fpsc: "front post stitches", fphdc: "front post stitches", fpdc: "front post stitches", fptr: "front post stitches",
  bpsc: "back post stitches", bphdc: "back post stitches", bpdc: "back post stitches", bptr: "back post stitches",
  esc: "extended stitches", exsc: "extended stitches", ehdc: "extended stitches", edc: "extended stitches",
  dtr: "stitches taller than tr", trtr: "stitches taller than tr",
  rsc: "reverse single crochet (crab stitch)", crab: "reverse single crochet (crab stitch)",
  bobble: "bobbles", bo: "bobbles", popcorn: "popcorns", pc: "popcorns", puff: "puff stitches",
  loop: "loop stitches", spike: "spike stitches", bullion: "bullion stitches",
  vst: "V-stitch shorthand", shell: "shell shorthand", invdec: "the invisible decrease as its own stitch",
  fsc: "foundation stitches", fhdc: "foundation stitches", fdc: "foundation stitches",
  tss: "Tunisian crochet", tks: "Tunisian crochet", tps: "Tunisian crochet", tfs: "Tunisian crochet",
  tdc: "Tunisian crochet", tunisian: "Tunisian crochet",
  stitch: "custom stitch definitions", def: "custom definitions", use: "reusable sub-patterns", let: "variables",
  size: "sizes", strand: "extra strands", rejoin: "rejoined yarn", attach: "attached yarn", until: "conditional repeats",
  grid: "colour charts", below: "working into rows below", side: "working into row ends", tlo: "third loop work",
};

/** Shaping cues that are planned but not implemented. */
export const UNSUPPORTED_CUES: Record<string, string> = {
  fold: "fold cues", gravity: "gravity", ground: "a ground plane", wire: "wire inserts",
};

/** Words people write by habit, with what to write instead. */
export const HABITS: Record<string, string> = {
  turn: "Rows parts turn by themselves at the end of each row. Remove `turn`.",
  sl: "A slip stitch is written `slst`.",
  st: "Name the stitch, for example `sc 5`.",
  sts: "Name the stitch, for example `sc 5`.",
  miss: "UK miss is `skip` here.",
  magic: "A magic ring with 6 sc is written `mr 6`.",
  ml: "A magic ring with 6 sc is written `mr 6`.",
  repeat: "Repeats are written `[sc, inc] x6`.",
  cluster: "A cluster in one stitch is written `dc3tog in next`.", cl: "A cluster in one stitch is written `dc3tog in next`.",
  picot: "A picot is written `ch 3, slst in ch 3`.",
  sk: "Skipping is written `skip 1`.",
};
