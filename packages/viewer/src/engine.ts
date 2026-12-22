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
  private id = 0;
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

  load(source: string, pattern: Pattern, of?: string): void {
    this.incoming = pattern;
    this.send({ type: "load", id: ++this.id, source, of });
  }
  pull(stitch: number, at: [number, number, number]): void { this.send({ type: "pull", id: this.id, stitch, at }); }
  release(): void { this.send({ type: "release", id: this.id }); }
  dispose(): void { this.worker.terminate(); }
  private send(m: ToWorker): void { this.worker.postMessage(m); }
}
