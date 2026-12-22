import type { Pattern } from "@skein/core";
import type { Frame, ToWorker } from "./protocol.js";

/**
 * The latest solved shape and the worker that makes it. Frames go straight to the 3D view
 * and do not pass through React, which only hears when a solve starts or ends.
 */
export class Engine {
  pattern: Pattern | undefined;
  frame: Frame | undefined;
  onFrame: (() => void) | undefined;
  onResult: ((result: Frame["result"]) => void) | undefined;
  /** Takes a small picture of the model as it stands. */
  capture: (() => string | undefined) | undefined;
  turnTo: ((stitch: number) => void) | undefined;
  private id = 0;
  private shape: string | undefined;
  private readonly worker = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
  private incoming: Pattern | undefined;

  constructor() {
    this.worker.onmessage = (e: MessageEvent<Frame>) => {
      if (e.data.id !== this.id) return;
      // The old model stays on screen until the first frame of the new one.
      this.pattern = this.incoming;
      this.frame = e.data;
      this.onFrame?.();
      this.onResult?.(e.data.result);
    };
  }

  /** Starts a solve, and says so. A change of colour, or in the text only, needs none. */
  load(source: string, pattern: Pattern, of?: string): boolean {
    const shape = JSON.stringify([of, pattern.stitches.map((s) => [s.kind, s.anchors, s.context, s.lap, s.below, s.span.line]), pattern.contexts, pattern.cues, pattern.stitches.length && pattern.parts.map((p) => [p.id, p.ending])]);
    const same = shape === this.shape && this.frame?.result && this.incoming === this.pattern;
    this.shape = shape;
    this.incoming = pattern;
    if (same) { this.pattern = pattern; this.onFrame?.(); return false; }
    this.send({ type: "load", id: ++this.id, source, of });
    return true;
  }
  pull(stitch: number, at: [number, number, number]): void { this.send({ type: "pull", id: this.id, stitch, at }); }
  release(): void { this.send({ type: "release", id: this.id }); }
  dispose(): void { this.worker.terminate(); }
  private send(m: ToWorker): void { this.worker.postMessage(m); }
}
