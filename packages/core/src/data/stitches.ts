import type { StitchDef } from "../types.js";

/**
 * The stitch table. Heights are starting values, to be tuned against real swatches.
 * Portuguese terms still need a native review.
 */
export const STITCH_DEFS: Record<string, StitchDef> = {
  ch: { heightRows: 0, widthStitches: 1, bases: 0, terms: { us: "ch", uk: "ch", pt: "corr" }, symbol: "oval" },
  slst: { heightRows: 0.3, widthStitches: 1, bases: 1, terms: { us: "sl st", uk: "ss", pt: "pbx" }, symbol: "dot" },
  sc: { heightRows: 1, widthStitches: 1, bases: "any", terms: { us: "sc", uk: "dc", pt: "pb" }, symbol: "cross" },
  hdc: { heightRows: 1.5, widthStitches: 1, bases: "any", terms: { us: "hdc", uk: "htr", pt: "mpa" }, symbol: "T" },
  dc: { heightRows: 2, widthStitches: 1, bases: "any", terms: { us: "dc", uk: "tr", pt: "pa" }, symbol: "T1" },
  tr: { heightRows: 3, widthStitches: 1, bases: "any", terms: { us: "tr", uk: "dtr", pt: "pad" }, symbol: "T2" },
  dtr: { heightRows: 4, widthStitches: 1, bases: "any", terms: { us: "dtr", uk: "trtr", pt: "pat" }, symbol: "T3" },
  // An extended stitch has one more chain in it, right after the hook goes in.
  esc: { heightRows: 1.4, widthStitches: 1, bases: "any", terms: { us: "esc", uk: "edc", pt: "pbe" }, symbol: "cross" },
  ehdc: { heightRows: 1.9, widthStitches: 1, bases: "any", terms: { us: "ehdc", uk: "ehtr", pt: "mpae" }, symbol: "T" },
  edc: { heightRows: 2.5, widthStitches: 1, bases: "any", terms: { us: "edc", uk: "etr", pt: "pae" }, symbol: "T1" },
  // Crab stitch: sc worked backwards, along the edge of a finished piece.
  rsc: { heightRows: 0.8, widthStitches: 1, bases: 1, terms: { us: "rsc", uk: "rdc", pt: "pcar" }, symbol: "cross" },
};

/** Shorthand names. `make` stitches go into one target, or one stitch goes over `over` targets. */
export const SUGAR: Record<string, { kind: string; make: number; over: number }> = {
  inc: { kind: "sc", make: 2, over: 1 },
  dec: { kind: "sc", make: 1, over: 2 },
};

/** Stitches with several legs in one place that stand out of the fabric. Another kind or number of legs is written `dc4bobble`. */
export const POPS: Record<string, { kind: string; legs: number }> = {
  bobble: { kind: "dc", legs: 5 }, popcorn: { kind: "dc", legs: 5 }, puff: { kind: "hdc", legs: 3 },
};

/** Words that go before a stitch and choose where in its base it is worked. */
export const LOOPS: Record<string, string> = { blo: "back-loop", flo: "front-loop" };

/** Prefixes for working around the post of a stitch and not into its top. */
export const POSTS: Record<string, string> = { fp: "front-post", bp: "back-post" };

/** Anchor sites the simulator knows. Anything else is treated as "top", with a warning. */
export const KNOWN_SITES = ["top", "front-loop", "back-loop", "space", "ring", "underside", "front-post", "back-post", "row-start", "row-end"];

/** Kinds that stand for a point in the fabric and not for a stitch. */
export const VIRTUAL_KINDS = ["ring", "cinch"];
