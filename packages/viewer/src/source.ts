import { chooseSize, refOf, type Pattern } from "@skein/core";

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
  const before = source.split("\n"), after = chooseSize(source, size).split("\n"), n = Math.max(0, before.findIndex((l, i) => l !== after[i]));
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
