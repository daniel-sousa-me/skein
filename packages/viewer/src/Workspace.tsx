import { checkOp, checkText, compile, diagnosticsText, CONVENTIONS, creditsOf, simText, excerpt, guide, inHand, missingText, otherChoices, refOf, withoutChoices, salvage, techniques, TITLE, workSteps, writtenLines, type CompileResult, type Pattern, type Terms } from "@skein/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Editor, type EditorHandle } from "./Editor.js";
import { Engine } from "./engine.js";
import { Help } from "./Help.js";
import { openAnother, openSaved, type Opened, type Page, type Tab } from "./initial.js";
import { Legend } from "./Legend.js";
import { Make } from "./Make.js";
import { Measure, Overview } from "./Overview.js";
import { Photo, usePhoto } from "./Photo.js";
import { clearPlace, doneIn, readPlace, shareOf, stepName, writePlace, type Place } from "./progress.js";
import type { Frame } from "./protocol.js";
import { Print } from "./Print.js";
import { Read, type Form } from "./Read.js";
import { Scene, type Paint, type Pull, type Tool } from "./Scene.js";
import { saveFile, shareUrl } from "./share.js";
import { cueRef, inputEdit, pinEdit, sizeEdit, stitchesOfLine } from "./source.js";
import { keep, library, nameOf, projectsOf, readNotes, useSettings, writeNotes, type Notes } from "./store.js";
import { Sync, type SyncStatus } from "./sync.js";
import { piecesOf, Shape } from "./score.js";
import { mainYarn, paperColors, stageOf } from "./stage.js";
import { Icon, Mark, Menu, MenuItem, NARROW, Sheet } from "./ui.js";
import { RowSlider, ViewMenu, type Only } from "./ViewMenu.js";

const NONE: ReadonlySet<number> = new Set();
const TABS: [Tab, string][] = [["overview", "Overview"], ["make", "Make"], ["read", "Read"]];

interface Props { opened: Opened | undefined; syncKey: string | undefined; onHome(): void; onGuide(id: string, also?: string[]): void; /** Goes to another pattern, or to this one made again. */ onOpen(o: Opened): void }

