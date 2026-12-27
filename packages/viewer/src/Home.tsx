import { compile, creditsOf, EXAMPLES, EXTENSION, TITLE, workSteps } from "@skein/core";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { about, day, forget, library, nameOf, projectsOf, type Saved } from "./store.js";
import { readAll } from "./db.js";
import { openAnother, replaceWith, type Opened } from "./initial.js";
import { saveFile } from "./share.js";
import { byline } from "./Credit.js";
import { useInstall } from "./install.js";
import { readPlace } from "./progress.js";
import { piecesOf, Shape } from "./score.js";
import { mainYarn, stageOf } from "./stage.js";
import { Icon, Mark, Menu, MenuItem, Sheet } from "./ui.js";

/** The examples as they stand in the library, by what they are for. */
const SHELVES: readonly (readonly [title: string, keys: readonly string[]])[] = [
  ["Made to measure", ["hat-to-measure", "scarf-to-measure"]],
  ["Toys", ["konqui", "tux", "ferris", "bugdroid", "ball"]],
  ["Flowers", ["raised-dahlia", "layered-rose", "marigold", "five-petal-flower", "aster", "picot-flower-on-stem", "pointed-dahlia", "collar-flower"]],
  ["To wear", ["greek-cap", "tam", "striped-shawl", "bean-cap", "beanie", "belt"]],
  ["Bags and cushions", ["star-bag-bottom", "bolster", "chenille-bag", "ring-purse-base", "tobacco-pouch", "shaded-pillow", "scroll-bag", "ribbon-sprigs", "scroll-border"]],
  ["Squares and blankets", ["ground-star", "granny", "tufted-square", "diamond-stripe", "raised-dots", "blocks-and-loops", "raised-columns"]],
  ["Lace and mats", ["rose-window", "pinwheel-rosette", "sixteen-point-star", "guipure-lozenge", "chair-mat", "leaf-rosette", "antimacassar-circle", "guipure-rosette", "filet"]],
];
/** Patterns that try the program more than they please a crocheter. They show where the program is being worked on. */
const TESTS = new Set(["cat", "bear", "edging", "cup", "swatch-sc", "swatch-dc", "disc", "ruffle"]);
/** They show in development, in a build with `VITE_SHELF=all`, and in any browser where `skein.shelf` is set to `all`. */
const WORKSHOP = import.meta.env.DEV || import.meta.env.VITE_SHELF === "all" || (() => { try { return localStorage.getItem("skein.shelf") === "all"; } catch { return false; } })();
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

interface Props { onSaved(s: Saved): void; onOpen(o: Opened): void; onExample(key: string): void; onText(source: string, edit?: boolean): void; onGuide(id: string): void }

