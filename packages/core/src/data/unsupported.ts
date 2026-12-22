/** Techniques the language knows about but does not implement yet. Name -> description. */
export const UNSUPPORTED: Record<string, string> = {
  trtr: "stitches taller than dtr",
  loop: "loop stitches", bullion: "bullion stitches",
  invdec: "the invisible decrease as its own stitch",
  fsc: "foundation stitches", fhdc: "foundation stitches", fdc: "foundation stitches",
  tss: "Tunisian crochet", tks: "Tunisian crochet", tps: "Tunisian crochet", tfs: "Tunisian crochet",
  tdc: "Tunisian crochet", tunisian: "Tunisian crochet",
  stitch: "custom stitch definitions", use: "reusable sub-patterns",
  strand: "extra strands", rejoin: "rejoined yarn", attach: "attached yarn", until: "conditional repeats",
  tlo: "third loop work",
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
  bo: "A bobble is written `bobble`, or `dc4bobble` for another number of legs.", pc: "A popcorn is written `popcorn`, or `dc4popcorn` for another number of legs.",
  picot: "A picot is written `ch 3, slst in ch 3`.",
  cable: "A cable is written `skip 2, fpdc 2, fpdc 2 in skipped`.",
  chart: "A colour chart is written `sc grid heart`, with a `grid heart:` block above the parts.",
  size: "Sizes are named in the header, `sizes S, M, L`, and numbers are given for each: `sc 60/68/76`.",
  exsc: "An extended sc is written `esc`.", crab: "Crab stitch is written `rsc`.", spike: "A spike stitch is written `sc in below 2`, with the number of rows it goes down.",
  shell: "Name a group in the header, `def shell = (dc 5) in next`, and then write `shell`.", vst: "Name a group in the header, `def vst = (dc, ch 1, dc) in next`, and then write `vst`.",
  sk: "Skipping is written `skip 1`.",
};
