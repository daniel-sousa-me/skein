import { charts, type PartChart } from "./chart/chart.js";
import { compile, otherChoices, type CompileResult } from "./compile/compile.js";
import { excerpt } from "./compile/excerpt.js";
import { missingText, salvage } from "./compile/salvage.js";
import { exportWritten, type Terms } from "./export/written.js";
import { exportPage } from "./export/page.js";
import { yarnNeeds, type YarnNeed } from "./export/yarn.js";
import { inspect, type InspectResult } from "./inspect/inspect.js";
import type { View } from "./render/camera.js";
import { renderSvg, type ColorBy } from "./render/svg.js";
import { simulate, type Measurements, type SimResult } from "./sim/simulate.js";
import type { InputAst } from "./parse/ast.js";
import type { Diagnostic, Pattern } from "./types.js";
import { DiagnosticError } from "./validate/diagnostics.js";

/**
 * The operations as plain data. The CLI's `--json` output and the MCP tools both return these
 * objects, so the two can never disagree.
 */
export interface Outcome { ok: boolean; diagnostics: Diagnostic[] }
export interface CheckOutcome extends Outcome { name?: string; /** The size that the numbers are for, and all there are. */ size?: string; sizes?: string[]; /** The numbers that can be chosen, with the ones in hand. */ inputs?: InputAst[]; stitches?: number; parts?: { id: string; mode: string; rows: number; stitches: number }[]; /** An estimate, with some to spare. */ yarn?: YarnNeed[] }
export interface SimulateOutcome extends Outcome { converged?: boolean; steps?: number; measurements?: Measurements }
export interface ExportOutcome extends Outcome { terms: Terms; text?: string }
export interface RenderOutcome extends Outcome { /** What the pictures leave out because of errors. */ missing?: string; images: { view: View; colorBy: ColorBy; svg: string }[] }
export interface ChartOutcome extends Outcome { terms: Terms; charts: PartChart[] }
export interface InspectOutcome extends Outcome { result?: InspectResult }

export function checkOp(source: string): CheckOutcome {
  const r = compile(source);
  // The file is only right if it is right in every size.
  const elsewhere = otherChoices(source, r), diagnostics = [...r.diagnostics, ...elsewhere], sizes = { ...(r.ast?.sizes && { size: r.ast.size, sizes: r.ast.sizes }), ...(r.ast?.inputs.length && { inputs: r.ast.inputs }) };
  if (!r.pattern || elsewhere.some((d) => d.severity === "error")) return { ok: false, ...sizes, diagnostics };
  const p = r.pattern;
  const parts = p.parts.map((part) => ({
    id: part.id, mode: part.mode, rows: part.rows.length,
    stitches: part.rows.reduce((n, row) => n + row.stitches.filter((id) => p.stitches[id].counted).length, 0),
  }));
  return { ok: true, name: p.name, ...sizes, stitches: parts.reduce((n, q) => n + q.stitches, 0), parts, yarn: yarnNeeds(p), diagnostics };
}

/**
 * Compiles and simulates. `of` names one part, or the row up to which a part is worked.
 * `pattern` and `sim` are for callers that need the positions.
 */
export function solve(source: string, opts: { maxSteps?: number; of?: string } = {}): { compiled: CompileResult; pattern?: Pattern; sim?: SimResult; diagnostics: Diagnostic[] } {
  const compiled = compile(source);
  if (!compiled.pattern) return { compiled, diagnostics: compiled.diagnostics };
  if (opts.of !== undefined) {
    const part = only(compiled, opts.of);
    if (!part.ok) return { compiled: part, diagnostics: part.diagnostics };
    const sim = simulate(part.pattern!, opts);
    return { compiled: part, pattern: part.pattern, sim, diagnostics: sim.diagnostics };
  }
  const sim = simulate(compiled.pattern, opts);
  return { compiled, pattern: compiled.pattern, sim, diagnostics: [...compiled.diagnostics, ...sim.diagnostics] };
}

/** A reference that does not resolve is reported the same way as an error in the pattern. */
function only(whole: CompileResult, of: string): CompileResult {
  try { return excerpt(whole, of); }
  catch (e) {
    if (e instanceof DiagnosticError) return { ok: false, diagnostics: [e.diagnostic] };
    throw e;
  }
}

export function simulateOp(source: string, opts: { maxSteps?: number; of?: string } = {}): SimulateOutcome {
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
export function pageOp(source: string, terms: Terms = "us", withCharts = false): ExportOutcome {
  const { compiled, sim, diagnostics } = solve(source);
  return sim ? { ok: true, terms, text: exportPage(compiled, sim, { terms, charts: withCharts }), diagnostics } : { ok: false, terms, diagnostics };
}

/** Symbol charts, one for each part. */
export function chartOp(source: string, opts: { terms?: Terms; of?: string; width?: number } = {}): ChartOutcome {
  const terms = opts.terms ?? "us", whole = compile(source);
  if (!whole.ok) return { ok: false, terms, charts: [], diagnostics: whole.diagnostics };
  const r = opts.of === undefined ? whole : only(whole, opts.of);
  if (!r.ok) return { ok: false, terms, charts: [], diagnostics: r.diagnostics };
  const all = charts(r, { terms, width: opts.width });
  // The pieces that a part stands on come with it, but only the part was asked for.
  return { ok: true, terms, charts: opts.of === undefined ? all : all.filter((c) => c.part === /^\w+/.exec(opts.of!)![0]), diagnostics: whole.diagnostics };
}

export function renderOp(source: string, opts: { views?: readonly View[]; colorBy?: ColorBy; width?: number; of?: string } = {}): RenderOutcome {
  const solved = solve(source, { of: opts.of }), { diagnostics } = solved;
  let { pattern, sim } = solved;
  // With errors, the pictures show what comes before them.
  const sound = pattern ? undefined : salvage(solved.compiled);
  if (sound) {
    const part = opts.of === undefined ? sound.result : only(sound.result, opts.of);
    if (!part.pattern) return { ok: false, missing: missingText(sound.missing), images: [], diagnostics: [...diagnostics, ...part.diagnostics] };
    pattern = part.pattern; sim = simulate(pattern);
  }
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
