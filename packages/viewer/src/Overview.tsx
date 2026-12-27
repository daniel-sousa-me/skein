import { Icon } from "./ui.js";
import { colorName, CREDIT_FIELDS, creditsOf, extras, guide, techniques, valueText, yarnNeeds, type CompileResult, type InputAst, type WorkStep } from "@skein/core";
import { useEffect, useMemo, useRef, useState, useId } from "react";
import type { Frame } from "./protocol.js";
import { duration, readTime, stepName } from "./progress.js";
import { piecesOf } from "./score.js";
import { Credit } from "./Credit.js";
import { Pieces } from "./Make.js";
import { ballEdit, colorEdit, gaugeEdit, hookEdit, inputEdit, sizeEdit } from "./source.js";
import { about, change, day, useSettings, type Notes, type Saved } from "./store.js";

/** The number and name that yarn labels have for a thickness. */
const WEIGHTS: Record<string, string> = { lace: "very fine, 0 on the label", fingering: "fine, 1 on the label", sock: "fine, 1 on the label", sport: "fine, 2 on the label", dk: "light, 3 on the label", "light worsted": "light, 3 on the label", worsted: "medium, 4 on the label", aran: "medium, 4 on the label", bulky: "thick, 5 on the label", chunky: "thick, 5 on the label", "super bulky": "very thick, 6 on the label", jumbo: "extra thick, 7 on the label" };
const HOOKS: Record<number, string> = { 2.25: "B", 2.75: "C", 3.25: "D", 3.5: "E", 3.75: "F", 4: "G", 4.5: "7", 5: "H", 5.5: "I", 6: "J", 6.5: "K", 8: "L", 9: "M", 10: "N" };

type Edit = { from: number; to: number; insert: string } | undefined;
interface Props {
  id: string; source: string; result: CompileResult; size: Frame["result"] | undefined;
  /** The file has no errors, so that it can be changed from here. */
  sound: boolean; share: number; where: string | undefined; notes: Notes;
  /** Something was changed since the pattern was added, and more than the size and the numbers it is made with. */
  changed: boolean; adapted: boolean; /** The pattern is their own. */ mine: boolean; steps: WorkStep[];
  /** This one as the library keeps it, and all that were made of the same pattern. */
  saved: Saved | undefined; projects: Saved[]; onAnother(): void; onOpen(s: Saved): void; onLabel(label: string): void;
  /** The step in hand, or -1 before the first stitch. */
  at: number;
  /** The piece that the model shows by itself. */
  only: string | undefined; onOnly(o: { part: string } | undefined): void;
  onOriginal(): void; onJump(step: number): void;
  onEdit(edit: Edit): void; onMake(): void; onRestart(): void; onGuide(id: string): void; onNote(step: string, text: string): void;
}

