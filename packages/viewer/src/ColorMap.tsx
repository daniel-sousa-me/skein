import { yarnColor, type Pattern } from "@skein/core";

/** Cells to the sides of the stitch in hand, and rows below it. */
const SIDE = 15, BELOW = 6;

/**
 * The colours around the stitch in hand, one square for each stitch, for rows that change colour.
 * It lies as the work does: the hook moves from right to left, and the finished rows are below.
 */
export function ColorMap({ pattern, made, now }: { pattern: Pattern; made: number[]; now: number[] }) {
  const { stitches } = pattern, id = made[0];
  if (id === undefined) return null;
  const part = pattern.parts.find((p) => p.id === stitches[id].part)!, at = part.rows.findIndex((r) => r.stitches.includes(id));
  const cells = (i: number) => part.rows[i].stitches.filter((q) => stitches[q].counted), row = cells(at), n = row.length;
  if (at < 0 || new Set(row.map((q) => stitches[q].context)).size < 2) return null;
  const lines = [row];
  // Rows of another length do not line up with this one.
  for (let i = at - 1; i >= 0 && lines.length <= BELOW && cells(i).length === n; i--) lines.push(part.rows[i].direction === part.rows[at].direction ? cells(i) : cells(i).reverse());
  const all = row.map((_, i) => i), next = row.findIndex((q) => now.includes(q)), here = next < 0 ? n - 1 : next;
  const from = n <= 2 * SIDE + 1 ? 0 : Math.max(0, Math.min(n - 2 * SIDE - 1, here - SIDE)), shown = all.slice(from, from + 2 * SIDE + 1), wide = shown.length;
  const color = (q: number) => `rgb(${yarnColor(pattern, q).join()})`;
  return (
    <svg className="colors" viewBox={`-0.2 -0.2 ${wide + 0.4} ${lines.length + 0.4}`} role="img" aria-label="Colours of this row and the ones below it">
      {lines.flatMap((line, y) => shown.map((i, k) => {
        // Stitches still to make are smaller.
        const s = y === 0 && next >= 0 && i >= next ? 0.62 : 0.96;
        return <rect key={line[i]} x={wide - 1 - k + (1 - s) / 2} y={y + (1 - s) / 2} width={s} height={s} rx="0.14" fill={color(line[i])} />;
      }))}
      {next >= 0 && <rect x={wide - 1 - (next - from)} y="0" width="1" height="1" rx="0.2" className="colors-now" />}
    </svg>
  );
}
