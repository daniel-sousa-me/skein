import type { InspectResult } from "./inspect/inspect.js";
import type { CheckOutcome, SimulateOutcome } from "./ops.js";
import { spoken as valueText } from "./parse/inputs.js";
import type { Size } from "./sim/simulate.js";
import type { Diagnostic } from "./types.js";
import { formatDiagnostic } from "./validate/diagnostics.js";

/** What the commands print, and what the viewer hands over as a report. */

export function diagnosticsText(list: Diagnostic[]): string {
  return list.map(formatDiagnostic).join("\n\n");
}

export function checkText(r: CheckOutcome): string {
  const errors = r.diagnostics.filter((d) => d.severity === "error").length, warnings = r.diagnostics.length - errors;
  const found = [errors && count(errors, "error"), warnings && count(warnings, "warning")].filter(Boolean).join(", ");
  const head = r.ok ? `${r.name}${r.size === undefined ? "" : `, size ${r.size}`}: ${count(r.stitches!, "stitch")} in ${count(r.parts!.length, "part")}, no errors${r.sizes ? " in any size" : ""}${r.inputs ? `${r.sizes ? "," : ""} with any of the numbers that can be chosen` : ""}${found ? `, ${found}` : ""}.` : `${found}.`;
  const inputs = r.ok && r.inputs ? `Made with: ${r.inputs.map((i) => `${i.id} ${valueText(i.value, i.unit)} (${valueText(i.min, i.unit)} to ${valueText(i.max, i.unit)})`).join(", ")}.` : "";
  const yarn = r.yarn?.length ? `Yarn, estimated with some to spare: ${r.yarn.map((y) => `${y.yarn} ${y.metres} m${y.grams === undefined ? "" : ` (${y.grams} g)`}`).join(", ")}.` : "";
  return [diagnosticsText(r.diagnostics), [head, inputs, yarn].filter(Boolean).join("\n")].filter(Boolean).join("\n\n");
}

export function simText(r: SimulateOutcome): string {
  const m = r.measurements!;
  const lines = [`Size: ${size(m.boundsCm)}`];
  if (m.parts.length > 1) for (const p of m.parts) lines.push(`  ${p.id}: ${size(p.boundsCm)}, ${count(p.stitches, "stitch")}`);
  lines.push("", "Rows, with stitches and length in cm:");
  for (const row of m.rows) lines.push(`  ${row.part}.R${row.row}`.padEnd(18) + String(row.stitches).padStart(5) + row.circumferenceCm.toFixed(1).padStart(8));
  lines.push("", `Yarn stretch: ${percent(m.strainMax)} at most, ${percent(m.strainP95)} at the 95th percentile.`);
  for (const h of m.hotSpots) lines.push(`  ${h.ref}: ${percent(h.strain)}`);
  lines.push(r.converged ? `Settled after ${count(r.steps!, "step")}.` : `Not settled after ${count(r.steps!, "step")}.`);
  return lines.join("\n");
}

export function inspectText(r: InspectResult): string {
  const cues = r.cues.length ? [`Cues: ${r.cues.map((c) => `${c.type} (line ${c.line})`).join(", ")}`] : [];
  switch (r.type) {
    case "stitch": return [
      `${r.ref}: ${r.kind}, line ${r.line}${r.label ? `, label @${r.label}` : ""}${r.counted ? "" : ", not counted"}`,
      `Worked into: ${r.worksInto.map((a) => a.ref + (a.site === "top" ? "" : ` (${a.site})`)).join(", ") || "nothing"}`,
      `Holds: ${r.holds.join(", ") || "nothing"}`, ...cues,
      ...(r.positionCm ? [`Position: x ${r.positionCm.x}, y ${r.positionCm.y}, z ${r.positionCm.z} cm`, `Stretch: ${percent(r.strain!)}`] : []),
    ].join("\n");
    case "row": return [
      `${r.ref}: ${count(r.count, "stitch")}, line ${r.line}`, `Stitches: ${Object.entries(r.kinds).map(([k, n]) => `${n} ${k}`).join(", ")}`,
      `Nothing is worked into ${r.unused} of them.`, ...cues,
      ...(r.circumferenceCm !== undefined ? [`Length: ${r.circumferenceCm} cm`] : []), ...(r.strainMax !== undefined ? [`Stretch: ${percent(r.strainMax)} at most`] : []),
    ].join("\n");
    case "part": return [
      `${r.ref}: ${r.mode}, ${count(r.count, "stitch")} in ${count(r.rows.length, "row")}, ends with ${r.ending === "close" ? "close" : "fasten off"}`,
      ...r.rows.map((x) => `  R${x.row}`.padEnd(8) + String(x.count).padStart(4) + `   line ${x.line}`),
      ...(Object.keys(r.labels).length ? [`Labels: ${Object.entries(r.labels).map(([k, v]) => `@${k} = ${v}`).join(", ")}`] : []), ...cues,
      ...(r.boundsCm ? [`Size: ${size(r.boundsCm)}`, `Stretch: ${percent(r.strainMax!)} at most`] : []),
    ].join("\n");
  }
}

function size(s: Size): string { return `${s.x.toFixed(1)} wide x ${s.y.toFixed(1)} high x ${s.z.toFixed(1)} deep cm`; }
function percent(v: number): string { return `${(v * 100).toFixed(1)}%`; }
function count(n: number, one: string): string { return `${n} ${n === 1 ? one : one.endsWith("ch") ? `${one}es` : `${one}s`}`; }
