import { compile, EXAMPLES, EXTENSION, REFERENCE, TITLE } from "@skein/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Find, useFindKey, type Action } from "./Find.js";
import { about, forget, library, nameOf, useSettings, type Saved } from "./store.js";
import { saveFile } from "./share.js";
import { Icon, Menu, MenuItem, Sheet } from "./ui.js";

/** The order of the examples. */
const ORDER = ["ball", "bear", "cat", "granny", "beanie", "cup", "swatch-sc", "swatch-dc", "disc", "ruffle"];
export const START = `# A new pattern. Say here what it is.
pattern "My pattern"
yarn main: worsted #c8553d
hook 3.5mm
gauge 20 sc x 22 rows = 10cm

part piece (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
`;

interface Props { onSaved(s: Saved): void; onExample(key: string): void; onText(source: string, edit?: boolean): void; onGuide(id: string): void }

/** The library: the patterns somebody has, how far each one is, and the way to add more. */
export function Home({ onSaved, onExample, onText, onGuide }: Props) {
  const { terms } = useSettings(), [mine, setMine] = useState(library), [gone, setGone] = useState<{ name: string; undo(): void }>(), [finding, setFinding] = useState(false), [adding, setAdding] = useState(false), [over, setOver] = useState(false);
  const examples = useMemo(() => ORDER.filter((k) => EXAMPLES[k]).concat(Object.keys(EXAMPLES).filter((k) => !ORDER.includes(k))).map((key) => {
    const source = EXAMPLES[key], { pattern } = compile(source);
    return { key, name: nameOf(source), about: about(source), stitches: pattern!.stitches.filter((s) => s.counted).length };
  }), []);
  const [problem, setProblem] = useState<string>();
  /** Takes a pattern in, or says why not, so that nobody lands on an empty page. */
  const add = useCallback((text: string) => {
    const t = text.replace(/\r\n?/g, "\n");
    if (/^\s*part\s+\S/m.test(t)) { onText(t); return; }
    setProblem(`This is not in the format that ${TITLE} reads: it has no line that begins with “part”. See below for where patterns come from.`); setAdding(true);
  }, [onText]);
  const read = useCallback((f: File | undefined) => { if (f) void f.text().then(add); }, [add]);
  const find = useCallback(() => setFinding(true), []);
  useFindKey(find);
  // A file can also be dropped anywhere on the page.
  useEffect(() => {
    const files = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const on = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true); } }, off = () => setOver(false);
    const drop = (e: DragEvent) => { if (!files(e)) return; e.preventDefault(); setOver(false); read(e.dataTransfer!.files[0]); };
    addEventListener("dragover", on); addEventListener("dragleave", off); addEventListener("drop", drop);
    return () => { removeEventListener("dragover", on); removeEventListener("dragleave", off); removeEventListener("drop", drop); };
  }, [read]);
  const remove = (s: Saved) => { setGone({ name: nameOf(s.source), undo: forget(s.id) }); setMine(library()); };
  const broken = useMemo(() => new Set(mine.filter((s) => !compile(s.source).ok).map((s) => s.id)), [mine]);
  const actions: Action[] = [
    ...mine.map((s) => ({ title: `Open ${nameOf(s.source)}`, detail: s.where ?? "One of your patterns", words: "continue resume project", run: () => onSaved(s) })),
    { title: "Add a pattern", detail: "From a file, or from its text", words: "open load upload import paste new file disk bring own another", run: () => setAdding(true) },
    ...mine.map((s) => ({ title: `Remove ${nameOf(s.source)}`, detail: "From your patterns. It can be taken back.", words: "delete trash", many: true, run: () => remove(s) })),
    ...examples.map((e) => ({ title: `Example: ${e.name}`, detail: e.about, words: `try pattern ${e.key}`, many: mine.length > 0, run: () => onExample(e.key) })),
    { title: "How to crochet", detail: "From holding the hook to every stitch", words: "stitch guide learn begin beginner start basics first tutorial help abbreviations glossary", run: () => onGuide("all") },
    { title: "Write a pattern", detail: "An empty pattern file, in the format of this app", words: "new create design blank", run: () => onText(START, true) },
  ];
  // What somebody has begun is among their own patterns.
  const fresh = examples.filter((e) => !mine.some((s) => s.from === e.key));
  return (
    <div className="home" data-over={over || undefined}>
      <header>
        <strong className="brand">{TITLE}</strong><span className="title" />
        <button type="button" onClick={() => onGuide("all")}>How to crochet</button>
        <button type="button" aria-label="Find anything" title="Find anything (Ctrl+K)" className="find-button" onClick={find}><Icon name="search" /><span>Find anything</span></button>
      </header>
      <main>
        <div className="shelf"><h1>Your patterns</h1><button type="button" className={mine.length ? undefined : "primary"} onClick={() => setAdding(true)}>Add a pattern</button></div>
        {mine.length ? (
          <ul className="cards mine">{mine.map((s) => (
            <li key={s.id}>
              <button type="button" className="card" onClick={() => onSaved(s)}>
                {s.picture || s.from ? <img src={s.picture ?? `./examples/${s.from}.webp`} alt="" width="320" height="320" /> : <i className="no-picture" />}
                <b>{nameOf(s.source)}</b>
                <span>{broken.has(s.id) ? "The file has an error" : s.share === undefined || s.share === 0 ? "Not started" : s.share >= 1 ? "Finished" : s.where}</span>
                <progress value={s.share ?? 0} aria-label={`${Math.floor((s.share ?? 0) * 100)}% done`} />
              </button>
              <Menu label={`More for ${nameOf(s.source)}`} icon="more" side="right">{(close) => <>
                <MenuItem title="Save as a file" onClick={() => { close(); saveFile(s.source); }} />
                <MenuItem title="Remove" onClick={() => { close(); remove(s); }} />
              </>}</Menu>
            </li>
          ))}</ul>
        ) : <p className="welcome">Skein shows a crochet pattern as a model, lists what it takes, and counts every stitch with you. Patterns you add or begin are kept here, with how far you are. Add one of your own, or begin with an example.</p>}
        {fresh.length > 0 && <>
          <h2>Examples</h2>
          <ul className="cards">{fresh.map((e) => (
            <li key={e.key}><button type="button" className="card" onClick={() => onExample(e.key)}>
              <img src={`./examples/${e.key}.webp`} alt="" loading="lazy" width="320" height="320" />
              <b>{e.name}</b><span>{e.about}</span><small>{e.stitches.toLocaleString("en")} stitches</small>
            </button></li>
          ))}</ul>
        </>}
        <p className="soft-text kept">Patterns, progress and notes stay in this browser. To keep a copy elsewhere, save a pattern as a file.</p>
        <input id="open-file" type="file" hidden accept={`${EXTENSION},.txt,text/plain`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; read(f); }} />
      </main>
      {adding && <Add problem={problem} onFile={() => document.querySelector<HTMLInputElement>("#open-file")?.click()} onText={add} onClose={() => { setAdding(false); setProblem(undefined); }} />}
      {gone && <div className="toast" role="alert">{gone.name} was removed. <button type="button" onClick={() => { gone.undo(); setGone(undefined); setMine(library()); }}>Undo</button></div>}
      {finding && <Find actions={actions} terms={terms} hint="“add”, “remove”" onGuide={onGuide} onClose={() => setFinding(false)} />}
    </div>
  );
}

