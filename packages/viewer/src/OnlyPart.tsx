import type { CompileResult } from "@skein/core";

/** One part by itself, and the row after which it is shown. */
export interface Only { part: string; row?: number }

/** Shows a single part, finished or as it is after a row, to compare with the photos of a pattern. */
export function OnlyPart({ parts, only, onChange }: { parts: NonNullable<CompileResult["ast"]>["parts"]; only: Only | undefined; onChange(only: Only | undefined): void }) {
  const part = parts.find((p) => p.id === only?.part), first = part?.rows[0]?.from ?? 0, last = part?.rows[part.rows.length - 1]?.to ?? 0;
  const row = Math.min(only?.row ?? last, last), go = (n: number) => onChange({ part: part!.id, row: n >= last ? undefined : Math.max(first, n) });
  return (
    <>
      <select aria-label="Parts to show" value={only?.part ?? ""} onChange={(e) => onChange(e.target.value ? { part: e.target.value } : undefined)}>
        <option value="">Whole piece</option>
        {parts.map((p) => <option key={p.id} value={p.id}>{p.id.replace(/_/g, " ")}</option>)}
      </select>
      {part && last > first && (
        <span className="only-row">
          <button type="button" aria-label="One row less" disabled={row <= first} onClick={() => go(row - 1)}>−</button>
          <label>After {part.mode === "rows" ? "row" : "round"} {row}<input type="range" min={first} max={last} value={row} onChange={(e) => go(Number(e.target.value))} /></label>
          <button type="button" aria-label="One row more" disabled={row >= last} onClick={() => go(row + 1)}>+</button>
        </span>
      )}
    </>
  );
}
