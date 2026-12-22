import { compile, CONVENTIONS, excerpt, exportPage, guide, missingText, otherSizes, refOf, salvage, techniques, TITLE, workSteps, writtenLines, type CompileResult, type Pattern, type Terms } from "@skein/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Editor, type EditorHandle } from "./Editor.js";
import { Engine } from "./engine.js";
import { Find, useFindKey, type Action } from "./Find.js";
import { Help } from "./Help.js";
import type { Opened, Page, Tab } from "./initial.js";
import { Legend } from "./Legend.js";
import { Make } from "./Make.js";
import { Overview } from "./Overview.js";
import { Photo, usePhoto } from "./Photo.js";
import { clearPlace, readPlace, shareOf, stepName, writePlace, type Place } from "./progress.js";
import type { Frame } from "./protocol.js";
import { Read, type Form } from "./Read.js";
import { Scene, type Paint, type Pull, type Tool } from "./Scene.js";
import { saveFile, shareUrl } from "./share.js";
import { cueRef, pinEdit, sizeEdit, stitchesOfLine } from "./source.js";
import { change, keep, nameOf, readNotes, useSettings, writeNotes, type Notes } from "./store.js";
import { Sync, type SyncStatus } from "./sync.js";
import { Icon, Menu, MenuItem } from "./ui.js";
import { RowSlider, ViewMenu, type Only } from "./ViewMenu.js";

const NONE: ReadonlySet<number> = new Set();
const TABS: [Tab, string][] = [["overview", "Overview"], ["make", "Make"], ["read", "Read"]];

interface Props { opened: Opened | undefined; syncKey: string | undefined; onHome(): void; onGuide(id: string): void }

