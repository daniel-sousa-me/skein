import { compile, excerpt, salvage, Simulation, tubes, TUNING, type Pattern, type SimResult } from "@skein/core";
import type { Frame, Laid, ToWorker } from "./protocol.js";

let pattern: Pattern | undefined;
let sim: Simulation | undefined;
let id = 0;
let limit = 0;
let running = false;
let quiet = false;
let next: { id: number; source: string; of: string } | undefined;
/** The shape that the file describes, once it is known. Letting go of a stitch leads back to it. */
let home: SimResult | undefined;
let pulled = false;
/** The way back after letting go: where it started, and how far along it is. */
let back: { from: Float64Array; step: number } | undefined;
const BACK_STEPS = 14;

const post = (positions: Float64Array, strain: Float32Array, r?: SimResult, job?: { id: number; of: string }) => {
  const frame: Frame = {
    id: job?.id ?? id, ahead: job?.of, positions: Float32Array.from(positions), strain: new Float32Array(strain),
    result: r && { converged: r.converged, steps: r.steps, measurements: r.measurements, diagnostics: r.diagnostics },
  };
  (self as unknown as Worker).postMessage(frame, [frame.positions.buffer, frame.strain.buffer]);
};

/** Lays the yarn through a finished shape, when nothing else is waiting. */
const lay = (of: Pattern, x: ArrayLike<number>, job: { id: number; ahead?: string }, wanted: () => boolean) => setTimeout(() => {
  if (!wanted()) return;
  const { room } = tubes(of, "yarn")(x);
  if (room) (self as unknown as Worker).postMessage({ ...job, room } satisfies Laid, [room.moved.buffer, room.pressed.buffer] as ArrayBuffer[]);
}, 0);

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === "ahead") { next = m; if (!running) setTimeout(ahead, 60); return; }
  if (m.type === "load") {
    pattern = read(m.source, m.of);
    id = m.id; quiet = m.quiet; next = undefined;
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

function read(source: string, of: string | undefined): Pattern | undefined {
  const compiled = compile(source), sound = compiled.pattern ? compiled : salvage(compiled)?.result;
  return of !== undefined && sound ? excerpt(sound, of).pattern : sound?.pattern;
}

/** Works out the shape of the next row while the hands are still busy with this one. */
function ahead(): void {
  if (running || !next) return;
  const job = next, p = read(job.source, job.of), s = p && new Simulation(p);
  if (!s) return;
  const go = (): void => {
    if (running || next !== job) return;
    const until = performance.now() + 12;
    while (!s.settled && s.steps < TUNING.maxSteps && performance.now() < until) s.step();
    if (!s.settled && s.steps < TUNING.maxSteps) { setTimeout(go, 0); return; }
    next = undefined;
    const r = s.result();
    post(r.positions, r.strain, r, job);
    lay(p, r.positions, { id: job.id, ahead: job.of }, () => true);
  };
  go();
}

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
    const mine = id;
    if (pattern && !pulled) lay(pattern, r.positions, { id }, () => id === mine && !running);
    if (next) setTimeout(ahead, 0);
  } else { if (!quiet || pulled) post(sim.positions, sim.strain()); setTimeout(frame, 0); }
}