/** The ways a pattern gets here, and where patterns come from. */
function Add({ problem, onFile, onText, onClose }: { problem: string | undefined; onFile(): void; onText(text: string): void; onClose(): void }) {
  const [text, setText] = useState(""), [copied, setCopied] = useState(false);
  return (
    <Sheet label="Add a pattern" onClose={onClose}>
      <h2>Add a pattern</h2>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <p><button type="button" className="primary" onClick={onFile}>Choose a file</button></p>
      <p className="soft-text">Pattern files end in {EXTENSION}. One can also be dropped on this page.</p>
      <label className="paste">Or paste its text<textarea rows={5} value={text} spellCheck={false} placeholder={'pattern "Ball"\nyarn main: worsted #c8553d\n…'} onChange={(e) => setText(e.target.value)} /></label>
      <p><button type="button" disabled={!text.trim()} onClick={() => onText(text)}>Add this text</button></p>
      <h3>Where patterns come from</h3>
      <p className="soft-text">{TITLE} reads patterns written in its own format. An AI assistant can write one from a pattern you have: give it the description of the format, then your pattern, and add what it writes here.</p>
      <p><button type="button" onClick={() => void navigator.clipboard.writeText(REFERENCE.replace(/\n\*\*How to work:\*\*[^\n]*\n/, "")).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy the description of the format"}</button></p>
    </Sheet>
  );
}
