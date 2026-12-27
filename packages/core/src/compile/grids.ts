import type { Item, PartAst } from "../parse/ast.js";

/** The line of each colour chart that a row uses, counted from the bottom, and whether it is read from the left. */
export type GridLines = Map<number, Map<string, { line: number; fromLeft: boolean }>>;

/**
 * Every row that uses a chart takes its next line. The first such row of a part sees the picture
 * from the front, and reads from the right, as charts are read. Turned rows read from the left.
 */
export function gridLines(part: PartAst): GridLines {
  const out: GridLines = new Map(), used = new Map<string, number>();
  let index = 0, front: number | undefined;
  for (const row of part.rows) {
    const grids = gridsIn(row.items);
    for (let n = row.from; n <= row.to; n++, index++) {
      if (!grids.size) continue;
      front ??= index;
      const fromLeft = part.mode === "rows" && (index - front) % 2 === 1, lines = new Map<string, { line: number; fromLeft: boolean }>();
      for (const g of grids) { const line = used.get(g) ?? 0; lines.set(g, { line, fromLeft }); used.set(g, line + 1); }
      out.set(n, lines);
    }
  }
  return out;
}

export function gridsIn(items: Item[]): Set<string> {
  return new Set(items.flatMap((i) => (i.type === "repeat" || i.type === "group" ? [...gridsIn(i.items)] : i.type === "stitch" && i.grid !== undefined ? [i.grid] : [])));
}

/** The yarns of one line in the order they are worked. After its top, a chart begins again. */
export function gridYarns(grid: { rows: string[][] }, at: { line: number; fromLeft: boolean }): string[] {
  // A chart whose lines are wrong has none, which is already said where it stands.
  const row = grid.rows[grid.rows.length - 1 - (at.line % grid.rows.length)] ?? [];
  return at.fromLeft ? row : row.slice().reverse();
}
