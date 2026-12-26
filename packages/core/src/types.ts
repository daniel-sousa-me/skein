export interface Span { line: number; col: number; endLine: number; endCol: number }

export interface Diagnostic {
  code: string;
  severity: "error" | "warning";
  message: string;
  span: Span;
  part?: string;
  row?: number;
  expected?: number;
  actual?: number;
  hint?: string;
  fix?: { span: Span; replacement: string };
}

export interface Yarn { weight: string; color: string; /** What one ball weighs and how long it is. */ ball?: { g: number; m: number }; [property: string]: unknown }

export interface Pattern {
  format: 1;
  name: string;
  /** Of the sizes the file is written for, the one that this is. */
  size?: string;
  meta: Record<string, string>;
  yarns: Record<string, Yarn>;
  contexts: WorkContext[];
  stitchDefs: Record<string, StitchDef>;
  stitches: Stitch[];
  strands: Strand[];
  parts: Part[];
  cues: Cue[];
  ext?: Record<string, unknown>;
}

export interface WorkContext {
  yarns: string[];
  hookMm: number;
  stitchMm: number;
  rowMm: number;
  tension: number;
}

export interface StitchDef {
  heightRows: number;
  widthStitches: number;
  bases: number | "any";
  terms: Record<string, string>;
  symbol?: string;
}

export interface Strand { part: string; stitches: number[] }

export type Mode = "rounds-spiral" | "rounds-joined" | "rows";

export interface PartRow {
  number: number; stitches: number[]; direction: 1 | -1;
  /** On a row or round that lies on finished pieces: how many stitches it gives the next one to work into. */
  offers?: number;
}

export interface Part {
  id: string;
  mode: Mode;
  /** The yarn the part is worked with, and then any chains that bridge the pieces it stands on. */
  strands: number[];
  /** Every stitch made in the row in work order, including uncounted chains and joins. */
  rows: PartRow[];
  labels: Record<string, number>;
  ending: "close" | "fasten-off";
}

export interface Stitch {
  id: number;
  kind: string;
  anchors: Anchor[];
  context: number;
  part: string;
  row: number;
  /** 1-based; 0 for stitches that are not counted. */
  indexInRow: number;
  counted: boolean;
  /** It is worked into a row further down, over these stitches of the row before, one for each anchor. */
  below?: number[];
  /** Unfinished stitches worked into the same place and closed together, as in a cluster. */
  legs?: number;
  /** Its legs stand out of the fabric: 1 toward whoever makes it, -1 away from them, 0 to both sides. */
  pops?: 1 | -1 | 0;
  /** A popcorn, which is folded and not closed at the top as a bobble is. */
  popcorn?: true;
  /** It is a turning chain of so many chains that counts as this stitch. */
  chains?: number;
  /** It crosses stitches made before it in the row: 1 in front of them, as seen by whoever makes it, and -1 behind. */
  lap?: 1 | -1;
  span: { line: number; col: number; endCol: number };
  ext?: Record<string, unknown>;
}

export interface Anchor { stitch: number; site: string }

export type StuffLevel = "light" | "medium" | "firm";

interface CueBase { line: number }
export interface StuffCue extends CueBase { type: "stuff"; parts: string[]; level: StuffLevel }
export interface SewCue extends CueBase { type: "sew"; from: string; to: string; edge: number[]; target: number[]; flat: boolean; /** Degrees around the joint. */ turn: number }
export interface TieCue extends CueBase { type: "tie"; from: string; to: string; a: number; b: number; lengthMm: number; strength: number }
export interface PinCue extends CueBase { type: "pin"; ref: string; stitch: number; atMm: [number, number, number]; strength: number }
export interface StiffCue extends CueBase { type: "stiff"; parts: string[]; value: number }
/** Each round stands this many stitches back from the one below it, as spiral rounds do in the hand. */
export interface SlantCue extends CueBase { type: "slant"; parts: string[]; value: number }
/** The part lies flat, as on a table. */
export interface LayCue extends CueBase { type: "lay"; parts: string[] }
/** In pictures, the direction from one group of stitches to the other is up. */
export interface UpCue extends CueBase { type: "up"; from: number[]; to: number[] }
/** Where pictures are taken from, in degrees: around the model from the front, and above it. */
export interface ViewCue extends CueBase { type: "view"; around: number; above: number }
/** A safety eye, or a googly one. Without a colour it is black. */
export interface EyeCue extends CueBase { type: "eye"; ref: string; stitch: number; sizeMm: number; googly: boolean; color?: string }
/** A round thing such as a bead, a button or a nose. */
export interface BeadCue extends CueBase { type: "bead"; ref: string; stitch: number; sizeMm: number; color: string }
/** A shape cut from felt or foam. The outline is in mm, and is fastened at 0, 0. */
export interface Cut { name: string; color: string; thickMm: number; points: [number, number][] }
export interface GlueCue extends CueBase { type: "glue"; ref: string; stitch: number; cut: Cut; standing: boolean; mirrored: boolean; turn: number; lean: number }
/** A line of yarn on top of the fabric, from stitch to stitch. */
export interface EmbroiderCue extends CueBase { type: "embroider"; yarn: string; stitches: number[] }
export type Cue = StuffCue | SewCue | TieCue | PinCue | StiffCue | SlantCue | LayCue | UpCue | ViewCue | EyeCue | BeadCue | GlueCue | EmbroiderCue;