/** The library: the patterns somebody has, how far each one is, and the way to add more. */
export function Home({ onSaved, onOpen, onExample, onText, onGuide }: Props) {
  const [mine, setMine] = useState(library), [gone, setGone] = useState<{ name: string; undo(): void }>(), [adding, setAdding] = useState(false), [over, setOver] = useState(false);
  const examples = useMemo(() => Object.keys(EXAMPLES).filter((k) => WORKSHOP || !TESTS.has(k)).map((key) => {
    const source = EXAMPLES[key], { pattern, ast } = compile(source);
    return { key, test: TESTS.has(key), by: byline(creditsOf(ast!.meta)), name: nameOf(source), about: about(source), stitches: pattern!.stitches.filter((s) => s.counted).length, colors: stageOf(mainYarn(pattern!)) };
  }), []);
  const [problem, setProblem] = useState<string>(), install = useInstall();
  /** A file that may take the place of a pattern, and the pattern that a chosen file is to replace. */
  const [newer, setNewer] = useState<{ text: string; ids: string[]; name: string }>(), [target, setTarget] = useState<Saved>();
  /** Photos of what is finished, which stand for the model on its card. */
  const [photos, setPhotos] = useState<Record<string, string>>({});
  useEffect(() => {
    let urls: string[] = [], gone = false;
    void readAll<Blob>("photos").then((all) => {
      if (gone) return;
      const found: Record<string, string> = {};
      for (const s of mine) { const b = s.finished && all.get(s.id); if (b instanceof Blob) found[s.id] = URL.createObjectURL(b); }
      urls = Object.values(found); setPhotos(found);
    }, () => {});
    return () => { gone = true; for (const u of urls) URL.revokeObjectURL(u); };
  }, [mine]);
  const replace = (f: File | undefined) => { const s = target; setTarget(undefined); if (!f || !s) return; void f.text().then((text) => {
    const t = text.replace(/\r\n?/g, "\n");
    if (!/^\s*part\s+\S/m.test(t)) { setProblem(`This is not in the format that ${TITLE} reads: it has no line that begins with “part”.`); setAdding(true); return; }
    replaceWith(projectsOf(s).map((o) => o.id), t); setMine(library()); setSaid(`${nameOf(t)} is now the newer file. Progress and notes are kept.`);
  }); };
  const [said, setSaid] = useState<string>();
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(undefined), 6000); return () => clearTimeout(t); }, [said]);
  /** Takes a pattern in, or says why not, so that nobody lands on an empty page. */
  const add = useCallback((text: string) => {
    const t = text.replace(/\r\n?/g, "\n");
    if (/^\s*part\s+\S/m.test(t)) {
      // A file with the name of a pattern that is here may be a newer version of it.
      const same = library().filter((o) => nameOf(o.source) === nameOf(t));
      if (same.length && !same.some((o) => o.source.trim() === t.trim())) { setAdding(false); setNewer({ text: t, ids: same.map((o) => o.id), name: nameOf(t) }); return; }
      onText(t); return;
    }
    setProblem(`This is not in the format that ${TITLE} reads: it has no line that begins with “part”. See below for where patterns come from.`); setAdding(true);
  }, [onText]);
  const read = useCallback((f: File | undefined) => { if (f) void f.text().then(add); }, [add]);
  // A file can also be dropped anywhere on the page.
  useEffect(() => {
    const files = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const on = (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true); } }, off = () => setOver(false);
    const drop = (e: DragEvent) => { if (!files(e)) return; e.preventDefault(); setOver(false); read(e.dataTransfer!.files[0]); };
    addEventListener("dragover", on); addEventListener("dragleave", off); addEventListener("drop", drop);
    return () => { removeEventListener("dragover", on); removeEventListener("dragleave", off); removeEventListener("drop", drop); };
  }, [read]);
  const remove = (s: Saved) => { setGone({ name: nameOf(s.source), undo: forget(s.id) }); setMine(library()); };
  /** What each pattern looks like as a small shape, with the rows that are made. */
  const looks = useMemo(() => new Map(mine.map((s): [string, { by: string; colors?: ReturnType<typeof stageOf>; piece?: ReturnType<typeof piecesOf>[number] }] => {
    const result = compile(s.source), { pattern } = result;
    const by = result.ast ? byline(creditsOf(result.ast.meta)) : "";
    if (!result.ok || !pattern) return [s.id, { by }];
    const steps = workSteps(result, { terms: "us" }), place = readPlace(s.id), at = place?.step === "finished" ? steps.length : place ? steps.findIndex((q) => q.id === place.step) : -1;
    const pieces = piecesOf(pattern, steps, at), largest = pieces.reduce((best, p) => (p.counts.length > best.counts.length ? p : best), pieces[0]);
    return [s.id, { by, colors: stageOf(mainYarn(pattern)), piece: pieces.find((p) => p.now) ?? largest }];
  })), [mine]);
  const active = mine.filter((s) => !s.finished), made = mine.filter((s) => s.finished).sort((a, b) => b.finished! - a.finished!);
  const card = (s: Saved, first: boolean) => {
    const look = looks.get(s.id), share = Math.floor((s.share ?? 0) * 100), several = projectsOf(s).length > 1;
    return (
      <li key={s.id} className="staged" style={look?.colors} data-photo={photos[s.id] ? true : undefined}>
        <button type="button" className="card" onClick={() => onSaved(s)}>
          {photos[s.id] ? <img src={photos[s.id]} alt="" width="320" height="320" /> : (s.picture || s.from) && <img src={s.picture ?? `./examples/${s.from}.webp`} alt="" width="320" height="320" />}
          <span className="card-text"><b>{nameOf(s.source)}</b>{(s.label || look?.by) && <span className="by">{s.label || look?.by}</span>}
            <span>{!look?.colors ? "The file has an error" : s.finished ? `Finished on ${day(s.finished)}` : !s.share ? (several ? "Another, not started" : "Not started") : s.where}</span>
            {first && share > 0 && share < 100 && <span className="go-on" title="Continue"><Icon name="right" /></span>}</span>
          {look?.piece && share > 0 && share < 100 && <Shape piece={{ ...look.piece, colors: look.piece.colors.map(() => "currentColor") }} wide={first ? 76 : 44} high={first ? 88 : 56} />}
        </button>
        <Menu label={`More for ${nameOf(s.source)}`} icon="more" side="right">{(close) => <>
          <MenuItem title="Make another" detail="The same pattern from its first stitch, with its own progress and notes." onClick={() => { close(); onOpen(openAnother(s)); }} />
          <MenuItem title="Replace with a newer file" detail="Progress and notes are kept." onClick={() => { close(); setTarget(s); document.querySelector<HTMLInputElement>("#replace-file")?.click(); }} />
          <MenuItem title="Save as a file" onClick={() => { close(); saveFile(s.source); }} />
          <MenuItem title="Remove" onClick={() => { close(); remove(s); }} />
        </>}</Menu>
      </li>
    );
  };
  // What somebody has begun is among their own patterns.
  const fresh = examples.filter((e) => !mine.some((s) => s.from === e.key)), placed = new Set(SHELVES.flatMap(([, keys]) => keys));
  const shelves = [
    ...SHELVES.map(([title, keys]) => [title, keys.flatMap((k) => fresh.filter((e) => e.key === k))] as const),
    ["More examples", fresh.filter((e) => !e.test && !placed.has(e.key))] as const,
    ["Test patterns", fresh.filter((e) => e.test)] as const,
  ];
  return (
    <div className="home" data-over={over || undefined}>
      <header>
        <strong className="brand"><Mark />{TITLE}</strong><span className="title" />
        {install && <button type="button" className="square" aria-label={`Install ${TITLE} on this device`} title={`Install ${TITLE} on this device`} onClick={install}><Icon name="install" /></button>}
        <a className="square" href="./docs/" aria-label="How pattern files are written" title="How pattern files are written"><Icon name="book" /></a>
        <button type="button" className="square" aria-label="How to crochet" title="How to crochet" onClick={() => onGuide("all")}><Icon name="help" /></button>
      </header>
      <main>
        <div className="shelf"><h1>{mine.length ? "Your patterns" : "Crochet it stitch by stitch"}</h1>{mine.length > 0 && <button type="button" className="primary square" aria-label="Add a pattern" title="Add a pattern" onClick={() => setAdding(true)}><Icon name="plus" /></button>}</div>
        {mine.length ? (<>
          {active.length > 0 && <ul className="blanket mine">{active.map((s, i) => card(s, i === 0))}</ul>}
          {made.length > 0 && <><h2>Finished</h2><ul className="blanket made">{made.map((s) => card(s, false))}</ul></>}
        </>        ) : <div className="welcome"><p>Skein shows a crochet pattern as a model, lists what it takes, and counts every stitch with you. Add a pattern of your own, or begin with an example.</p><p><button type="button" className="primary square" aria-label="Add a pattern" title="Add a pattern" onClick={() => setAdding(true)}><Icon name="plus" /></button></p></div>}
        {shelves.map(([title, list]) => list.length > 0 && <Fragment key={title}>
          <h2>{title}</h2>
          <ul className="blanket">{list.map((e) => (
            <li key={e.key} className="staged" style={e.colors}><button type="button" className="card" title={e.about} onClick={() => onExample(e.key)}>
              <img src={`./examples/${e.key}.webp`} alt="" loading="lazy" width="320" height="320" />
              <span className="card-text"><b>{e.name}</b>{e.by && <span className="by">{e.by}</span>}<span>{e.stitches.toLocaleString("en")} stitches</span></span>
            </button></li>
          ))}</ul>
        </Fragment>)}
        <p className="soft-text kept">Patterns, progress and notes stay in this browser. To keep a copy elsewhere, save a pattern as a file.</p>
        <input id="replace-file" type="file" hidden accept={`${EXTENSION},.txt,text/plain`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; replace(f); }} />
        <input id="open-file" type="file" hidden accept={`${EXTENSION},.txt,text/plain`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; read(f); }} />
      </main>
      {adding && <Add problem={problem} onFile={() => document.querySelector<HTMLInputElement>("#open-file")?.click()} onText={add} onNew={() => onText(START, true)} onClose={() => { setAdding(false); setProblem(undefined); }} />}
      {newer && <Sheet label={`You have ${newer.name} already`} onClose={() => setNewer(undefined)}>
        <h2>You have {newer.name} already</h2>
        <p>Is this a newer version of it? Then it can take its place, and your progress and notes stay.</p>
        <p className="choices"><button type="button" className="primary" data-focus onClick={() => { replaceWith(newer.ids, newer.text); setNewer(undefined); setMine(library()); setSaid(`${newer.name} is now the newer file. Progress and notes are kept.`); }}>Replace it</button>
          <button type="button" onClick={() => { const t = newer.text; setNewer(undefined); onText(t); }}>Keep both</button></p>
      </Sheet>}
      {said && <div className="toast" role="status">{said}</div>}
      {gone && <div className="toast" role="alert">{gone.name} was removed. <button type="button" onClick={() => { gone.undo(); setGone(undefined); setMine(library()); }} aria-label="Undo" title="Undo"><Icon name="undo" /></button></div>}
    </div>
  );
}