/** One pattern: what it is, how to make it, how to read it and how it is written, always with the model. */
export function Workspace({ opened, syncKey, onHome, onGuide, onOpen }: Props) {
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
  const [turned, setTurned] = useState(false), [stage, setStage] = useState<HTMLElement | null>(null);
  const [help, setHelp] = useState(false), [printing, setPrinting] = useState<{ charts: boolean }>();
  const [telling, setTelling] = useState(false);
  const [finished, setFinished] = useState(false);
  const [result, setResult] = useState<Frame["result"]>();
  const [notice, setNotice] = useState<string>(), [undo, setUndo] = useState<{ run(): void }>();
  const [status, setStatus] = useState<SyncStatus>("connecting");
  const [fileName, setFileName] = useState<string>();
  const { terms, full, look, makeLook } = useSettings();
  const editor = useRef<EditorHandle>(null), photoInput = useRef<HTMLInputElement>(null);
  const engine = useMemo(() => new Engine(), []);
  const sync = useRef<Sync>(undefined);
  // The solver stops when the pattern is closed, unless React only looks at it twice.
  useEffect(() => () => engine.dispose(), [engine]);

  const compiled = useMemo(() => compile(source), [source]);
  const elsewhere = useMemo(() => otherChoices(source, compiled), [source, compiled]);
  // While the source has errors, the last pattern without errors stays on screen. A file that was
  // opened with errors shows what comes before them.
  const lastGood = useRef<CompileResult>(undefined);
  if (compiled.ok) lastGood.current = compiled;
  const sound = useMemo(() => salvage(compiled), [compiled]);
  const partial = lastGood.current ? undefined : sound;
  const shown = lastGood.current ?? partial?.result;
  const whole = compiled.ok ? compiled : partial?.result;
  const name = shown?.pattern?.name, id = opened?.id ?? name ?? "";
  const steps = useMemo(() => (shown ? workSteps(shown, { terms, full }) : []), [shown, terms, full]);
  const [place, setPlace] = useState<Place | undefined>(() => readPlace(id));
  useEffect(() => { if (syncKey) setPlace(readPlace(id)); }, [syncKey, id]);
  const over = place?.step === "finished";
  const at = Math.max(0, steps.findIndex((s) => s.id === place?.step)), step = making && !finished && !over ? steps[at] : undefined;
  const done = shown?.pattern ? doneIn(shown.pattern, steps[at], place) : 0;
  /** The piece as it is in the hands at this step. The rest of the pattern, and the rows to come, are not there. */
  const hand = useMemo(() => (step && shown ? inHand(shown, step) : undefined), [step, shown]);
  /** One part by itself, if it is still in the pattern. */
  const onlyPart = only && whole?.ast?.parts.find((p) => p.id === only.part);
  const chosen = useMemo(() => {
    const last = onlyPart?.rows[onlyPart.rows.length - 1]?.to;
    return onlyPart && last !== undefined ? (only!.row === undefined || only!.row >= last ? onlyPart.id : `${onlyPart.id}.R${Math.max(onlyPart.rows[0].from, only!.row)}`) : undefined;
  }, [only, onlyPart]);
  const of = hand?.of ?? chosen;
  const current = useMemo(() => hand?.result ?? (chosen !== undefined && whole ? excerpt(whole, chosen) : whole), [hand, chosen, whole]);
  const diagnostics = useMemo(() => (current && result && !hand ? [...compiled.diagnostics, ...elsewhere, ...result.diagnostics] : [...compiled.diagnostics, ...elsewhere]), [compiled, elsewhere, current, hand, result]);

  useEffect(() => {
    engine.onResult = setResult;
    return () => { engine.onResult = undefined; };
  }, [engine]);

  const ahead = hand && steps[at + 1] && shown ? inHand(shown, steps[at + 1])?.of : undefined;
  // A solve starts shortly after the last keystroke, and a new one replaces it.
  useEffect(() => {
    if (!current?.pattern) return;
    const pattern = current.pattern;
    const t = setTimeout(() => { setPull(undefined); setPicked(undefined); if (engine.load(source, pattern, of, !!hand)) setResult(undefined); if (ahead) engine.ahead(ahead); }, engine.pattern && !hand ? 180 : 0);
    return () => clearTimeout(t);
  }, [current, source, of, engine, hand, ahead]);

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
  // Choosing a size or a measurement is making the pattern, not changing it.
  const reworked = useMemo(() => { try { return original !== undefined && source !== original && withoutChoices(source) !== withoutChoices(original); } catch { return true; } }, [source, original]);
  const [mine, setMine] = useState(opened?.mine ?? false), [leaving, setLeaving] = useState<"link" | "file">();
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
    if (matchMedia(NARROW).matches) setFit((n) => n + 1);
    const page = history.state as Page | null;
    if (page) history.replaceState({ ...page, tab: to } satisfies Page, "");
  }, [engine]);

  const share = over ? 1 : place && steps.length ? shareOf(steps, at, done) : 0;
  const where = shown?.pattern && steps[at] ? (steps[at].moves.length ? `${steps[at].heading}, ${stepName(shown.pattern, steps[at]).toLowerCase()}` : steps[at].heading) : undefined;
  const put = useCallback((p: Place) => { setPlace(p); writePlace(id, p); }, [id]);
  const goTo = useCallback((i: number, moves = 0) => put({ step: steps[i].id, done: moves }), [steps, put]);
  useEffect(() => {
    if (!(place && where && (share > 0 || kept.current))) return;
    const now = library().find((s) => s.id === id);
    store({ share, where, ...(share > 0 && !now?.started && { started: Date.now() }), ...(share >= 1 && !now?.finished && { finished: Date.now() }), ...(share < 1 && now?.finished && { finished: undefined }) });
  }, [place, share, where, store, id]);
  /** This one among all that were made of the pattern. */
  const saved = library().find((s) => s.id === id), projects = saved ? projectsOf(saved) : [];
  const another = () => { const from = library().find((s) => s.id === id); if (from) onOpen(openAnother(from)); };
  const [notes, setNotes] = useState<Notes>(() => readNotes(id));
  const note = useCallback((key: string, text: string) => {
    setNotes((all) => { const next = { ...all, [key]: text }; if (!text) delete next[key]; writeNotes(id, next); return next; });
    store({});
  }, [id, store]);
  const photo = usePhoto(name === undefined ? undefined : id, setNotice);

  // The card in the list shows the model as it was last seen.
  useEffect(() => {
    if (!result || syncKey || of !== undefined || paint !== "yarn" || tab !== "overview") return;
    let t = 0, tries = 0;
    const take = () => {
      if (!kept.current) return;
      // The yarn of a large piece is laid a little after its shape is there.
      if (!engine.frame?.room && tries++ < 20) { t = window.setTimeout(take, 500); return; }
      const picture = engine.capture?.();
      if (picture) store({ picture });
    };
    t = window.setTimeout(take, 900);
    return () => clearTimeout(t);
  }, [result, engine, tab, place, share, source, of, paint, look, syncKey, store]);

  /** What is on the hook now, and which finishing touches are already there. */
  const progress = useMemo(() => {
    if (!step || !shown?.pattern) return undefined;
    const pattern = hand?.result.pattern ?? shown.pattern, here = (ids: number[]) => ids.map((i) => (hand ? hand.id(i) : i)).filter((i) => i !== undefined);
    const lines = new Set(steps.slice(0, at + 1).map((s) => s.source));
    const now = new Set(here(step.moves[done]?.stitches ?? [])), left = here(step.moves.slice(done).flatMap((m) => m.stitches));
    // Something is fastened to the piece at a place, which is shown from the outside.
    const spots = pattern.cues.filter((c) => c.line === step.source).flatMap((c) => (c.type === "eye" || c.type === "bead" || c.type === "glue" ? [c.stitch] : c.type === "embroider" ? c.stitches : c.type === "sew" ? c.target : []));
    // Closing and stuffing hold the work by its last row.
    const last = steps.slice(0, at + 1).reverse().find((s) => s.moves.length)?.moves ?? [];
    const near = step.moves.slice(done).find((m) => m.stitches.length) ?? last.filter((m) => m.stitches.length).pop();
    // What is made comes first in each part, but the parts may lie in another order.
    const made = new Set(here(shown.pattern.stitches.filter((s) => s.id < step.madeTo).map((s) => s.id)));
    return { pattern, made, lines, now, spots, step: step.id, hold: hand ? here(near?.stitches ?? [])[0] : undefined, lit: new Set(hand || step.source === undefined ? left : stitchesOfLine(shown.pattern, step.source)) };
  }, [steps, at, step, done, shown, hand]);

  const lit = useMemo<ReadonlySet<number>>(() => {
    if (line === undefined || !current?.pattern) return NONE;
    const all = stitchesOfLine(current.pattern, line), { stitches } = current.pattern, row = picked !== undefined ? stitches[picked]?.row : undefined;
    // A line may stand for many rows. A tapped stitch is in one of them.
    return new Set(row === undefined ? all : all.filter((i) => stitches[i].row === row));
  }, [current, line, picked]);

  /** The model turns to where something is fastened. */
  const showCue = (n: number) => { const c = engine.pattern?.cues.find((q) => q.line === n), at = c && (c.type === "eye" || c.type === "bead" || c.type === "glue" ? c.stitch : c.type === "embroider" ? c.stitches[c.stitches.length >> 1] : c.type === "sew" ? c.target[0] : undefined); if (at !== undefined) { setPicked(at); engine.turnTo?.(at); } };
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

  const credits = useMemo(() => creditsOf(compiled.ast?.meta ?? {}), [compiled]);
  /** A pattern leaves this browser as a link or as a file. */
  const send = async (how: "link" | "file", text = source, own = mine) => {
    const kept = credits.license && !credits.license.share && !own ? ` ${credits.license.name}: it is for your own use.` : "";
    if (how === "file") { saveFile(text); if (kept) setNotice(`Saved.${kept}`); return; }
    const url = await shareUrl(text);
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: nameOf(text), url }); return; } catch (e) { if ((e as Error).name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); setNotice(kept ? `Link copied.${kept}` : "Link copied. It holds the whole pattern, but not your notes or progress."); }
    catch { prompt("Copy this link:", url); }
  };
  /** Another person's pattern with changes in it is not to pass for theirs. */
  const leave = (how: "link" | "file") => { if (credits.author && !credits.adapted && !mine && reworked) setLeaving(how); else void send(how); };
  const adapted = () => {
    const how = leaving!, at = /^[ \t]*author\b.*$/m.exec(source), end = at ? at.index + at[0].length : 0, insert = `${at ? "\n" : ""}adapted "Changed from the original"${at ? "" : "\n"}`;
    setLeaving(undefined); editor.current?.edit({ from: end, to: end, insert }); void send(how, source.slice(0, end) + insert + source.slice(end));
  };

  const copy = async () => {
    if (!shown) return;
    try { await navigator.clipboard.writeText(writtenLines(shown, { terms, full }).map((l) => l.text).join("\n") + "\n"); setNotice("The written pattern is copied."); }
    catch { setNotice("This browser did not let the text be copied."); }
  };

  /** What an assistant needs to see of its work: the problems, the counts and the measured size. */
  const report = async () => {
    const text = [`Skein report for the pattern file below.`, checkText(checkOp(source)), compiled.ok && result && of === undefined ? simText({ ok: true, ...result }) : "", result?.diagnostics.length ? diagnosticsText(result.diagnostics) : ""].filter(Boolean).join("\n\n");
    try { await navigator.clipboard.writeText(text + "\n"); setNotice("The report is copied: problems, counts and measurements, to give to an assistant."); }
    catch { setNotice("This browser did not let the text be copied."); }
  };

  useEffect(() => { if (!notice) return; const t = setTimeout(() => { setNotice(undefined); setUndo(undefined); }, undo ? 10_000 : 5000); return () => clearTimeout(t); }, [notice, undo]);
  useEffect(() => { document.title = name ? `${name} - ${TITLE}` : TITLE; }, [name]);

  const errors = [...compiled.diagnostics, ...elsewhere].filter((d) => d.severity === "error").length;
  const warnings = diagnostics.length - errors;
  const size = result?.measurements.boundsCm;
  const pickedStitch = picked !== undefined && !pull ? engine.pattern?.stitches[picked] : undefined;
  const print = compiled.ok && result && engine.frame && of === undefined;
  const showOnly = (o: Only | undefined) => { if (o?.part !== only?.part) setFit((n) => n + 1); setTool("turn"); setPicked(undefined); setOnly(o); };
  const worst = paint === "strain" && result && engine.frame ? engine.frame.strain.reduce((best, v, i, all) => (v > all[best] ? i : best), 0) : undefined;
  const restart = () => { const back = clearPlace(id), was = place; setPlace(undefined); store({ share: 0, started: undefined, finished: undefined }); setNotice("Back at the beginning."); setUndo({ run() { back(); setPlace(was); } }); };
  const toOriginal = () => { if (original === undefined) return; editor.current?.edit({ from: 0, to: source.length, insert: original }); setNotice("The pattern is as it came."); setUndo({ run() { editor.current?.undo(); } }); };
  // The size is that of the whole piece, also while one part is looked at.
  const wholeSize = useRef<Frame["result"]>(undefined);
  if (of === undefined) wholeSize.current = result;
  /** A pattern to measure asks for the measurements when it is added. */
  const [measuring, setMeasuring] = useState(opened?.fresh === true);
  const bounds = wholeSize.current?.measurements.boundsCm, made = bounds && [bounds.x, bounds.y, bounds.z].filter((n) => n >= 0.5).map((n) => n.toFixed(1)).join(" × ");
  const jump = (i: number) => { setFinished(false); goTo(i); go("make"); };
  const colors = useMemo(() => (shown?.pattern ? stageOf(mainYarn(shown.pattern)) : undefined), [shown]);
  const panel = shown && steps.length ? shown : undefined;
  const empty = <p className="empty">{syncKey && status === "connecting" ? "Connecting…" : <>There is no pattern to show yet. <button type="button" className="link" onClick={() => go("edit")}>Look at the text</button></>}</p>;
  return (
    <div className="app staged" data-tab={tab} data-large={large || undefined} style={colors}>
      <header>
        {syncKey ? <strong className="brand"><Mark />{TITLE}</strong> : <button type="button" className="home-button" aria-label="Your patterns" title="Your patterns" onClick={onHome}><Icon name="home" /></button>}
        <span className="title">{tab !== "overview" && name}</span>
        <nav aria-label="Views">
          {TABS.map(([t, label]) => <button key={t} type="button" aria-current={tab === t ? "page" : undefined} onClick={() => go(t)}>{label}</button>)}
        </nav>
        {syncKey && <span className="sync" role="status">{statusText(status, fileName)}</span>}
        <Menu label="More" icon="more" side="right">{(close) => <>
          <MenuItem title="Share a link" detail="It holds the whole pattern." onClick={() => { close(); leave("link"); }} />
          <MenuItem title="Save as a file" detail="A copy to keep, or to open elsewhere." onClick={() => { close(); leave("file"); }} />
          <MenuItem title="Print" detail={print || making ? "In colour or plain, on any paper." : compiled.ok ? "Available once the model has settled." : "Available when the pattern has no errors."} disabled={!print && !(making && compiled.ok)} onClick={() => { close(); if (making) go("overview"); setPrinting({ charts: false }); }} />
          <MenuItem title="Copy the text" detail="The written pattern, to paste elsewhere." disabled={!shown} onClick={() => { close(); void copy(); }} />
          <MenuItem title="Pattern file" detail={errors ? `The text behind this pattern. It has ${errors === 1 ? "1 error" : `${errors} errors`}.` : "The text behind this pattern, to look at or change."} onClick={() => { close(); go("edit"); }} />
          <MenuItem title="How to crochet" detail="From holding the hook to every stitch." onClick={() => { close(); onGuide("all"); }} />
        </>}</Menu>
      </header>
      <input ref={photoInput} type="file" accept="image/*" hidden aria-label="Photo of the original" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { void photo.choose(f); store({}); } }} />

      <div className="panel">
        <section className="pane" hidden={tab !== "overview"} aria-label="Overview">
          {tab === "overview" && (panel ? <Overview id={id} source={source} result={panel} size={wholeSize.current} sound={compiled.ok} share={share} where={where} notes={notes} onEdit={(e) => e && editor.current!.edit(e)} onMake={() => go("make")} onRestart={restart} changed={original !== undefined && source !== original} adapted={reworked} mine={mine} saved={saved} projects={projects} onAnother={another} onOpen={(s) => onOpen(openSaved(s))} onLabel={(label) => store({ label: label || undefined })} onOriginal={toOriginal} steps={steps} at={over ? steps.length : share > 0 ? at : -1} only={only?.part} onOnly={showOnly} onJump={jump} onGuide={onGuide} onNote={note} /> : empty)}
        </section>
        <section className="pane" hidden={!making} aria-label="Make">
          {making && (finished || (over && !finished) ? (
            <div className="finished">
              {shown?.pattern && <div className="all-made" aria-hidden="true">{piecesOf(shown.pattern, steps, steps.length).slice(0, 8).map((p) => <Shape key={p.part} piece={p} wide={150} high={Math.min(170, 12 * p.counts.length)} />)}</div>}
              <h1>{name} is finished!</h1><p>That was {shown?.pattern?.stitches.filter((s) => s.counted).length.toLocaleString("en")} stitches in all.</p>
              <button type="button" className="primary" aria-label="Add a photo of it" title="Add a photo of it" onClick={() => photoInput.current?.click()}><Icon name="camera" /></button>
              {saved && <button type="button" className="link" onClick={another}>Make another</button>}
              <button type="button" className="link" onClick={() => { setFinished(false); goTo(steps.length - 1); }}>Back to the last step</button></div>
          ) : step && shown ? <Make id={id} pattern={shown.pattern!} steps={steps} index={at} done={done} terms={terms} notes={notes} stage={stage} onGo={goTo} onShow={() => setFit((n) => n + 1)} onNote={note} onGuide={onGuide} onFinish={() => { put({ step: "finished", done: 0 }); setFinished(true); }} /> : empty)}
        </section>
        <section className="pane" hidden={tab !== "read"} aria-label="Read">
          {tab === "read" && (panel ? <Read result={panel} form={form} line={line} steps={steps} notes={notes} sizes={shown!.ast?.sizes} size={shown!.ast?.size} onSize={compiled.ok ? (s) => editor.current!.edit(sizeEdit(source, s)) : undefined} onForm={setForm} onPrint={print ? (charts) => setPrinting({ charts }) : undefined} onGuide={onGuide}
            onLine={(n) => { fromLine(n); editor.current?.reveal(n); showCue(n); }} onMake={(n) => { const to = steps.findIndex((s) => s.source === n); if (to >= 0) goTo(to); go("make"); }} /> : empty)}
        </section>
        <section className="pane edit" data-off={tab !== "edit" || undefined} aria-label="Edit">
          <div className="edit-bar">
            <b className="edit-title">Pattern file</b>
            <button type="button" aria-label="Undo" title="Undo" onClick={() => editor.current?.undo()}><Icon name="undo" /></button>
            <button type="button" aria-label="Redo" title="Redo" onClick={() => editor.current?.redo()}><Icon name="redo" /></button>
            <button type="button" aria-label="Find" title="Find in the text (Ctrl+F)" onClick={() => editor.current?.find()}><Icon name="find" /></button>
            {original !== undefined && source !== original && <button type="button" title="Back to the pattern as it came" onClick={toOriginal}>Undo all</button>}
            <button type="button" aria-label="Copy a report" title="Copy a report of the problems and measurements, to give to an assistant" onClick={() => void report()}><Icon name="report" /></button>
            <button type="button" className="push" aria-pressed={help} aria-label="Help" title="Help" onClick={() => setHelp(!help)}><Icon name="help" /></button>
            <button type="button" className="primary" aria-label="Done" title="Done" onClick={() => go("overview")}><Icon name="check" /></button>
          </div>
          <Editor ref={editor} initial={source} diagnostics={diagnostics} line={picked === undefined ? undefined : line} onChange={changed} onLine={fromLine} />
        </section>
      </div>

      <section className="model" aria-label="Model">
        <Scene engine={engine} label={`3D model of ${name ?? "the pattern"}${size && !making ? `, ${size.x.toFixed(0)} by ${size.y.toFixed(0)} by ${size.z.toFixed(0)} cm` : ""}`} tool={tool} paint={paint} look={step ? (makeLook === "flat" ? "clear" : makeLook) : look} lit={progress?.lit ?? lit} progress={progress} picked={picked} pull={pull} fit={fit} onPick={step ? ignore : pick} onPull={drag} onTurned={setTurned} />
        {step ? <div className="over-stage" ref={setStage} /> : <>
          <div className="stage-tools">
            {tab === "edit" && of === undefined && <button type="button" aria-pressed={tool === "pull"} title="Drag a stitch to pull the fabric into shape" onClick={() => setTool(tool === "pull" ? "turn" : "pull")}>Pull into shape</button>}
            <ViewMenu parts={whole?.ast?.parts} paint={paint} only={of === undefined ? undefined : only?.part} photo={!!photo.url} onPaint={setPaint} onOnly={showOnly} onPhoto={() => photoInput.current?.click()} onRemovePhoto={photo.remove} />
          </div>
        </>}
        <button type="button" className="square narrow-only size-button" aria-label={large ? "Make the model smaller" : "Make the model larger"} onClick={() => { setLarge(!large); setFit(fit + 1); }}><Icon name={large ? "small" : "large"} /></button>
        <div className="tools">
          {turned && <button type="button" className="turn-back square" aria-label="Turn back" title="Turn back" onClick={() => setFit(fit + 1)}><Icon name="centre" /></button>}
          {of !== undefined && onlyPart && !step && <RowSlider part={onlyPart} only={only!} onChange={showOnly} />}
          {paint === "stitch" && engine.pattern && !step && <Legend pattern={engine.pattern} terms={terms} />}
          {paint === "strain" && !step && <div className="scale"><span>0%</span><i /><span>15% stretch</span>{worst !== undefined && engine.pattern && <button type="button" onClick={() => { pick(worst); engine.turnTo?.(worst); }}>Show the tightest stitch, {Math.round(engine.frame!.strain[worst] * 100)}%</button>}</div>}
        </div>
        {photo.url && <Photo url={photo.url} onRemove={photo.remove} />}
        {!step && <div className="foot">
          {errors > 0 && shown && (compiled.ok ? (
            <button type="button" className="chip error" onClick={() => go("edit")}>{errors === 1 ? "1 error" : `${errors} errors`} {compiled.ast?.inputs.length ? "with other sizes or numbers" : "in other sizes"}.</button>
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
            {size ? <span className={tab === "edit" || partial ? undefined : "unseen"}>{`${sides(size).map((n) => n.toFixed(1)).join(" × ")} cm${partial ? " so far" : ""}`}</span> : shown ? "Settling…" : syncKey && status === "connecting" ? "Connecting…" : "No pattern to show yet"}
            {warnings > 0 && <button type="button" className="link" aria-expanded={telling} onClick={() => setTelling(!telling)}>{warnings === 1 ? "1 warning" : `${warnings} warnings`}</button>}
          </div>
        </div>}
      </section>
      {measuring && compiled.ast && compiled.ast.inputs.length > 0 && <Sheet label="Your measurements" className="measure-sheet" onClose={() => setMeasuring(false)}>
        <h2>Your measurements</h2>
        <p className="soft-text">This pattern is made to measure. Its rows, its size and the yarn it takes follow these numbers.</p>
        {compiled.ast.inputs.map((i) => <Measure key={i.id} input={i} disabled={!compiled.ok} onSet={(v) => editor.current?.edit(inputEdit(source, i.id, v))} />)}
        <p className="soft-text" role="status">{compiled.pattern ? `${compiled.pattern.stitches.filter((s) => s.counted).length.toLocaleString("en")} stitches` : ""}{made ? `, about ${made} cm` : ""}</p>
        <p className="choices"><button type="button" className="primary square" data-focus aria-label="Use these measurements" title="Use these measurements" onClick={() => setMeasuring(false)}><Icon name="check" /></button></p>
      </Sheet>}
      {leaving && <Sheet label="This copy has changes" onClose={() => setLeaving(undefined)}>
        <h2>This copy has changes</h2>
        <p>It is no longer the pattern as {credits.author} wrote it.{credits.license && !credits.license.adapt && ` Its licence, ${credits.license.name}, does not allow passing on a changed version.`}</p>
        <p className="choices">
          {credits.license && !credits.license.adapt ? <button type="button" className="primary" data-focus onClick={() => { const how = leaving; setLeaving(undefined); void send(how, original); }}>Send the original</button>
            : <button type="button" className="primary" data-focus onClick={adapted}>Say so in the copy</button>}
          <button type="button" onClick={() => { const how = leaving; setLeaving(undefined); setMine(true); store({ mine: true }); void send(how, source, true); }}>I am the author</button>
        </p>
      </Sheet>}
      {printing && print && colors && <Print start={printing} source={source} result={compiled} measured={result.measurements} notes={notes} photo={photo.url} picture={() => engine.picture?.(1600)} colors={paperColors(mainYarn(compiled.pattern!))} onClose={() => setPrinting(undefined)} />}
      {help && <Help onClose={() => setHelp(false)} />}
      {notice && <div className="toast" role="alert" onClick={() => { setNotice(undefined); setUndo(undefined); }}>{notice}{undo && <button type="button" aria-label="Undo" title="Undo" onClick={undo.run}><Icon name="undo" /></button>}</div>}
    </div>
  );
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
