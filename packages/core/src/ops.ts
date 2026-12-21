import { compile, type CompileResult } from "./compile/compile.js";
import { missingText, salvage } from "./compile/salvage.js";
import { exportWritten, type Terms } from "./export/written.js";
import { exportPage } from "./export/page.js";
import { yarnNeeds, type YarnNeed } from "./export/yarn.js";
import { inspect, type InspectResult } from "./inspect/inspect.js";
import type { View } from "./render/camera.js";
import { renderSvg, type ColorBy } from "./render/svg.js";
import { simulate, type Measurements, type SimResult } from "./sim/simulate.js";
import type { Diagnostic, Pattern } from "./types.js";
import { DiagnosticError } from "./validate/diagnostics.js";

/**
 * The operations as plain data. The CLI's `--json` output and the MCP tools both return these
 * objects, so the two can never disagree.
 */
export interface Outcome { ok: boolean; diagnostics: Diagnostic[] }
export interface CheckOutcome extends Outcome { name?: string; stitches?: number; parts?: { id: string; mode: string; rows: number; stitches: number }[]; /** An estimate, with some to spare. */ yarn?: YarnNeed[] }
export interface SimulateOutcome extends Outcome { converged?: boolean; steps?: number; measurements?: Measurements }
export interface ExportOutcome extends Outcome { terms: Terms; text?: string }
export interface RenderOutcome extends Outcome { /** What the pictures leave out because of errors. */ missing?: string; images: { view: View; colorBy: ColorBy; svg: string }[] }
export interface InspectOutcome extends Outcome { result?: InspectResult }

export function checkOp(source: string): CheckOutcome {
  const r = compile(source);
  if (!r.pattern) return { ok: false, diagnostics: r.diagnostics };
  const p = r.pattern;
  const parts = p.parts.map((part) => ({
    id: part.id, mode: part.mode, rows: part.rows.length,
    stitches: part.rows.reduce((n, row) => n + row.stitches.filter((id) => p.stitches[id].counted).length, 0),
  }));
  return { ok: true, name: p.name, stitches: parts.reduce((n, q) => n + q.stitches, 0), parts, yarn: yarnNeeds(p), diagnostics: r.diagnostics };
}

/** Compiles and simulates. `pattern` and `sim` are for callers that need the positions. */
export function solve(source: string, opts: { maxSteps?: number } = {}): { compiled: CompileResult; pattern?: Pattern; sim?: SimResult; diagnostics: Diagnostic[] } {
  const compiled = compile(source);
  if (!compiled.pattern) return { compiled, diagnostics: compiled.diagnostics };
  const sim = simulate(compiled.pattern, opts);
  return { compiled, pattern: compiled.pattern, sim, diagnostics: [...compiled.diagnostics, ...sim.diagnostics] };
}

export function simulateOp(source: string, opts: { maxSteps?: number } = {}): SimulateOutcome {
  return simulateOutcome(solve(source, opts));
}
export function simulateOutcome({ sim, diagnostics }: ReturnType<typeof solve>): SimulateOutcome {
  return sim ? { ok: true, converged: sim.converged, steps: sim.steps, measurements: sim.measurements, diagnostics } : { ok: false, diagnostics };
}

export function exportOp(source: string, terms: Terms = "us"): ExportOutcome {
  const r = compile(source);
  return r.ok ? { ok: true, terms, text: exportWritten(r, { terms }), diagnostics: r.diagnostics } : { ok: false, terms, diagnostics: r.diagnostics };
}

/** The written pattern as a web page to print, with a picture. */
export function pageOp(source: string, terms: Terms = "us"): ExportOutcome {
  const { compiled, sim, diagnostics } = solve(source);
  return sim ? { ok: true, terms, text: exportPage(compiled, sim, { terms }), diagnostics } : { ok: false, terms, diagnostics };
}

export function renderOp(source: string, opts: { views?: readonly View[]; colorBy?: ColorBy; width?: number } = {}): RenderOutcome {
  const solved = solve(source), { diagnostics } = solved;
  let { pattern, sim } = solved;
  // With errors, the pictures show what comes before them.
  const sound = pattern ? undefined : salvage(solved.compiled);
  if (sound) { pattern = sound.result.pattern!; sim = simulate(pattern); }
  if (!pattern || !sim) return { ok: false, images: [], diagnostics };
  const colorBy = opts.colorBy ?? "yarn";
  const images = (opts.views ?? ["model"]).map((view) => ({ view, colorBy, svg: renderSvg(pattern, sim, { view, colorBy, width: opts.width }) }));
  return sound ? { ok: false, missing: missingText(sound.missing), images, diagnostics } : { ok: true, images, diagnostics };
}

/** A reference that does not resolve is reported the same way as an error in the pattern. */
export function inspectOp(source: string, ref: string): InspectOutcome {
  const { pattern, sim, diagnostics } = solve(source);
  if (!pattern) return { ok: false, diagnostics };
  try { return { ok: true, result: inspect(pattern, ref, sim), diagnostics }; }
  catch (e) {
    if (e instanceof DiagnosticError) return { ok: false, diagnostics: [e.diagnostic] };
    throw e;
  }
}
