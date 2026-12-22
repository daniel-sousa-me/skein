import type { CompileResult } from "@skein/core";
import type { Paint } from "./Scene.js";
import { change, useSettings } from "./store.js";
import { Menu, Segmented } from "./ui.js";

/** One part by itself, and the row after which it is shown. */
export interface Only { part: string; row?: number }

const PAINTS: Record<Paint, [label: string, detail: string]> = {
  yarn: ["Yarn", "The colours of the yarn."],
  stitch: ["Kinds", "A colour for each kind of stitch, with how many there are."],
  strain: ["Stretch", "Red where the yarn is pulled tight. A lot of red means that a count or a seam may be off."],
};

interface Props { making: boolean; parts: NonNullable<CompileResult["ast"]>["parts"] | undefined; paint: Paint; only: string | undefined; photo: boolean; onPaint(p: Paint): void; onOnly(o: Only | undefined): void; onPhoto(): void; onRemovePhoto(): void }

/** Ways to look at the model, each with a line that says what it is for. */
export function ViewMenu({ making, parts, paint, only, photo, onPaint, onOnly, onPhoto, onRemovePhoto }: Props) {
  const { soft } = useSettings();
  return (
    <Menu label="View options" icon="eye" text="View">{(close) => <div className="view-menu">
      <div><b>Look</b><Segmented label="Look" value={soft ? "soft" : "clear"} onChange={(v) => change({ soft: v === "soft" })} options={[{ value: "soft", label: "Real yarn" }, { value: "clear", label: "Symbols" }]} />
        <small>{soft ? "As the finished piece will look." : "A sign for each stitch, as in crochet charts."}</small></div>
      {!making && <div><b>Colours</b><Segmented label="Colours" value={paint} onChange={onPaint} options={(Object.keys(PAINTS) as Paint[]).map((p) => ({ value: p, label: PAINTS[p][0] }))} /><small>{PAINTS[paint][1]}</small></div>}
      {!making && parts && <div><b>Show</b><select aria-label="Parts to show" value={only ?? ""} onChange={(e) => onOnly(e.target.value ? { part: e.target.value } : undefined)}>
        <option value="">Whole piece</option>
        {parts.map((p) => <option key={p.id} value={p.id}>Only the {p.id.replace(/_/g, " ")}</option>)}
      </select><small>One part by itself. A slider then takes it back to any row.</small></div>}
      <div><b>Photo</b>{photo ? <button type="button" onClick={() => { close(); onRemovePhoto(); }}>Remove photo</button> : <button type="button" onClick={() => { close(); onPhoto(); }}>Add a photo</button>}<small>Keep a photo of the original beside the model. It stays in this browser.</small></div>
    </div>}</Menu>
  );
}

/** Steps through the rows of the part that is shown by itself. */
export function RowSlider({ part, only, onChange }: { part: NonNullable<CompileResult["ast"]>["parts"][number]; only: Only; onChange(only: Only | undefined): void }) {
  const first = part.rows[0]?.from ?? 0, last = part.rows[part.rows.length - 1]?.to ?? 0, row = Math.min(only.row ?? last, last);
  const go = (n: number) => onChange({ part: part.id, row: n >= last ? undefined : Math.max(first, n) });
  return (
    <span className="only-row">
      <b>{part.id.replace(/_/g, " ")}</b>
      {last > first && <>
        <button type="button" aria-label="One row less" disabled={row <= first} onClick={() => go(row - 1)}>−</button>
        <label>After {part.mode === "rows" ? "row" : "round"} {row}<input type="range" min={first} max={last} value={row} onChange={(e) => go(Number(e.target.value))} /></label>
        <button type="button" aria-label="One row more" disabled={row >= last} onClick={() => go(row + 1)}>+</button>
      </>}
      <button type="button" onClick={() => onChange(undefined)}>Show all</button>
    </span>
  );
}
