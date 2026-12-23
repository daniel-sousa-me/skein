import type { Chart, Ink, Pattern, Sign } from "@skein/core";

/** A chart that is ready to draw, without the pattern that it came from. */
export interface Laid extends Pick<Ink, "numbers" | "left" | "right" | "low" | "high">, Pick<Chart, "ring" | "borrowed" | "link"> {
  signs: ({ id: number; lines: Ink["signs"][number]["lines"] } & Pick<Sign, "row" | "feet" | "top" | "along">)[];
}
export interface ChartJob { id: number; /** Sent once, and kept for the other parts. */ pattern?: Pattern; part: string }

let worker: Worker | undefined, sent: Pattern | undefined, count = 0;
const kept = new WeakMap<Pattern, Map<string, Promise<Laid | undefined>>>(), waiting = new Map<number, (laid: Laid | undefined) => void>();

/** Lays out one part in the background, because a large piece in rounds takes seconds. */
export function chartOf(pattern: Pattern, part: string): Promise<Laid | undefined> {
  if (!worker) {
    worker = new Worker(new URL("./chart.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; laid: Laid | undefined }>) => { waiting.get(e.data.id)?.(e.data.laid); waiting.delete(e.data.id); };
  }
  let mine = kept.get(pattern);
  if (!mine) kept.set(pattern, (mine = new Map()));
  let laid = mine.get(part);
  if (!laid) {
    const id = ++count, job: ChartJob = { id, part, ...(sent !== pattern && { pattern }) };
    sent = pattern;
    mine.set(part, (laid = new Promise((done) => waiting.set(id, done))));
    worker.postMessage(job);
  }
  return laid;
}