/** One pattern: what it is, how to make it, how to read it and how it is written, always with the model. */
export function Workspace({ opened, syncKey, onHome, onGuide }: Props) {
  const [source, setSource] = useState(opened?.source ?? "");
  const [tab, setTab] = useState<Tab>(opened?.tab ?? "edit"), making = tab === "make";
  const [tool, setTool] = useState<Tool>("turn");
  const [paint, setPaint] = useState<Paint>("yarn");
  const [only, setOnly] = useState<Only>();
  const [form, setForm] = useState<Form>("text");
  const [line, setLine] = useState<number>();
  const [picked, setPicked] = useState<number>();
  const [pull, setPull] = useState<Pull>();
  const [fit, setFit] = useState(0);
  const [large, setLarge] = useState(false);
  const [help, setHelp] = useState(false);
  const [finding, setFinding] = useState(false), [telling, setTelling] = useState(false);
  const [finished, setFinished] = useState(false);
  const [result, setResult] = useState<Frame["result"]>();
  const [notice, setNotice] = useState<string>(), [undo, setUndo] = useState<{ run(): void }>();
  const [status, setStatus] = useState<SyncStatus>("connecting");
  const [fileName, setFileName] = useState<string>();
  const { terms, full, soft } = useSettings();
  const editor = useRef<EditorHandle>(null), photoInput = useRef<HTMLInputElement>(null);
  const engine = useMemo(() => new Engine(), []);
  const sync = useRef<Sync>(undefined);
  // The solver stops when the pattern is closed, unless React only looks at it twice.
  useEffect(() => () => engine.dispose(), [engine]);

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
  const onlyPart = only && whole?.ast?.parts.find((p) => p.id === only.part);
  const of = useMemo(() => {
    const last = onlyPart?.rows[onlyPart.rows.length - 1]?.to;
    return onlyPart && last !== undefined ? (only!.row === undefined || only!.row >= last ? onlyPart.id : `${onlyPart.id}.R${Math.max(onlyPart.rows[0].from, only!.row)}`) : undefined;
  }, [only, onlyPart]);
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
    const t = setTimeout(() => { setPull(undefined); setPicked(undefined); if (engine.load(source, pattern, of)) setResult(undefined); }, engine.pattern ? 180 : 0);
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

  const name = shown?.pattern?.name, id = opened?.id ?? name ?? "";
  const kept = useRef(opened?.kept ?? false);
  /** Puts the pattern among one's own, from the first change or stitch on. */
  const store = useCallback((some: Parameters<typeof keep>[1]) => {
    if (syncKey || !opened) return;
    const text = kept.current ? some : { source: opened.source, from: opened.from, ...some };
    kept.current = true;
    if (!keep(opened.id, text)) setNotice("This browser has no room to keep your changes. Save the pattern as a file.");
  }, [opened, syncKey]);
  /** An example can go back to what it was. */
  const original = opened?.original;
  const changed = useCallback((text: string, byHand: boolean) => {
    setSource(text);
    if (!byHand) return;
    if (sync.current) sync.current.edit(text); else store({ source: text });
  }, [store]);
  useEffect(() => { if (kept.current) store({ opened: Date.now() }); }, [store]);

  const go = useCallback((to: Tab) => {
    if (to === "make") { setPull(undefined); setPicked(undefined); setLine(undefined); setPaint("yarn"); setOnly(undefined); setHelp(false); }
    if (to !== "edit") { setHelp(false); setTool("turn"); setPull((p) => { if (p) engine.release(); return undefined; }); }
    setLarge(false); setFinished(false); setTab(to);
    // On a phone, the model has another size in each view.
    if (matchMedia("(max-width: 820px)").matches) setFit((n) => n + 1);
    const page = history.state as Page | null;
    if (page) history.replaceState({ ...page, tab: to } satisfies Page, "");
  }, [engine]);

  const steps = useMemo(() => (shown ? workSteps(shown, { terms, full }) : []), [shown, terms, full]);
  const [place, setPlace] = useState<Place | undefined>(() => readPlace(id));
  useEffect(() => { if (syncKey) setPlace(readPlace(id)); }, [syncKey, id]);
  const over = place?.step === "finished";
  const at = Math.max(0, steps.findIndex((s) => s.id === place?.step)), step = making && !finished ? steps[at] : undefined;
  const done = Math.min(place?.done ?? 0, steps[at]?.moves.length ?? 0);
  const share = over ? 1 : place && steps.length ? shareOf(steps, at, done) : 0;
  const where = shown?.pattern && steps[at] ? (steps[at].moves.length ? `${steps[at].heading}, ${stepName(shown.pattern, steps[at]).toLowerCase()}` : steps[at].heading) : undefined;
  const put = useCallback((p: Place) => { setPlace(p); writePlace(id, p); }, [id]);
  const goTo = useCallback((i: number, moves = 0) => put({ step: steps[i].id, done: moves }), [steps, put]);
  useEffect(() => { if (place && where && (share > 0 || kept.current)) store({ share, where }); }, [place, share, where, store]);
  const [notes, setNotes] = useState<Notes>(() => readNotes(id));
  const note = useCallback((key: string, text: string) => {
    setNotes((all) => { const next = { ...all, [key]: text }; if (!text) delete next[key]; writeNotes(id, next); return next; });
    store({});
  }, [id, store]);
  const photo = usePhoto(name === undefined ? undefined : id, setNotice);

  // The card in the list shows the model as it was last seen.
  useEffect(() => {
    if (!result || syncKey || of !== undefined || paint !== "yarn" || tab !== "overview") return;
    const t = setTimeout(() => { const picture = kept.current ? engine.capture?.() : undefined; if (picture) store({ picture }); }, 900);
    return () => clearTimeout(t);
  }, [result, engine, tab, place, share, source, of, paint, soft, syncKey, store]);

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

  const lit = useMemo<ReadonlySet<number>>(() => {
    if (line === undefined || !current?.pattern) return NONE;
    const all = stitchesOfLine(current.pattern, line), { stitches } = current.pattern, row = picked !== undefined ? stitches[picked]?.row : undefined;
    // A line may stand for many rows. A tapped stitch is in one of them.
    return new Set(row === undefined ? all : all.filter((i) => stitches[i].row === row));
  }, [current, line, picked]);

  const fromLine = useCallback((n: number) => { setLine(n); setPicked(undefined); }, []);
  const pick = useCallback((stitch: number | undefined) => {
    setPicked(stitch);
    const n = stitch === undefined ? undefined : engine.pattern?.stitches[stitch].span.line;
    setLine(n);
    if (n !== undefined) editor.current?.reveal(n);
  }, [engine]);
  const drag = useCallback((p: Pull) => { setPull(p); setPicked(p.stitch); engine.pull(p.stitch, p.at); }, [engine]);
  const letGo = () => { setPull(undefined); engine.release(); };
  const pin = () => {
    if (!pull || !compiled.pattern) return;
    editor.current!.edit(pinEdit(source, compiled.pattern, pull.stitch, pull.at));
    setPull(undefined);
    setNotice(`Kept as a pin on ${cueRef(compiled.pattern, pull.stitch)}.`);
  };
  // The editor cannot scroll while it is hidden.
  useEffect(() => { if (tab === "edit" && line !== undefined) editor.current?.reveal(line); /* only on arriving */ /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tab]);

  const shareLink = async () => {
    const url = await shareUrl(source);
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: nameOf(source), url }); return; } catch (e) { if ((e as Error).name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); setNotice("Link copied. It holds the whole pattern, but not your notes or progress."); }
    catch { prompt("Copy this link:", url); }
  };

  const copy = async () => {
    if (!shown) return;
    try { await navigator.clipboard.writeText(writtenLines(shown, { terms, full }).map((l) => l.text).join("\n") + "\n"); setNotice("The written pattern is copied."); }
    catch { setNotice("This browser did not let the text be copied."); }
  };

  useEffect(() => { if (!notice) return; const t = setTimeout(() => { setNotice(undefined); setUndo(undefined); }, undo ? 10_000 : 5000); return () => clearTimeout(t); }, [notice, undo]);
  useEffect(() => { document.title = name ? `${name} - ${TITLE}` : TITLE; }, [name]);

  const errors = [...compiled.diagnostics, ...elsewhere].filter((d) => d.severity === "error").length;
  const warnings = diagnostics.length - errors;
  const size = result?.measurements.boundsCm;
  const pickedStitch = picked !== undefined && !pull ? engine.pattern?.stitches[picked] : undefined;
  const print = compiled.ok && of === undefined && result && engine.frame ? (charts: boolean) => printPage(exportPage(compiled, { ...result, positions: Float64Array.from(engine.frame!.positions), strain: engine.frame!.strain }, { terms, full, charts, notes: { all: notes[""], line: (n) => steps.filter((s) => s.source === n && notes[s.id]).map((s) => notes[s.id]) } })) : undefined;
  const showOnly = (o: Only | undefined) => { if (o?.part !== only?.part) setFit((n) => n + 1); setTool("turn"); setPicked(undefined); setOnly(o); };
  const worst = paint === "strain" && result && engine.frame ? engine.frame.strain.reduce((best, v, i, all) => (v > all[best] ? i : best), 0) : undefined;
  const find = useCallback(() => setFinding(true), []);
  useFindKey(find);

  const restart = () => { const back = clearPlace(id), was = place; setPlace(undefined); store({ share: 0 }); setNotice("Back at the beginning."); setUndo({ run() { back(); setPlace(was); } }); };
  const toOriginal = () => { if (original === undefined) return; editor.current?.edit({ from: 0, to: source.length, insert: original }); setNotice("The pattern is as it came."); setUndo({ run() { editor.current?.undo(); } }); };
  // The size is that of the whole piece, also while one part is looked at.
  const wholeSize = useRef<Frame["result"]>(undefined);
  if (of === undefined) wholeSize.current = result;
  const jump = (i: number) => { setFinished(false); goTo(i); go("make"); };
  const actions: Action[] = !finding ? [] : [
    { title: share > 0 && share < 1 ? "Continue making" : "Start making", detail: "Go through the pattern stitch by stitch", words: "follow count counter begin row round work step where was resume place left", run: () => go("make") },
    { title: "What you need", detail: "Yarn, hook and everything else to buy", words: "materials shopping list supplies stuffing metres yards grams balls amount how much wool", run: () => go("overview") },
    { title: "Change the colours", detail: "Tap a colour in the overview", words: "color colour yarn palette", run: () => go("overview") },
    { title: "Finished size, and your own yarn", detail: "How large it gets with your gauge and hook", words: "size gauge tension swatch measure big bigger small smaller larger dimensions hook fit adult child baby wool weight thicker thinner thick thin other different", run: () => { go("overview"); requestAnimationFrame(() => { const d = document.querySelector<HTMLDetailsElement>(".own"); if (d) { d.open = true; d.scrollIntoView({ block: "center" }); } }); } },
    { title: "Read the whole pattern", detail: "All rows, written out", words: "text instructions written", run: () => { setForm("text"); go("read"); } },
    { title: "See the chart", detail: "Every stitch as a symbol", words: "diagram symbols graph", run: () => { setForm("chart"); go("read"); } },
    { title: "Count the stitches", detail: "How many each row has", words: "table counts total number increase", run: () => { setForm("counts"); go("read"); } },
    { title: "Jump to a row", detail: "Choose it at the top of Make", words: "go round skip find place frog undo mistake wrong missed back", run: () => { go("make"); requestAnimationFrame(() => document.querySelector<HTMLElement>(".follow-head select")?.focus()); } },
    ...steps.flatMap((s, i) => (notes[s.id] ? [{ title: `Your note at ${stepName(shown!.pattern!, s)}`, detail: notes[s.id], words: "notes", run: () => jump(i) }] : [])),
    ...(notes[""] ? [{ title: "Your notes about the pattern", detail: notes[""].slice(0, 120), words: notes[""], run: () => go("overview") }] : []),
    ...steps.flatMap((s, i) => (/\.R\d+$/.test(s.id) ? [{ title: `Go to ${s.heading}, ${stepName(shown!.pattern!, s).toLowerCase()}`, words: "row round jump", many: true, run: () => jump(i) }] : [])),
    ...(share > 0 ? [{ title: "Start again", detail: "Back to the first stitch. It can be taken back.", words: "reset restart over beginning", run: () => { go("overview"); restart(); } }] : []),
    ...(original !== undefined && source !== original ? [{ title: "Undo all changes", detail: "Back to the pattern as it came", words: "reset original revert colours", run: toOriginal }] : []),
    { title: "Write a note", detail: "About the pattern, or about one row while you make it", words: "remember comment memo notes leave left", run: () => { go("overview"); requestAnimationFrame(() => document.querySelector<HTMLElement>(".overview textarea")?.focus()); } },
    { title: "Print", detail: "On paper or as a PDF", words: "pdf paper", run: () => (print ? print(false) : setNotice("Printing is available once the model has settled.")) },
    { title: "Copy the text", detail: "The written pattern, to paste elsewhere", words: "clipboard export", run: () => void copy() },
    { title: "Share a link", detail: "It holds the whole pattern", words: "send friend export copy", run: () => void shareLink() },
    { title: "Save as a file", detail: "A copy to keep or to open elsewhere", words: "download backup export", run: () => saveFile(source) },
    { title: "Add a photo", detail: "Of the original, beside the model", words: "picture image compare", run: () => photoInput.current?.click() },
    { title: soft ? "Show symbols" : "Show real yarn", detail: "The look of the model", words: "view preview look realistic", run: () => change({ soft: !soft }) },
    { title: "Colour each kind of stitch", detail: "With how many there are", words: "legend kinds types view", run: () => { if (making) go("overview"); setPaint("stitch"); } },
    { title: "See where the yarn is stretched", detail: "Tight places are red", words: "strain stress tension tight", run: () => { if (making) go("overview"); setPaint("strain"); } },
    { title: "UK, US or Portuguese terms", detail: `Now: ${CONVENTIONS[terms].title}`, words: "language abbreviations british american english", run: () => go("read") },
    { title: "How to crochet", detail: "From holding the hook to every stitch", words: "stitch guide learn begin beginner start basics first tutorial help abbreviations glossary", run: () => onGuide("all") },
    { title: "Change the pattern itself", detail: "The pattern file, in the format of this app", words: "edit source text row code", run: () => go("edit") },
    { title: "Help with the pattern format", detail: "What can be written, with examples", words: "reference syntax language documentation manual", run: () => { go("edit"); setHelp(true); } },
    { title: "Pull the model into shape", detail: "Drag a stitch, and keep it there", words: "pin drag move shape sculpt bend", run: () => { go("edit"); setOnly(undefined); setTool("pull"); } },
    { title: "One part by itself", detail: "Under View, also as it is after any row", words: "only show hide piece", run: () => { if (making) go("overview"); requestAnimationFrame(() => document.querySelector<HTMLElement>('.tools .menu > button')?.click()); } },
    { title: "Keyboard", detail: "Keys for finding, making and editing", words: "shortcut shortcuts keys hotkeys", run: () => setNotice("Ctrl+K or / finds anything. In Make: space or → is the next stitch, ← goes back, ↓ is the next row. In the pattern file: Ctrl+F finds, Ctrl+Z undoes.") },
    { title: "Find in the pattern", detail: "Search the pattern file", words: "search replace", run: () => { go("edit"); requestAnimationFrame(() => editor.current?.find()); } },
    ...(syncKey ? [] : [{ title: "Your patterns", detail: "The library: add, open or remove a pattern", words: "home library projects examples other all add own another delete remove switch", run: onHome }]),
  ];

  const panel = shown && steps.length ? shown : undefined;
  const empty = <p className="empty">{syncKey && status === "connecting" ? "Connecting…" : <>There is no pattern to show yet. <button type="button" className="link" onClick={() => go("edit")}>Look at the text</button></>}</p>;
  return (
    <div className="app" data-tab={tab} data-large={large || undefined} data-following={step ? true : undefined}>
      <header>
        {syncKey ? <strong className="brand">{TITLE}</strong> : <button type="button" className="home-button" onClick={onHome}><Icon name="back" /><span>Patterns</span></button>}
        <span className="title">{name}</span>
        {syncKey && <span className="sync" role="status">{statusText(status, fileName)}</span>}
        <button type="button" aria-label="Find anything" title="Find anything (Ctrl+K)" className="find-button" onClick={find}><Icon name="search" /><span>Find anything</span></button>
        <Menu label="More" icon="more" text="More" side="right">{(close) => <>
          <MenuItem title="Share a link" detail="It holds the whole pattern." onClick={() => { close(); void shareLink(); }} />
          <MenuItem title="Save as a file" detail="A copy to keep, or to open elsewhere." onClick={() => { close(); saveFile(source); }} />
          <MenuItem title="Print" detail={print ? "The written pattern, with boxes to tick." : "Available once the model has settled."} disabled={!print} onClick={() => { close(); print?.(false); }} />
          <MenuItem title="Copy the text" detail="The written pattern, to paste elsewhere." disabled={!shown} onClick={() => { close(); void copy(); }} />
          <MenuItem title="Pattern file" detail={errors ? `The text behind this pattern. It has ${errors === 1 ? "1 error" : `${errors} errors`}.` : "The text behind this pattern, to look at or change."} onClick={() => { close(); go("edit"); }} />
          <MenuItem title="How to crochet" detail="From holding the hook to every stitch." onClick={() => { close(); onGuide("all"); }} />
        </>}</Menu>
      </header>
      <input ref={photoInput} type="file" accept="image/*" hidden aria-label="Photo of the original" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { void photo.choose(f); store({}); } }} />

      <nav aria-label="Views">
        {TABS.map(([t, label]) => (
          <button key={t} type="button" aria-current={tab === t ? "page" : undefined} onClick={() => go(t)}><Icon name={t} />{label}</button>
        ))}
      </nav>

      <div className="panel">
        <section className="pane" hidden={tab !== "overview"} aria-label="Overview">
          {tab === "overview" && (panel ? <Overview id={id} source={source} result={panel} size={wholeSize.current} sound={compiled.ok} share={share} where={where} notes={notes} onEdit={(e) => e && editor.current!.edit(e)} onMake={() => go("make")} onRestart={restart} changed={original !== undefined && source !== original} onOriginal={toOriginal} steps={steps} onJump={jump} onGuide={onGuide} onNote={note} /> : empty)}
        </section>
        <section className="pane" hidden={!making} aria-label="Make">
          {making && (finished || (over && !finished) ? (
            <div className="finished"><h1>{name} is finished!</h1><p>That was {shown?.pattern?.stitches.filter((s) => s.counted).length.toLocaleString("en")} stitches in all.</p>
              <p><button type="button" className="primary" onClick={syncKey ? () => go("overview") : onHome}>{syncKey ? "Back to the overview" : "Back to your patterns"}</button> <button type="button" onClick={() => photoInput.current?.click()}>Add a photo of it</button></p>
              <p><button type="button" className="link" onClick={() => { setFinished(false); goTo(steps.length - 1); }}>Back to the last step</button></p></div>
          ) : step && shown ? <Make id={id} pattern={shown.pattern!} steps={steps} index={at} done={done} terms={terms} notes={notes} onGo={goTo} onNote={note} onGuide={onGuide} onFinish={() => { put({ step: "finished", done: 0 }); setFinished(true); }} /> : empty)}
        </section>
        <section className="pane" hidden={tab !== "read"} aria-label="Read">
          {tab === "read" && (panel ? <Read result={panel} form={form} line={line} steps={steps} notes={notes} sizes={shown!.ast?.sizes} size={shown!.ast?.size} onSize={compiled.ok ? (s) => editor.current!.edit(sizeEdit(source, s)) : undefined} onForm={setForm} onPrint={print} onGuide={onGuide}
            onLine={(n) => { fromLine(n); editor.current?.reveal(n); }} onMake={(n) => { const to = steps.findIndex((s) => s.source === n); if (to >= 0) goTo(to); go("make"); }} /> : empty)}
        </section>
        <section className="pane edit" data-off={tab !== "edit" || undefined} aria-label="Edit">
          <div className="edit-bar">
            <b className="edit-title">Pattern file</b>
            <button type="button" onClick={() => editor.current?.undo()}>Undo</button>
            <button type="button" onClick={() => editor.current?.redo()}>Redo</button>
            <button type="button" title="Find in the text (Ctrl+F)" onClick={() => editor.current?.find()}>Find</button>
            {original !== undefined && source !== original && <button type="button" title="Back to the pattern as it came" onClick={toOriginal}>Undo all</button>}
            <button type="button" className="push" aria-pressed={help} onClick={() => setHelp(!help)}>Help</button>
            <button type="button" className="primary" onClick={() => go("overview")}>Done</button>
          </div>
          <Editor ref={editor} initial={source} diagnostics={diagnostics} line={picked === undefined ? undefined : line} onChange={changed} onLine={fromLine} />
        </section>
      </div>

      <section className="model" aria-label="Model">
        <Scene engine={engine} label={`3D model of ${name ?? "the pattern"}${size && !making ? `, ${size.x.toFixed(0)} by ${size.y.toFixed(0)} by ${size.z.toFixed(0)} cm` : ""}`} tool={tool} paint={paint} soft={soft} lit={progress?.lit ?? lit} progress={progress} picked={picked} pull={pull} fit={fit} onPick={step ? ignore : pick} onPull={drag} />
        <div className="tools">
          <ViewMenu making={making} parts={whole?.ast?.parts} paint={paint} only={of === undefined ? undefined : only?.part} photo={!!photo.url} onPaint={setPaint} onOnly={showOnly} onPhoto={() => photoInput.current?.click()} onRemovePhoto={photo.remove} />
          <button type="button" className="square" aria-label="Centre the model" title="Centre the model" onClick={() => setFit(fit + 1)}><Icon name="centre" /></button>
          {tab === "edit" && of === undefined && <button type="button" aria-pressed={tool === "pull"} title="Drag a stitch to pull the fabric into shape" onClick={() => setTool(tool === "pull" ? "turn" : "pull")}>Pull into shape</button>}
          <button type="button" className="square narrow-only" aria-label={large ? "Make the model smaller" : "Make the model larger"} onClick={() => { setLarge(!large); setFit(fit + 1); }}><Icon name={large ? "small" : "large"} /></button>
          {of !== undefined && onlyPart && <RowSlider part={onlyPart} only={only!} onChange={showOnly} />}
          {paint === "stitch" && engine.pattern && !step && <Legend pattern={engine.pattern} terms={terms} />}
          {paint === "strain" && !step && <div className="scale"><span>0%</span><i /><span>15% stretch</span>{worst !== undefined && engine.pattern && <button type="button" onClick={() => { pick(worst); engine.turnTo?.(worst); }}>Show the tightest stitch, {Math.round(engine.frame!.strain[worst] * 100)}%</button>}</div>}
        </div>
        {photo.url && <Photo url={photo.url} onRemove={photo.remove} />}
        {!step && <div className="foot">
          {errors > 0 && shown && (compiled.ok ? (
            <button type="button" className="chip error" onClick={() => go("edit")}>{errors === 1 ? "1 error" : `${errors} errors`} in other sizes.</button>
          ) : (
            <button type="button" className="chip error" onClick={() => go("edit")}>{errors === 1 ? "1 error" : `${errors} errors`} in the pattern. {partial ? partial.missing.length ? `Not shown: ${missingText(partial.missing)}.` : "" : "This is the last version without errors."}</button>
          ))}
          {pull && engine.pattern ? (
            <div className="chip pulling">
              <span>Pulling <b>{refOf(engine.pattern, pull.stitch)}</b></span>
              <button type="button" className="primary" disabled={!compiled.ok} onClick={pin}>Keep</button>
              <button type="button" onClick={letGo}>Let go</button>
            </div>
          ) : pickedStitch && engine.pattern ? (
            <div className="chip"><span><b>{tab === "edit" ? refOf(engine.pattern, picked!) : `${pickedStitch.part.replace(/_/g, " ").replace(/\[(\d+)\]/, " $1")}, ${engine.pattern.parts.find((p) => p.id === pickedStitch.part)?.mode === "rows" ? "row" : "round"} ${pickedStitch.row}`}</b> {kindOf(engine.pattern, picked!, terms)}{tab === "edit" && `, line ${pickedStitch.span.line}`}</span>
              {techniques(engine.pattern, [picked!]).slice(0, 1).map((g) => <button key={g} type="button" onClick={() => onGuide(g)}>How to: {guide(g, terms).title}</button>)}
              {tab !== "edit" && <button type="button" onClick={() => go("edit")}>Show in the file</button>}</div>
          ) : tool === "pull" ? <div className="chip quiet">Drag a stitch to pull on it.</div> : null}
          {telling && warnings > 0 && <div className="chip told">{diagnostics.filter((d) => d.severity !== "error").map((d, i) => (
            <p key={i}>{d.message} <button type="button" className="link" onClick={() => { setTelling(false); go("edit"); requestAnimationFrame(() => editor.current?.reveal(d.span.line)); }}>Show in the file</button></p>
          ))}</div>}
          <div className="readout" role="status">
            {size ? `${sides(size).map((n) => n.toFixed(1)).join(" × ")} cm${partial ? " so far" : ""}` : shown ? "Settling…" : syncKey && status === "connecting" ? "Connecting…" : "No pattern to show yet"}
            {warnings > 0 && <button type="button" className="link" aria-expanded={telling} onClick={() => setTelling(!telling)}>{warnings === 1 ? "1 warning" : `${warnings} warnings`}</button>}
          </div>
        </div>}
      </section>
      {help && <Help onClose={() => setHelp(false)} />}
      {finding && <Find actions={actions} terms={terms} hint="“colour”, “size”, “print”" onGuide={onGuide} onClose={() => setFinding(false)} />}
      {notice && <div className="toast" role="alert" onClick={() => { setNotice(undefined); setUndo(undefined); }}>{notice}{undo && <button type="button" onClick={undo.run}>Undo</button>}</div>}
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

/** A flat piece has two. */
const sides = (cm: { x: number; y: number; z: number }) => { const all = [cm.x, cm.y, cm.z], thick = all.filter((n) => n >= 0.5); return thick.length === 2 ? thick : all; };
/** An increase or a decrease by that name, and others by the name of the stitch. */
const kindOf = (p: Pattern, id: number, terms: Terms) => { const g = techniques(p, [id]).find((t) => t === "inc" || t === "dec"); return g ? guide(g, terms).title.toLowerCase() : CONVENTIONS[terms].names[p.stitches[id].kind] ?? p.stitches[id].kind; };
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