/** What to say to an assistant. It points to the documentation, which is always the current one. */
function prompt(): string {
  const at = (path: string) => new URL(path, location.href.replace(/[?#].*$/, "")).href;
  return `I would like a crochet pattern written as a Skein file, to open in Skein (${at("./")}).

How to write the file and how to check it is described here: ${at("./docs/assistants.md")}
Read that page and the reference it links to before you write anything. If you cannot open links, tell me, and I will paste the pages.

Run the Skein tools on your file before you give it to me: check it, measure it, render pictures and look at them. The tools are one file in ${at("./docs/skein-skill.zip")}, which is also a skill. If you cannot download it, tell me, and I will give it to you.

The pattern is this one:
`;
}

/** The ways a pattern gets here, and where patterns come from. */
function Add({ problem, onFile, onText, onNew, onClose }: { problem: string | undefined; onFile(): void; onText(text: string): void; onNew(): void; onClose(): void }) {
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
      <p className="soft-text">{TITLE} reads patterns written in its own format. An AI assistant can write one from a pattern you have: give it the instructions, then your pattern, and add what it writes here. The instructions also say how it checks its work with you.</p>
      <p className="choices"><button type="button" onClick={() => void navigator.clipboard.writeText(prompt()).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy the instructions for an assistant"}</button> <a className="link" href="./docs/">Read how pattern files are written</a> <button type="button" className="link" onClick={onNew}>Write one yourself</button></p>
    </Sheet>
  );
}
