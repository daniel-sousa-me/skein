import type { PartRef, Ref } from "../parse/ast.js";
import type { Part, Pattern, Stitch } from "../types.js";
import { closest, fail, plural } from "../validate/diagnostics.js";

/** The part instances a name stands for. `ear` means every copy, `ear[1]` just the first. */
export function resolveParts(ref: PartRef, parts: Part[]): Part[] {
  const copies = parts.filter((p) => baseName(p.id) === ref.part);
  if (copies.length === 0) {
    const names = [...new Set(parts.map((p) => baseName(p.id)))];
    const near = closest(ref.part, names);
    fail("E_UNKNOWN_REF", ref.span, `There is no part called "${ref.part}".`, { hint: near ? `Did you mean \`${near}\`?` : `The parts are ${names.join(", ")}.` });
  }
  if (ref.copy === undefined) return copies;
  const indexed = copies[0].id !== ref.part;
  if (!indexed) {
    if (ref.copy === 1) return copies;
    fail("E_UNKNOWN_REF", ref.span, `Part "${ref.part}" is made once, so it has no copy ${ref.copy}.`, { hint: `Write \`${ref.part}\`, or declare the part with \`x${ref.copy}\`.` });
  }
  const one = copies.find((p) => p.id === `${ref.part}[${ref.copy}]`);
  if (!one) fail("E_UNKNOWN_REF", ref.span, `Part "${ref.part}" is made ${copies.length} times, so it has no copy ${ref.copy}.`, { hint: `Use a number from 1 to ${copies.length}.` });
  return [one!];
}

/** Stitch ids of a reference, in work order. Throws a diagnostic when it does not resolve. */
export function resolveRef(ref: Ref, parts: Part[], stitches: Stitch[], unknownRows?: (part: string, row: number) => boolean): number[] {
  const found = resolveParts(ref, parts);
  if (found.length > 1) fail("E_UNKNOWN_REF", ref.span, `Part "${ref.part}" is made ${found.length} times, so the reference must say which one.`, { hint: `Write \`${ref.part}[1]\` or \`${ref.part}[2]\`.` });
  const part = found[0];
  if (ref.label !== undefined) {
    if (Object.hasOwn(part.labels, ref.label)) return [part.labels[ref.label]];
    const names = Object.keys(part.labels);
    const near = closest(ref.label, names);
    return fail("E_UNKNOWN_REF", ref.span, `Part "${part.id}" has no label @${ref.label}.`, { hint: near ? `Did you mean \`${near}\`?` : names.length ? `Its labels are ${names.join(", ")}.` : `Add \`@${ref.label}\` after a stitch, or use a position such as \`${part.id}.R1[1]\`.` });
  }
  const row = part.rows.find((r) => r.number === ref.row);
  if (!row) {
    const first = part.rows[0]?.number, last = part.rows[part.rows.length - 1]?.number;
    return fail("E_UNKNOWN_REF", ref.span, `Part "${part.id}" has no row ${ref.row}.`, { hint: part.rows.length ? `Its rows are R${first} to R${last}.` : "The part has no rows yet." });
  }
  const counted = row.stitches.filter((id) => stitches[id].counted);
  if (!counted.length) fail("E_UNKNOWN_REF", ref.span, `Row ${row.number} of "${part.id}" makes no stitches of its own.`, { hint: "Name another row." });
  if (ref.first === undefined) return counted;
  if (unknownRows?.(part.id, row.number)) return counted.slice(0, 1);
  const last = ref.last!;
  if (ref.first < 1 || last < ref.first || last > counted.length)
    fail("E_UNKNOWN_REF", ref.span, last < ref.first ? `The range ${ref.first}..${last} runs backwards.` : `Row ${row.number} of "${part.id}" has ${plural(counted.length, "stitch")}, so there is no stitch ${ref.first < 1 ? ref.first : last}.`,
      { expected: counted.length, actual: last, hint: `Use numbers from 1 to ${counted.length}.` });
  return counted.slice(ref.first - 1, last);
}

export function baseName(id: string): string {
  const i = id.indexOf("[");
  return i < 0 ? id : id.slice(0, i);
}

/** The positional reference of a stitch, such as `ear[1].R1[1]`. */
export function refOf(pattern: Pattern, id: number): string {
  const s = pattern.stitches[id];
  return s.counted ? `${s.part}.R${s.row}[${s.indexInRow}]` : `${s.part}.R${s.row} (${s.kind})`;
}
