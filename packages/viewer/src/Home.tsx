import { compile, EXAMPLES, EXTENSION, levelOf, TITLE } from "@skein/core";
import { useCallback, useMemo, useState } from "react";
import { Find, useFindKey, type Action } from "./Find.js";
import { LEVELS } from "./Overview.js";
import { about, forget, library, nameOf, useSettings, type Saved } from "./store.js";
import { Icon, Menu, MenuItem } from "./ui.js";

const PRACTICE = new Set(["disc", "swatch-sc", "swatch-dc", "ruffle"]);
/** The easiest to recognise first. */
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

/** Everything there is to make: what is on the hook, and what could be next. */
export function Home({ onSaved, onExample, onText, onGuide }: Props) {
  const { terms } = useSettings(), [mine, setMine] = useState(library), [gone, setGone] = useState<{ name: string; undo(): void }>(), [finding, setFinding] = useState(false);
  const examples = useMemo(() => ORDER.filter((k) => EXAMPLES[k]).concat(Object.keys(EXAMPLES).filter((k) => !ORDER.includes(k))).map((key) => {
    const source = EXAMPLES[key], { pattern } = compile(source);
    return { key, source, name: nameOf(source), about: about(source), level: levelOf(pattern!), stitches: pattern!.stitches.filter((s) => s.counted).length };
  }), []);
  const choose = () => document.querySelector<HTMLInputElement>("#open-file")?.click();
  const find = useCallback(() => setFinding(true), []);
  useFindKey(find);
  const actions: Action[] = [
    ...mine.map((s) => ({ title: `Open ${nameOf(s.source)}`, detail: "One of your patterns", words: "continue resume project", run: () => onSaved(s) })),
    ...examples.map((e) => ({ title: `Make: ${e.name}`, detail: e.about, words: `example pattern begin ${e.key}`, run: () => onExample(e.key) })),
    { title: "Stitch guide", detail: "How to make each stitch", words: "learn beginner tutorial help abbreviations glossary", run: () => onGuide("all") },
    { title: "First steps", detail: "For those who have never crocheted", words: "beginner start learn new help hold", run: () => onGuide("start") },
    { title: "Open a pattern file", detail: `A file that ends in ${EXTENSION}`, words: "load upload disk", run: choose },
    { title: "Write a pattern", detail: "In the format of this app", words: "new create design blank", run: () => onText(START, true) },
  ];
  // What somebody has begun is among their own patterns.
  const fresh = examples.filter((e) => !mine.some((s) => s.from === e.key));
  const card = (e: (typeof examples)[number]) => (
    <li key={e.key}><button type="button" className="card" onClick={() => onExample(e.key)}>
      <img src={`./examples/${e.key}.webp`} alt="" loading="lazy" width="320" height="320" />
      <b>{e.name}</b><span>{e.about}</span>{e.key === "ball" && !mine.length && <span className="tag">Best to begin with</span>}<small>{LEVELS[e.level]}, {e.stitches.toLocaleString("en")} stitches</small>
    </button></li>
  );
  return (
    <div className="home">
      <header>
        <strong className="brand">{TITLE}</strong><span className="title" />
        <button type="button" onClick={() => onGuide("all")}>Stitch guide</button>
        <button type="button" aria-label="Find anything" title="Find anything (Ctrl+K)" className="find-button" onClick={find}><Icon name="search" /><span>Find anything</span></button>
      </header>
      <main>
        {mine.length ? <>
          <h1>Your patterns</h1>
          <ul className="cards mine">{mine.map((s) => (
            <li key={s.id}>
              <button type="button" className="card" onClick={() => onSaved(s)}>
                {s.picture || s.from ? <img src={s.picture ?? `./examples/${s.from}.webp`} alt="" width="320" height="320" /> : <i className="no-picture" />}
                <b>{nameOf(s.source)}</b>
                <span>{s.share === undefined || s.share === 0 ? "Not started" : s.share >= 1 ? "Finished" : s.where}</span>
                <progress value={s.share ?? 0} aria-label={`${Math.floor((s.share ?? 0) * 100)}% done`} />
              </button>
              <Menu label={`More for ${nameOf(s.source)}`} icon="more" side="right">{(close) => <MenuItem title="Remove from your patterns" onClick={() => { close(); setGone({ name: nameOf(s.source), undo: forget(s.id) }); setMine(library()); }} />}</Menu>
            </li>
          ))}</ul>
          {mine.every((s) => !s.share) && <p><button type="button" className="link" onClick={() => onGuide("start")}>I have never crocheted before</button></p>}
        </> : <div className="welcome">
          <h1>Make something by the stitch</h1>
          <p>Pick a pattern. Skein shows you what it looks like, what you need, and each stitch as you make it, on a model that grows with your work.</p>
          <p><button type="button" onClick={() => onGuide("start")}>I have never crocheted before</button></p>
        </div>}
        <h2>{mine.length ? "More to make" : "Patterns to make"}</h2>
        <ul className="cards">{fresh.filter((e) => !PRACTICE.has(e.key)).map(card)}</ul>
        {fresh.some((e) => PRACTICE.has(e.key)) && <><h2>Small pieces to practise on</h2><ul className="cards">{fresh.filter((e) => PRACTICE.has(e.key)).map(card)}</ul></>}
        <h2>Bring your own</h2>
        <p className="own-pattern">
          <label className="button">Open a pattern file<input id="open-file" type="file" accept={`${EXTENSION},.txt,text/plain`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then((t) => onText(t.replace(/\r\n?/g, "\n"))); }} /></label>
          <button type="button" onClick={() => onText(START, true)}>Write a pattern</button>
        </p>
        <p className="soft-text">Patterns, progress and notes stay in this browser. To keep a copy elsewhere, save a pattern as a file.</p>
      </main>
      {gone && <div className="toast" role="alert">{gone.name} was removed. <button type="button" onClick={() => { gone.undo(); setGone(undefined); setMine(library()); }}>Undo</button></div>}
      {finding && <Find actions={actions} terms={terms} onGuide={onGuide} onClose={() => setFinding(false)} />}
    </div>
  );
}
