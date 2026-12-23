import type { CompileResult, Look } from "@skein/core";
import type { Paint } from "./Scene.js";
import { change, useSettings } from "./store.js";
import { Menu, Segmented } from "./ui.js";

/** One part by itself, and the row after which it is shown. */
export interface Only { part: string; row?: number }

const PAINTS: Record<Paint, [label: string, detail: string]> = {
  yarn: ["Yarn", "As it will look."],
  stitch: ["Kinds of stitch", "A colour for each, with how many there are."],
  strain: ["Stretch", "Red where the yarn is pulled tight."],
};

const LOOKS: Record<Look, string> = { yarn: "As the finished piece will look.", clear: "One plain bar for each stitch, easy to count.", symbols: "A sign for each stitch, as in crochet charts." };

interface Props { making: boolean; parts: NonNullable<CompileResult["ast"]>["parts"] | undefined; paint: Paint; only: string | undefined; photo: boolean; onPaint(p: Paint): void; onOnly(o: Only | undefined): void; onPhoto(): void; onRemovePhoto(): void }

/** Ways to look at the model, each with a line that says what it is for. */
export function ViewMenu({ making, parts, paint, only, photo, onPaint, onOnly, onPhoto, onRemovePhoto }: Props) {
  const settings = useSettings(), look = making ? settings.makeLook : settings.look;
  return (
    <Menu label="View options" icon="eye" text="View">{(close) => <div className="view-menu">
      <div><b>Look</b><Segmented label="Look" value={look} onChange={(v) => change(making ? { makeLook: v } : { look: v })} options={[{ value: "yarn", label: "Yarn" }, { value: "clear", label: "Clear" }, { value: "symbols", label: "Symbols" }]} />
        <small>{LOOKS[look]}</small></div>
      {!making && <div><b>Colours</b>{(Object.keys(PAINTS) as Paint[]).map((p) => <button key={p} type="button" className="menu-item" aria-pressed={paint === p} onClick={() => onPaint(p)}><b>{PAINTS[p][0]}</b><small>{PAINTS[p][1]}</small></button>)}</div>}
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