/** What it is, what it takes, and where the work stands. */
export function Overview({ id, source, result, size, sound, share, where, notes, changed, adapted, mine, saved, projects, onAnother, onOpen, onLabel, steps, at, only, onOnly, onOriginal, onJump, onEdit, onMake, onRestart, onGuide, onNote }: Props) {
  const { terms, full } = useSettings(), pattern = result.pattern!, ast = result.ast!, lang = terms === "pt" ? "pt" : "en";
  const pieces = useMemo(() => piecesOf(pattern, steps, at), [pattern, steps, at]), base = (part: string) => part.replace(/\[\d+\]$/, "");
  const needs = new Map(yarnNeeds(pattern).map((n) => [n.yarn, n])), stitches = pattern.stitches.filter((s) => s.counted).length;
  const text = about(source), cm = size?.measurements.boundsCm, spent = readTime(id), finished = share >= 1;
  const sides = cm && [cm.x, cm.y, cm.z], thick = sides?.filter((n) => n >= 0.5), flat = thick?.length === 2, shown = flat ? thick : sides;
  const per = (by: number) => shown!.map((n) => (n / by).toFixed(1)).join(" × ");
  const embroidered = new Set(pattern.cues.flatMap((c) => (c.type === "embroider" ? [c.yarn] : [])));
  const hue = (color: string) => colorName(color, terms === "pt" ? "uk" : terms);
  /** What the pattern calls a yarn, if that says more than its colour. */
  const called = (yarn: string, color: string) => (yarn === "main" || hue(color).replace("gray", "grey") === yarn.replace(/_/g, " ").replace("gray", "grey") ? "" : `“${yarn.replace(/_/g, " ")}” in the pattern, `);
  const [label, setLabel] = useState(saved?.label ?? "");
  const others = Object.entries(ast.meta).filter(([k]) => !(CREDIT_FIELDS as readonly string[]).includes(k));
  const go = finished ? "Look at the steps" : share > 0 ? "Continue" : "Start making";
  // Before the first stitch they stand at the top. Once the work has begun they are with the size, out of the way.
  const ahead = share === 0 && ast.inputs.length > 0;
  const sized = <p className="size" role="status">{shown ? <><b>{per(1)} cm</b> <span>({per(2.54)} in){flat ? ", flat" : ""}</span>{!flat && <small>wide × high × deep</small>}</> : "Working it out…"}</p>;
  const measures = ast.inputs.map((i) => <Measure key={i.id} input={i} disabled={!sound} onSet={(v) => onEdit(inputEdit(source, i.id, v))} />);
  return (
    <div className="overview">
      <h1>{pattern.name}</h1>
      <Credit credits={creditsOf(ast.meta)} changed={adapted && !mine} />
      {text && <p className="about">{text}</p>}
      <p className="facts"><span>{stitches.toLocaleString("en")} stitches</span>{ast.parts.length > 1 && <span>{ast.parts.length} pieces</span>}</p>
      {ahead && <section className="measures" aria-label="Your measurements">
        <h2>Your measurements</h2>
        {measures}
        {sized}
      </section>}
      <div className="start">
        <button type="button" className="primary" aria-label={go} title={go} onClick={onMake}><Icon name="right" /></button>
        {share > 0 && <div><small>{finished ? `Finished${saved?.finished ? ` on ${day(saved.finished)}` : ""}` : `${where}, ${Math.floor(share * 100)}% done`}{saved?.started && `, started on ${day(saved.started)}`}{spent >= 60e3 && `, ${duration(spent)} so far`}</small></div>}
        {share > 0 && <p className="choices"><button type="button" className="link" onClick={onRestart}>Start again</button>{saved && <button type="button" className="link" onClick={onAnother}>Make another</button>}</p>}
      </div>
      {saved && projects.length > 1 && <div className="projects">
        <h2>Made from this pattern</h2>
        <ul>{projects.map((p, i) => <li key={p.id}><button type="button" aria-current={p.id === saved.id || undefined} disabled={p.id === saved.id} onClick={() => onOpen(p)}><b>{(p.id === saved.id ? label : p.label) || `Number ${projects.length - i}`}</b><small>{state(p)}</small></button></li>)}</ul>
        <label className="field">This one is called<input value={label} placeholder="For Ana, the blue one" onChange={(e) => { setLabel(e.target.value); onLabel(e.target.value.trim()); }} /></label>
      </div>}

      <h2>What you need</h2>
      <p className="soft-text">Tap a colour to change it.{changed && <> <button type="button" className="link" onClick={onOriginal}>Undo all changes</button></>}</p>
      <ul className="needs">
        {ast.yarns.map((y) => {
          const n = needs.get(y.id), { weight, color, ball } = y.yarn;
          return (
            <li key={y.id}>
              <ColorPicker color={color} label={`Colour of ${y.id === "main" ? "the yarn" : y.id.replace(/_/g, " ")}`} disabled={!sound} onPick={(hex) => onEdit(colorEdit(source, y.span.line, hex))} />
              <span><b>Yarn: {hue(color)}</b>
                <small>{called(y.id, color)}<button type="button" className="link" onClick={() => onGuide("weight")}>{weight}</button>{WEIGHTS[weight.toLowerCase()] && ` (${WEIGHTS[weight.toLowerCase()]})`}{n ? `, about ${n.metres} m or ${Math.round(n.metres * 1.0936)} yards` : embroidered.has(y.id) ? ", a little to embroider with" : ""}{n?.grams !== undefined && `: ${n.grams} g, or ${n.balls} ${n.balls === 1 ? "ball" : "balls"} of ${ball!.g} g`}</small></span>
            </li>
          );
        })}
        <li><span><b>Crochet hook, {ast.hookMm} mm</b>{HOOKS[ast.hookMm] && <small>US size {HOOKS[ast.hookMm]}</small>}</span></li>
        <li><span lang={lang}>{extras(result, { terms, full }).map((e) => <span key={e} className="extra">{e}</span>)}</span></li>
      </ul>

      <h2>Finished size</h2>
      {ast.sizes && <label className="field">Size to make<select value={ast.size} disabled={!sound} onChange={(e) => onEdit(sizeEdit(source, e.target.value))}>{ast.sizes.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>}
      {!ahead && measures}
      {!ahead && sized}
      <details className="own">
        <summary>Use your own yarn, hook or gauge</summary>
        <p className="soft-text">Make a small square in {guide("sc", terms).title.toLowerCase()} and count. The size and the amount of yarn follow. <button type="button" className="link" onClick={() => onGuide("gauge")}>How to measure</button></p>
        <Gauge key={`${ast.gauge.stitches} ${ast.gauge.rows} ${ast.gauge.cm} ${ast.hookMm}`} gauge={ast.gauge} hook={ast.hookMm} disabled={!sound} onGauge={(s, r) => onEdit(gaugeEdit(source, s, r, ast.gauge.cm))} onHook={(mm) => onEdit(hookEdit(source, mm))} />
        {ast.yarns.filter((y) => needs.has(y.id)).map((y) => <Ball key={`${y.id} ${y.yarn.ball?.g} ${y.yarn.ball?.m}`} name={ast.yarns.length > 1 ? y.id.replace(/_/g, " ") : undefined} ball={y.yarn.ball} disabled={!sound} onBall={(g, m) => onEdit(ballEdit(source, y.span.line, g, m))} />)}
      </details>
      {!sound && <p className="soft-text">The pattern file has an error, so it can only be changed there.</p>}

      {pieces.length > 0 && <><h2>{pieces.length > 1 ? "The pieces" : "The piece"}</h2>
      <p className="soft-text">A bar for each row, as wide as its stitches.{pieces.length > 1 && " Tap a piece to see it by itself."}</p>
      <Pieces pieces={pieces} chosen={pieces.length > 1 ? only : undefined} onPick={(p) => pieces.length > 1 && onOnly(only === base(p.part) ? undefined : { part: base(p.part) })} /></>}

      <h2>What you will do</h2>
      <p className="soft-text">Tap one to see how it goes, or see <button type="button" className="link" onClick={() => onGuide("all")}>how to crochet</button> from the start.</p>
      <div className="chips" lang={lang}>{techniques(pattern).map((t) => <button key={t} type="button" onClick={() => onGuide(t)}>{guide(t, terms).title}</button>)}</div>
      <label className="field">Names of stitches<select value={terms} onChange={(e) => change({ terms: e.target.value as typeof terms })}><option value="us">as in the US</option><option value="uk">as in the UK</option><option value="pt">em português</option></select></label>

      <h2>Your notes</h2>
      <textarea aria-label="Notes about this pattern" rows={3} value={notes[""] ?? ""} placeholder="Yarn you chose, changes you made, who it is for" onChange={(e) => onNote("", e.target.value)} />
      {steps.some((s) => notes[s.id]) && <ul className="round-notes">{steps.map((s, i) => notes[s.id] && <li key={s.id}><button type="button" onClick={() => onJump(i)}><b>{s.heading}, {stepName(pattern, s).toLowerCase()}</b> {notes[s.id]}</button></li>)}</ul>}
      {others.length > 0 && <><h2>About the pattern</h2><dl>{others.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{/^https:\/\/\S+$/.test(v) ? <a href={v} target="_blank" rel="noreferrer">{v.replace(/^https:\/\/(www\.)?/, "")}</a> : v}</dd></div>)}</dl></>}
    </div>
  );
}

