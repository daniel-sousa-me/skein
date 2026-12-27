import { chooseInput, chooseSize, refOf, type Pattern } from "@skein/core";

/** How a cue names a stitch: by its label if it has one, because labels survive edits. */
export function cueRef(pattern: Pattern, stitch: number): string {
  const s = pattern.stitches[stitch];
  const labels = pattern.parts.find((p) => p.id === s.part)!.labels;
  const label = Object.keys(labels).find((k) => labels[k] === stitch);
  return label ? `${s.part}.${label}` : refOf(pattern, stitch);
}

export function pinLine(pattern: Pattern, stitch: number, atMm: readonly number[]): string {
  const [x, y, z] = atMm.map((mm) => `${Math.round(mm * 10) / 100 + 0}cm`);
  return `pin ${cueRef(pattern, stitch)} at ${x} ${y} ${z}`;
}

/** Where a new `pin` goes, as a text edit. It replaces an earlier pin on the same stitch. */
export function pinEdit(source: string, pattern: Pattern, stitch: number, atMm: readonly number[]): { from: number; to: number; insert: string } {
  const pin = pinLine(pattern, stitch, atMm);
  const lines = source.split("\n");
  const start = (n: number) => lines.slice(0, n).reduce((sum, l) => sum + l.length + 1, 0);
  const old = pattern.cues.find((c) => c.type === "pin" && c.stitch === stitch);
  if (old) {
    const text = lines[old.line - 1], indent = /^\s*/.exec(text)![0];
    return { from: start(old.line - 1) + indent.length, to: start(old.line - 1) + text.length, insert: pin };
  }
  let last = lines.length - 1;
  while (last > 0 && !lines[last].trim()) last--;
  const end = start(last) + lines[last].length;
  const shape = lines.findIndex((l) => /^\s*shape\s*:/.test(l));
  if (shape < 0) return { from: end, to: source.length, insert: `\n\nshape:\n  ${pin}\n` };
  const indent = last > shape ? /^\s*/.exec(lines[last])![0] : "  ";
  return { from: end, to: source.length, insert: `\n${indent}${pin}\n` };
}

/** Choosing a size, as a text edit of the one line that says so. */
export function sizeEdit(source: string, size: string): { from: number; to: number; insert: string } {
  return lineEdit(source, chooseSize(source, size));
}

/** Choosing a number for an input, the same way. Without a value it goes back to the one the pattern begins with. */
export function inputEdit(source: string, name: string, value: number | undefined): { from: number; to: number; insert: string } {
  return lineEdit(source, chooseInput(source, name, value));
}

function lineEdit(source: string, changed: string): { from: number; to: number; insert: string } {
  const before = source.split("\n"), after = changed.split("\n"), n = Math.max(0, before.findIndex((l, i) => l !== after[i]));
  const from = before.slice(0, n).reduce((sum, l) => sum + l.length + 1, 0);
  return { from, to: from + before[n].length, insert: after[n] };
}

/** Stitches that a source line is about: those it makes, or those its cue touches. */
export function stitchesOfLine(pattern: Pattern, line: number): number[] {
  const made = pattern.stitches.filter((s) => s.span.line === line && s.kind !== "ring" && s.kind !== "cinch").map((s) => s.id);
  if (made.length) return made;
  return pattern.cues.filter((c) => c.line === line).flatMap((c) => {
    switch (c.type) {
      case "sew": return [...c.edge, ...c.target];
      case "tie": return [c.a, c.b];
      case "pin": case "eye": case "bead": case "glue": return [c.stitch];
      case "embroider": return c.stitches;
      case "up": return [...c.from, ...c.to];
      case "view": return [];
      default: return pattern.stitches.filter((s) => c.parts.includes(s.part)).map((s) => s.id);
    }
  });
}

type Edit = { from: number; to: number; insert: string };
/** Changes the first place that fits, on one line of the file. */
function editLine(source: string, line: number, at: RegExp, insert: string): Edit | undefined {
  const lines = source.split("\n"), text = lines[line - 1], m = text === undefined ? null : at.exec(text);
  if (!m) return undefined;
  const from = lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0) + m.index;
  return { from, to: from + m[0].length, insert };
}
const lineOf = (source: string, word: string) => source.split("\n").findIndex((l) => new RegExp(`^\\s*${word}\\b`).test(l)) + 1;

export function colorEdit(source: string, line: number, hex: string): Edit | undefined { return editLine(source, line, /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i, hex); }
export function gaugeEdit(source: string, stitches: number, rows: number, cm: number): Edit | undefined { return editLine(source, lineOf(source, "gauge"), /gauge\b[^#]*?(?=\s*(?:#|$))/, `gauge ${stitches} sc x ${rows} rows = ${cm}cm`); }
export function hookEdit(source: string, mm: number): Edit | undefined { return editLine(source, lineOf(source, "hook"), /hook\b[^#]*?(?=\s*(?:#|$))/, `hook ${mm}mm`); }
/** What one ball weighs, and how long its yarn is. */
export function ballEdit(source: string, line: number, g: number, m: number): Edit | undefined {
  return editLine(source, line, /(?<=#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f]))(?:\s*,[^#]*?(?=\s*(?:#|$)))?/i, `, ${g}g = ${m}m`);
}
