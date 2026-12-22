import { compile, EXAMPLES, excerpt, exportPage, EXTENSION, missingText, otherSizes, refOf, salvage, TITLE, workSteps, type CompileResult, type Terms } from "@skein/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Follow, readPlace, writePlace, type Place } from "./Follow.js";
import { Editor, type EditorHandle } from "./Editor.js";
import { Engine } from "./engine.js";
import { writeDraft, type Start } from "./initial.js";
import { Legend } from "./Legend.js";
import { OnlyPart, type Only } from "./OnlyPart.js";
import { Photo, usePhoto } from "./Photo.js";
import type { Frame } from "./protocol.js";
import { Scene, type Paint, type Pull, type Tool } from "./Scene.js";
import { shareUrl } from "./share.js";
import { cueRef, pinEdit, sizeEdit, stitchesOfLine } from "./source.js";
import { Sync, type SyncStatus } from "./sync.js";
import { Segmented } from "./ui.js";
import { Written } from "./Written.js";

type Tab = "pattern" | "model" | "written";
const NONE: ReadonlySet<number> = new Set();

export function App({ source: initial, syncKey, notice: firstNotice }: Start) {
  const [source, setSource] = useState(initial);
  const [tab, setTab] = useState<Tab>("model");
  const [drawer, setDrawer] = useState(false);
  const [tool, setTool] = useState<Tool>("turn");
  const [paint, setPaint] = useState<Paint>("yarn"), strain = paint === "strain";
  const [soft, setSoft] = useState(false);
  const [only, setOnly] = useState<Only>();
  const [terms, setTerms] = useState<Terms>("us");
  const [place, setPlace] = useState<Place>();
  const [following, setFollowing] = useState(false);
  const [line, setLine] = useState<number>();
  const [picked, setPicked] = useState<number>();
  const [pull, setPull] = useState<Pull>();
  const [fit, setFit] = useState(0);
  const [result, setResult] = useState<Frame["result"]>();
  const [notice, setNotice] = useState(firstNotice);
  const [status, setStatus] = useState<SyncStatus>("connecting");
  const [fileName, setFileName] = useState<string>();
  const editor = useRef<EditorHandle>(null);
  const engine = useMemo(() => new Engine(), []);
  const sync = useRef<Sync>(undefined);

  const compiled = useMemo(() => compile(source), [source]);
  const elsewhere = useMemo(() => otherSizes(source, compiled), [source, compiled]);
  // While the source has errors, the last pattern without errors stays on screen. A file that was
  // opened with errors shows what comes before them.
  const lastGood = useRef<CompileResult>(undefined);
  if (compiled.ok) lastGood.current = compiled;
  const sound = useMemo(() => salvage(compiled), [compiled]);
  const partial = lastGood.current ? undefined : sound;
  const shown = lastGood.current ?? partial?.result;
  const whole = compiled.ok ? compiled : partial?.result;
  /** One part by itself, if it is still in the pattern. */
  const of = useMemo(() => {
    const part = only && whole?.ast?.parts.find((p) => p.id === only.part), last = part?.rows[part.rows.length - 1]?.to;
    return part && last !== undefined ? (only.row === undefined || only.row >= last ? part.id : `${part.id}.R${Math.max(part.rows[0].from, only.row)}`) : undefined;
  }, [only, whole]);
  const current = useMemo(() => (of !== undefined && whole ? excerpt(whole, of) : whole), [of, whole]);
  const diagnostics = useMemo(() => (current && result ? [...compiled.diagnostics, ...elsewhere, ...result.diagnostics] : [...compiled.diagnostics, ...elsewhere]), [compiled, elsewhere, current, result]);

  useEffect(() => {
    engine.onResult = setResult;
    return () => { engine.onResult = undefined; };
  }, [engine]);

  // A solve starts shortly after the last keystroke, and a new one replaces it.
  useEffect(() => {
    if (!current?.pattern) return;
    const pattern = current.pattern;
    const t = setTimeout(() => { setPull(undefined); setPicked(undefined); setResult(undefined); engine.load(source, pattern, of); }, engine.pattern ? 180 : 0);
    return () => clearTimeout(t);
  }, [current, source, of, engine]);

  useEffect(() => {
    if (!syncKey) return;
    const s = (sync.current = new Sync(syncKey, {
      onStatus: setStatus,
      onSource(text, name, conflict) {
        setFileName(name);
        lastGood.current = undefined;
        editor.current!.replaceAll(text);
        if (conflict) setNotice("The file changed on disk at the same moment, so that version is shown. Undo brings your edit back.");
      },
    }));
    return () => s.dispose();
  }, [syncKey]);

  const changed = useCallback((text: string, byHand: boolean) => {
    setSource(text);
    if (!byHand) return;
    if (sync.current) sync.current.edit(text); else writeDraft(text);
  }, []);

  const steps = useMemo(() => (following && shown ? workSteps(shown, { terms }) : []), [following, shown, terms]);
  const at = Math.max(0, steps.findIndex((s) => s.id === place?.step)), step = steps[at];
  const name = shown?.pattern?.name;
  const photo = usePhoto(name, setNotice);
  const done = Math.min(place?.done ?? 0, step?.moves.length ?? 0);
  const go = useCallback((i: number, moves = 0) => { const p = { step: steps[i].id, done: moves }; setPlace(p); if (name !== undefined) writePlace(name, p); }, [steps, name]);
  const follow = () => {
    setPull(undefined); setPicked(undefined); setLine(undefined); setTool("turn"); setPaint("yarn"); setOnly(undefined); engine.release();
    setPlace(readPlace(name!)); setFollowing(true); setTab("model");
  };
  /** What is on the hook now, and which finishing touches are already there. */
  const progress = useMemo(() => {
    if (!step || !shown?.pattern) return undefined;
    const lines = new Set(steps.slice(0, at + 1).map((s) => s.source));
    const now = new Set(step.moves[done]?.stitches), left = step.moves.slice(done).flatMap((m) => m.stitches);
    // Closing and stuffing hold the work by its last row.
    const last = steps.slice(0, at + 1).reverse().find((s) => s.moves.length)?.moves ?? [];
    const near = step.moves.slice(done).find((m) => m.stitches.length) ?? last.filter((m) => m.stitches.length).pop();
    return {
      madeTo: step.madeTo, lines, now, parts: step.parts && new Set(step.parts), hold: step.parts ? near?.stitches[0] : undefined,
      lit: new Set(step.parts || step.source === undefined ? left : stitchesOfLine(shown.pattern, step.source)),
    };
  }, [steps, at, step, done, shown]);

  const lit = useMemo<ReadonlySet<number>>(() => (line === undefined || !current?.pattern ? NONE : new Set(stitchesOfLine(current.pattern, line))), [current, line]);

  const fromLine = useCallback((n: number) => { setLine(n); setPicked(undefined); }, []);
  const pick = useCallback((stitch: number | undefined) => {
    setPicked(stitch);
    const n = stitch === undefined ? undefined : engine.pattern?.stitches[stitch].span.line;
    setLine(n);
    if (n !== undefined) editor.current?.reveal(n);
  }, [engine]);
  const drag = useCallback((p: Pull) => { setPull(p); setPicked(p.stitch); engine.pull(p.stitch, p.at); }, [engine]);
  const letGo = () => { setPull(undefined); engine.release(); };
  const keep = () => {
    if (!pull || !compiled.pattern) return;
    editor.current!.edit(pinEdit(source, compiled.pattern, pull.stitch, pull.at));
    setPull(undefined);
    setNotice(`Kept as a pin on ${cueRef(compiled.pattern, pull.stitch)}.`);
  };

  const open = (text: string) => {
    lastGood.current = undefined;
    editor.current!.replaceAll(text.replace(/\r\n?/g, "\n"));
    if (sync.current) sync.current.edit(text); else writeDraft(text);
    setLine(undefined); setPicked(undefined); setFollowing(false); setOnly(undefined); setFit((n) => n + 1);
  };
  const share = async () => {
    const url = await shareUrl(source);
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: compiled.pattern?.name ?? TITLE, url }); return; } catch (e) { if ((e as Error).name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); setNotice("Link copied. It holds the whole pattern."); }
    catch { prompt("Copy this link:", url); }
  };
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([source], { type: "text/plain" }));
    a.download = `${(compiled.pattern?.name ?? "pattern").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "pattern"}${EXTENSION}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };

  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(undefined), 6000); return () => clearTimeout(t); }, [notice]);
  useEffect(() => { document.title = shown?.pattern ? `${shown.pattern.name} - ${TITLE}` : TITLE; }, [shown]);

  const errors = [...compiled.diagnostics, ...elsewhere].filter((d) => d.severity === "error").length;
  const warnings = diagnostics.length - errors;
  const size = result?.measurements.boundsCm;
  const pickedStitch = picked !== undefined && !pull ? engine.pattern?.stitches[picked] : undefined;
  const print = compiled.ok && of === undefined && result && engine.frame ? (charts: boolean) => printPage(exportPage(compiled, { ...result, positions: Float64Array.from(engine.frame!.positions), strain: engine.frame!.strain }, { terms, charts })) : undefined;
  const written = shown && <Written onPrint={print} result={shown} terms={terms} line={step ? step.source : line} onTerms={setTerms} onLine={(n) => {
    const to = steps.findIndex((s) => s.source === n);
    if (to >= 0) { go(to); setTab("model"); return; }
    fromLine(n); editor.current?.reveal(n);
  }} />;

  return (
    <div className="app" data-following={step ? true : undefined} data-tab={tab} data-drawer={drawer || undefined}>
      <header>
        <strong className="brand">{TITLE}</strong>
        <span className="title">{shown?.pattern?.name}</span>
        {syncKey ? <span className="sync" role="status">{statusText(status, fileName)}</span> : (
          <div className="files">
            <select aria-label="Open an example" value="" onChange={(e) => open(EXAMPLES[e.target.value])}>
              <option value="" disabled>Examples</option>
              {Object.keys(EXAMPLES).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <label className="button">Open<input type="file" accept={`${EXTENSION},.txt,text/plain`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then(open); }} /></label>
            <button type="button" onClick={save}>Save</button>
            <button type="button" onClick={() => void share()}>Share</button>
          </div>
        )}
        <button type="button" className="drawer-toggle" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}>Written pattern</button>
      </header>

      <section className="pane pattern" aria-label="Pattern">
        <Editor ref={editor} initial={initial} diagnostics={diagnostics} line={picked === undefined ? undefined : line} onChange={changed} onLine={fromLine} />
      </section>

      <section className="pane model" aria-label="Model">
        <Scene engine={engine} tool={tool} paint={paint} soft={soft} lit={progress?.lit ?? lit} progress={progress} picked={picked} pull={pull} fit={fit} onPick={step ? ignore : pick} onPull={drag} />
        <div className="tools">
          {!step && of === undefined && <Segmented label="Dragging" value={tool} onChange={setTool} options={[{ value: "turn", label: "Turn", title: "Drag to turn the model" }, { value: "pull", label: "Pull", title: "Drag a stitch to pull on the fabric" }]} />}
          <button type="button" aria-pressed={soft} title="Show soft yarn, as in the finished piece" onClick={() => setSoft(!soft)}>Preview</button>
          {!step && <button type="button" aria-pressed={paint === "stitch"} title="A colour for each kind of stitch" onClick={() => setPaint(paint === "stitch" ? "yarn" : "stitch")}>Stitches</button>}
          {!step && <button type="button" aria-pressed={strain} onClick={() => setPaint(strain ? "yarn" : "strain")}>Strain</button>}
          <button type="button" onClick={() => setFit(fit + 1)}>Fit</button>
          {!step && shown && <button type="button" title="Go through the pattern row by row" onClick={follow}>Follow</button>}
          {shown && !photo.url && <label className="button" title="Show a photo of the original beside the model. It stays in this browser.">Photo<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void photo.choose(f); }} /></label>}
          {!step && compiled.ast?.sizes && <select aria-label="Size" value={compiled.ast.size} onChange={(e) => editor.current!.edit(sizeEdit(source, e.target.value))}>
            {compiled.ast.sizes.map((s) => <option key={s} value={s}>Size {s}</option>)}
          </select>}
          {!step && whole?.ast && <OnlyPart parts={whole.ast.parts} only={of === undefined ? undefined : only} onChange={(o) => { if (o?.part !== only?.part) setFit(fit + 1); setTool("turn"); setPicked(undefined); setOnly(o); }} />}
        </div>
        {photo.url && <Photo url={photo.url} onRemove={photo.remove} />}
        {paint === "stitch" && engine.pattern && !step && <Legend pattern={engine.pattern} terms={terms} />}
        {strain && <div className="scale"><span>0%</span><i /><span>15% stretch</span></div>}
        {step ? <Follow pattern={shown!.pattern!} steps={steps} index={at} done={done} terms={terms} onGo={go} onStop={() => setFollowing(false)} /> : <div className="foot">
          {errors > 0 && shown && (compiled.ok ? (
            <button type="button" className="chip error" onClick={() => setTab("pattern")}>{errors === 1 ? "1 error" : `${errors} errors`} in other sizes.</button>
          ) : (
            <button type="button" className="chip error" onClick={() => setTab("pattern")}>{errors === 1 ? "1 error" : `${errors} errors`} in the pattern. {partial ? partial.missing.length ? `Not shown: ${missingText(partial.missing)}.` : "" : "This is the last version without errors."}</button>
          ))}
          {pull && engine.pattern ? (
            <div className="chip pulling">
              <span>Pulling <b>{refOf(engine.pattern, pull.stitch)}</b></span>
              <button type="button" className="primary" disabled={!compiled.ok} onClick={keep}>Keep</button>
              <button type="button" onClick={letGo}>Let go</button>
            </div>
          ) : pickedStitch && engine.pattern ? (
            <div className="chip"><span><b>{refOf(engine.pattern, picked!)}</b> {pickedStitch.kind}, line {pickedStitch.span.line}</span>
              <button type="button" className="narrow-only" onClick={() => setTab("pattern")}>Show line</button></div>
          ) : tool === "pull" ? <div className="chip quiet">Drag a stitch to pull on it.</div> : null}
          <div className="readout" role="status">
            {size ? `${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} cm` : shown ? "Settling…" : syncKey && status === "connecting" ? "Connecting…" : "No pattern to show yet"}
            {warnings > 0 && <button type="button" className="link" onClick={() => setTab("pattern")}>{warnings === 1 ? "1 warning" : `${warnings} warnings`}</button>}
          </div>
        </div>}
      </section>

      <section className="pane written-pane" aria-label="Written pattern">{written ?? <p className="empty">The written pattern appears once the source has no errors.</p>}</section>

      <nav aria-label="Panes">
        {([["pattern", "Pattern"], ["model", "Model"], ["written", "Written"]] as [Tab, string][]).map(([t, label]) => (
          <button key={t} type="button" aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>{label}{t === "pattern" && errors > 0 && <i className="dot" aria-label={`${errors} errors`} />}</button>
        ))}
      </nav>
      {notice && <div className="toast" role="alert">{notice}</div>}
    </div>
  );
}

/** Prints a page of its own, so that nothing of the app ends up on paper. */
function printPage(html: string): void {
  document.querySelector("iframe.print")?.remove();
  const frame = document.createElement("iframe");
  frame.className = "print"; frame.title = "Pattern to print"; frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  frame.onload = () => { frame.contentWindow!.focus(); frame.contentWindow!.print(); };
  frame.srcdoc = html;
  document.body.append(frame);
}

const ignore = () => {};

function statusText(s: SyncStatus, name: string | undefined): string {
  if (typeof s === "object") return s.error;
  switch (s) {
    case "saved": return `${name} is up to date`;
    case "saving": return `Saving ${name}…`;
    case "connecting": return "Connecting…";
    case "offline": return "Connection lost. Edits are kept and saved when it returns.";
  }
}
