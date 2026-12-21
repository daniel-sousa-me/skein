import { compile, Simulation, TUNING } from "@malha/core";
import type { Frame, ToWorker } from "./protocol.js";

let sim: Simulation | undefined;
let id = 0;
let limit = 0;
let running = false;

const post = (frame: Frame) => (self as unknown as Worker).postMessage(frame, [frame.positions.buffer, frame.strain.buffer]);

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === "load") {
    const { pattern } = compile(m.source);
    id = m.id;
    sim = pattern && new Simulation(pattern);
    limit = TUNING.maxSteps;
  } else {
    if (!sim || m.id !== id) return;
    if (m.type === "pull") sim.pull(m.stitch, m.at); else sim.release();
    limit = sim.steps + TUNING.maxSteps;
  }
  if (sim && !running) { running = true; frame(); }
};

/** Solves for one screen frame, shows the result, and lets messages in before going on. */
function frame(): void {
  if (!sim) { running = false; return; }
  const until = performance.now() + 12;
  while (!sim.settled && sim.steps < limit && performance.now() < until) sim.step();
  const done = sim.settled || sim.steps >= limit;
  const r = done ? sim.result() : undefined;
  post({
    id, positions: Float32Array.from(r ? r.positions : sim.positions), strain: new Float32Array(r ? r.strain : sim.strain()),
    result: r && { converged: r.converged, steps: r.steps, measurements: r.measurements, diagnostics: r.diagnostics },
  });
  if (done) running = false; else setTimeout(frame, 0);
}
