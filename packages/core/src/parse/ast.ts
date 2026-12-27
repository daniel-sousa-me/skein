import type { Mode, Span, StuffLevel, Yarn } from "../types.js";

export interface PatternAst {
  name: string;
  meta: Record<string, string>;
  yarns: { id: string; yarn: Yarn; span: Span }[];
  /** The sizes the file is written for, and the one that the numbers here are for. */
  sizes?: string[];
  size?: string;
  /** Numbers that whoever makes the pattern can choose, such as a measurement. */
  inputs: InputAst[];
  hookMm: number;
  gauge: { stitches: number; rows: number; cm: number };
  /** Colour charts. */
  grids: GridAst[];
  /** Groups of stitches with a name. */
  defs: Map<string, Item[]>;
  parts: PartAst[];
  cues: CueAst[];
}

/** A number to choose within a range. A length is in its own unit, and `value` is the one in hand. */
export interface InputAst { id: string; label?: string; unit?: "cm" | "mm"; value: number; initial: number; min: number; max: number; step: number; span: Span }

/** A picture in coloured stitches, one character for each. */
export interface GridAst { id: string; key: Record<string, string>; /** Yarns from left to right, with the top line first. */ rows: string[][]; span: Span }

export interface PartAst {
  id: string;
  /** Number of copies. Copies are only indexed (`ear[1]`) when `x N` was written. */
  copies: number;
  indexed: boolean;
  mode: Mode;
  rows: RowAst[];
  notes: NoteAst[];
  ending: "close" | "fasten-off";
  endingSpan?: Span;
  span: Span;
  /** A line inside the part could not be read at all. */
  damaged: boolean;
}

/** Something to do or to know at that point, in the words of the pattern. */
export interface NoteAst {
  text: string;
  /** The row it follows: -1 before the first one, and Infinity after the ending. */
  after: number;
  span: Span;
}

export interface RowAst {
  from: number;
  to: number;
  items: Item[];
  count?: number;
  countSpan?: Span;
  /** The whole statement. */
  span: Span;
  /** The line did not parse; only the numbers and the count can be trusted. */
  broken: boolean;
  /** The earlier row that this one repeats, for `R7-R30: as R3-R6`. */
  echo?: number;
}

export type Target =
  | { type: "next"; span: Span } | { type: "sp"; span: Span } | { type: "ring"; span: Span }
  /** The nth chain from the hook. */
  | { type: "chain"; n: number; span: Span }
  /** Stitches that the row has skipped, one for each. The new ones cross in front of those made since, or behind. */
  | { type: "skipped"; lap?: 1 | -1; span: Span }
  /** As many rows under the next stitch. */
  | { type: "below"; rows: number; span: Span }
  | { type: "ref"; ref: Ref; span: Span };

export interface StitchItem {
  type: "stitch"; name: string; nameSpan: Span; loop?: string; n?: number; nSpan?: Span;
  /** A colour chart to take the colours from, as many as it is wide. */
  grid?: string;
  target?: Target; label?: string; labelSpan?: Span; span: Span;
}
export interface GroupItem { type: "group"; items: Item[]; target: Target; span: Span }
export interface RepeatItem {
  type: "repeat"; items: Item[]; times: number | "around"; timesSpan: Span;
  /** False for the short form `inc x6`. */
  bracketed: boolean; span: Span;
  /** The name of a group from the header. `once` means that no number was written. */
  name?: string; once?: boolean;
}
/** `dc to 42` works one kind of stitch over the rest of the row, and widens or narrows it to that many stitches. The compiler puts the stitches in its place. */
export interface SpreadItem { type: "spread"; name: string; loop?: string; to: number; how: "evenly" | "scattered"; span: Span }
export interface SkipItem { type: "skip"; n: number; span: Span }
export interface LeaveItem { type: "leave"; span: Span }
export interface TchItem { type: "tch"; n: number; as?: string; asSpan?: Span; span: Span }
export interface JoinItem { type: "join"; span: Span }
export interface ColorItem { type: "color"; yarn: string; span: Span }
/** Takes the last round of a finished part, for the next round to work into. */
/** `side` works into the ends of rows. Its reference may leave out the row, which means all of them. */
export interface OnItem { type: "on"; ref: Ref; side?: "side" | "other side"; /** The last row, for the ends of some rows only. */ toRow?: number; span: Span }
export type Item = OnItem | SpreadItem | StitchItem | GroupItem | RepeatItem | SkipItem | LeaveItem | TchItem | JoinItem | ColorItem;

export interface PartRef { part: string; copy?: number; span: Span }
export interface Ref extends PartRef { label?: string; row?: number; first?: number; last?: number }

export type CueAst =
  | { type: "stuff"; part: PartRef; level: StuffLevel; span: Span }
  | { type: "sew"; from: Ref; to: Ref; flat: boolean; turn: number; span: Span }
  | { type: "tie"; from: Ref; to: Ref; lengthMm: number; strength: number; span: Span }
  | { type: "pin"; ref: Ref; atMm: [number, number, number]; strength: number; span: Span }
  | { type: "stiff"; part: PartRef; value: number; span: Span }
  | { type: "slant"; part: PartRef; value: number; span: Span }
  | { type: "lay"; part: PartRef; span: Span }
  | { type: "up"; from: Ref; to: Ref; span: Span }
  | { type: "view"; around: number; above: number; span: Span }
  | { type: "eye"; ref: Ref; sizeMm: number; googly: boolean; color?: string; span: Span }
  | { type: "bead"; ref: Ref; sizeMm: number; color: string; span: Span }
  | { type: "cut"; name: string; nameSpan: Span; color: string; thickMm: number; points: [number, number][]; span: Span }
  | { type: "glue"; name: string; nameSpan: Span; ref: Ref; standing: boolean; mirrored: boolean; turn: number; lean: number; span: Span }
  | { type: "embroider"; yarn: string; yarnSpan: Span; refs: Ref[]; span: Span };
