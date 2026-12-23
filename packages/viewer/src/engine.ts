import type { Pattern } from "@skein/core";
import type { Frame, Laid, ToWorker } from "./protocol.js";

/**
 * The latest solved shape and the worker that makes it. Frames go straight to the 3D view
 * and do not pass through React, which only hears when a solve starts or ends.
 */
export class Engine {
  pattern: Pattern | undefined;
  frame: Frame | undefined;
  onFrame: (() => void) | undefined;
  /** The yarn of the shape on screen has been laid. */
  onRoom: (() => void) | undefined;
  onResult: ((result: Frame["result"]) => void) | undefined;
  /** Takes a small picture of the model as it stands. */
  capture: (() => string | undefined) | undefined;
  /** The whole model as it is turned now, large and on nothing, for paper. Nothing until its yarn is laid. */
  picture: ((side: number) => string | undefined) | undefined;
  turnTo: ((stitch: number) => void) | undefined;
  private id = 0;
  private shape: string | undefined;
  private readonly worker = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
  private incoming: Pattern | undefined;
  /** Shapes of the open text, by part or row, so that going back and forth does not work them out again. */
  private readonly known = new Map<string, Frame>();
  private text = "";
  private of = "";

  constructor() {
    this.worker.onmessage = (e: MessageEvent<Frame | Laid>) => {
      if (!("positions" in e.data)) { this.lay(e.data); return; }
      if (e.data.ahead !== undefined) { if (e.data.id === this.version) this.remember(e.data.ahead, e.data); return; }
      if (e.data.id !== this.id) return;
      if (e.data.result && !this.pulled) { e.data.room ??= this.known.get(this.of)?.room; this.remember(this.of, e.data); }
      // The old model stays on screen until the first frame of the new one.
      this.pattern = this.incoming;
      this.frame = e.data;
      this.onFrame?.();
      this.onResult?.(e.data.result);
    };
  }

  private lay({ id, ahead, room }: Laid): void {
    if (id !== (ahead === undefined ? this.id : this.version)) return;
    const frame = this.known.get(ahead ?? this.of);
    if (!frame) return;
    frame.room = room;
    if (frame === this.frame) this.onRoom?.();
  }

  /** Starts a solve, and says so. A change of colour, or in the text only, needs none. */
  load(source: string, pattern: Pattern, of?: string, quiet = false): boolean {
    if (source !== this.text) { this.known.clear(); this.text = source; this.version++; }
    const shape = JSON.stringify([of, pattern.stitches.map((s) => [s.kind, s.anchors, s.context, s.lap, s.below, s.span.line]), pattern.contexts, pattern.cues, pattern.stitches.length && pattern.parts.map((p) => [p.id, p.ending])]);
    const same = shape === this.shape && this.frame?.result && this.incoming === this.pattern;
    this.shape = shape; this.of = of ?? ""; this.pulled = false;
    this.incoming = pattern;
    if (same) { this.pattern = pattern; this.onFrame?.(); return false; }
    this.id++;
    const known = this.known.get(this.of);
    this.send({ type: "load", id: this.id, source, of, quiet: quiet || !!known });
    if (known) { this.pattern = pattern; this.frame = known; this.onFrame?.(); this.onResult?.(known.result); return false; }
    return true;
  }
  /** Gets a part or row ready, once there is nothing else to do. */
  ahead(of: string): void { if (!this.known.has(of)) this.send({ type: "ahead", id: this.version, source: this.text, of }); }
  private version = 0;
  private pulled = false;
  private remember(of: string, frame: Frame): void {
    this.known.delete(of); this.known.set(of, frame);
    if (this.known.size > 80) this.known.delete(this.known.keys().next().value!);
  }
  pull(stitch: number, at: [number, number, number]): void { this.pulled = true; this.send({ type: "pull", id: this.id, stitch, at }); }
  release(): void { this.send({ type: "release", id: this.id }); }
  dispose(): void { this.worker.terminate(); }
  private send(m: ToWorker): void { this.worker.postMessage(m); }
}
