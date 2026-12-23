import type { Diagnostic, Measurements, Room } from "@skein/core";

export type ToWorker =
  | { type: "load"; id: number; source: string; /** Only one part, or a part up to a row. */ of: string | undefined; /** Shows only the finished shape. */ quiet: boolean }
  /** Work out a shape that is likely to be asked for next. */
  | { type: "ahead"; id: number; source: string; of: string }
  | { type: "pull"; id: number; stitch: number; at: [number, number, number] }
  | { type: "release"; id: number };

/** How the yarn of a finished shape lies. It follows the shape as soon as it is worked out. */
export interface Laid { id: number; ahead?: string; room: Room }

/** Positions and strain per stitch. `result` comes with the last frame, when the model has settled. */
export interface Frame {
  id: number;
  /** The shape was worked out ahead, for this part or row. */
  ahead?: string;
  positions: Float32Array<ArrayBuffer>;
  strain: Float32Array<ArrayBuffer>;
  room?: Room;
  result?: { converged: boolean; steps: number; measurements: Measurements; diagnostics: Diagnostic[] };
}
