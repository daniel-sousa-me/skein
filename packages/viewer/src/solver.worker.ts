import { compile, excerpt, salvage, Simulation, TUNING, type Pattern, type SimResult } from "@skein/core";
import type { Frame, ToWorker } from "./protocol.js";

let pattern: Pattern | undefined;
let sim: Simulation | undefined;
let id = 0;
let limit = 0;
let running = false;
/** The shape that the file describes, once it is known. Letting go of a stitch leads back to it. */
let home: SimResult | undefined;
let pulled = false;
/** The way back after letting go: where it started, and how far along it is. */
let back: { from: Float64Array; step: number } | undefined;
const BACK_STEPS = 14;

const post = (positions: Float64Array, strain: Float32Array, r?: SimResult) => {
  const frame: Frame = {
    id, positions: Float32Array.from(positions), strain: new Float32Array(strain),
    result: r && { converged: r.converged, steps: r.steps, measurements: r.measurements, diagnostics: r.diagnostics },
  };
  (self as unknown as Worker).postMessage(frame, [frame.positions.buffer, frame.strain.buffer]);
};

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === "load") {
    const compiled = compile(m.source), sound = compiled.pattern ? compiled : salvage(compiled)?.result;
    pattern = m.of !== undefined && sound ? excerpt(sound, m.of).pattern : sound?.pattern;
    id = m.id;
    home = back = undefined; pulled = false;
    sim = pattern && new Simulation(pattern);
    limit = TUNING.maxSteps;
  } else {
    if (!sim || !pattern || m.id !== id) return;
    if (m.type === "pull") {
      back = undefined; pulled = true;
      sim.pull(m.stitch, m.at);
      limit = sim.steps + TUNING.maxSteps;
    } else if (pulled) {
      pulled = false;
      // Fabric that was pulled can settle a little differently, so the model does not relax from here.
      if (home) back = { from: sim.positions.slice(), step: 0 };
      sim = new Simulation(pattern, home?.positions);
      limit = TUNING.maxSteps;
    }
  }
  if (sim && !running) { running = true; frame(); }
};

/** Solves for one screen frame, shows the result, and lets messages in before going on. */
function frame(): void {
  if (!sim) { running = false; return; }
  if (back && home) {
    const { from } = back, to = home.positions, t = ++back.step / BACK_STEPS, k = t * (2 - t);
    if (back.step < BACK_STEPS) { post(from.map((v, i) => v + (to[i] - v) * k), home.strain); setTimeout(frame, 16); return; }
    back = undefined; running = false;
    post(home.positions, home.strain, home);
    return;
  }
  const until = performance.now() + 12;
  while (!sim.settled && sim.steps < limit && performance.now() < until) sim.step();
  if (sim.settled || sim.steps >= limit) {
    const r = sim.result();
    if (!pulled) home = r;
    post(r.positions, r.strain, r);
    running = false;
  } else { post(sim.positions, sim.strain()); setTimeout(frame, 0); }
}