/** How far one making of a pattern is. */
export function state(p: Saved): string {
  return p.finished ? `Finished on ${day(p.finished)}` : !p.share ? "Not started" : `${Math.floor(p.share * 100)}% done${p.started ? `, started on ${day(p.started)}` : ""}`;
}

/** Follows the hand at once, and changes the pattern when it rests. */
function ColorPicker({ color, label, disabled, onPick }: { color: string; label: string; disabled: boolean; onPick(hex: string): void }) {
  const long = color.length === 4 ? color.replace(/[^#]/g, "$&$&") : color, [now, setNow] = useState(long), pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => setNow(long), [long]);
  useEffect(() => { if (now === long) return; const t = setTimeout(() => pick.current(now), 250); return () => clearTimeout(t); }, [now, long]);
  return <input type="color" aria-label={label} title={label} value={now} disabled={disabled} onChange={(e) => setNow(e.target.value)} />;
}

/** A number of the pattern that whoever makes it chooses. It follows the hand at once, and changes the pattern when it rests. */
export function Measure({ input, disabled, onSet }: { input: InputAst; disabled: boolean; onSet(v: number | undefined): void }) {
  const { id, label, unit, value, initial, min, max, step } = input, name = label ?? id.replace(/_/g, " "), [now, setNow] = useState(value), set = useRef(onSet), field = useId();
  set.current = onSet;
  useEffect(() => setNow(value), [value]);
  useEffect(() => { if (now === value) return; const t = setTimeout(() => set.current(now), 300); return () => clearTimeout(t); }, [now, value]);
  if (!unit && min === 0 && max === 1) return <label className="field"><input type="checkbox" checked={value === 1} disabled={disabled} onChange={(e) => onSet(e.target.checked ? 1 : 0)} />{name}</label>;
  const back = `Back to ${valueText(initial, unit)}`;
  return (
    <div className="measure">
      <label htmlFor={field}>{name}</label>
      <input type="range" aria-label={`${name}, by hand`} min={min} max={max} step={step} value={now} disabled={disabled} onChange={(e) => setNow(Number(e.target.value))} />
      <Num id={field} key={now} value={now} step={step} ok={(v) => v >= min && v <= max && (!!unit || Number.isInteger(v))} disabled={disabled} onSet={onSet} />
      {unit && <span>{unit}</span>}
      {value !== initial && <button type="button" aria-label={back} title={back} disabled={disabled} onClick={() => onSet(undefined)}><Icon name="undo" /></button>}
    </div>
  );
}

function Gauge({ gauge, hook, disabled, onGauge, onHook }: { gauge: { stitches: number; rows: number; cm: number }; hook: number; disabled: boolean; onGauge(stitches: number, rows: number): void; onHook(mm: number): void }) {
  const whole = (v: number) => Number.isInteger(v) && v > 0 && v <= 200;
  return (
    <div className="fields">
      <Num label={`Stitches in ${gauge.cm} cm`} value={gauge.stitches} step={1} ok={whole} disabled={disabled} onSet={(v) => onGauge(v, gauge.rows)} />
      <Num label={`Rows in ${gauge.cm} cm`} value={gauge.rows} step={1} ok={whole} disabled={disabled} onSet={(v) => onGauge(gauge.stitches, v)} />
      <Num label="Hook in mm" value={hook} step={0.25} ok={(v) => v >= 0.5 && v <= 30} disabled={disabled} onSet={onHook} />
    </div>
  );
}
function Ball({ name, ball, disabled, onBall }: { name: string | undefined; ball: { g: number; m: number } | undefined; disabled: boolean; onBall(g: number, m: number): void }) {
  const [g, setG] = useState(ball?.g), [m, setM] = useState(ball?.m), ok = (v: number) => v > 0 && v <= 5000;
  const set = (a: number | undefined, b: number | undefined) => { setG(a); setM(b); if (a && b) onBall(a, b); };
  return (
    <div className="fields">
      <Num label={`One ball${name ? ` of ${name}` : ""} in g`} value={g} step={1} ok={ok} disabled={disabled} onSet={(v) => set(v, m)} />
      <Num label="and in m" value={m} step={1} ok={ok} disabled={disabled} onSet={(v) => set(g, v)} />
    </div>
  );
}
function Num({ id, label, value, step, ok, disabled, onSet }: { id?: string; label?: string; value: number | undefined; step: number; ok(v: number): boolean; disabled: boolean; onSet(v: number): void }) {
  const [text, setText] = useState(value === undefined ? "" : String(value)), set = () => { const v = Number(text.replace(",", ".")); if (text && ok(v)) { if (v !== value) onSet(v); } else setText(value === undefined ? "" : String(value)); };
  const field = <input id={id} type="number" inputMode="decimal" min="0" step={step} value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} onBlur={set} onKeyDown={(e) => { if (e.key === "Enter") set(); }} />;
  return label === undefined ? field : <label>{label}{field}</label>;
}
