import { guide, GUIDE_IDS, STITCH_DEFS, type Terms } from "@skein/core";
import { Fragment, type ReactNode } from "react";
import { HookPicture, MOMENTS, say } from "./HookPicture.js";
import { StitchSign } from "./Legend.js";
import { change } from "./store.js";
import { Sheet } from "./ui.js";

/** From the bare hook to a first piece, in this order. */
const FIRST = ["hold", "yo", "knot", "ch", "mr", "sc", "top", "inc", "dec", "numbers"];
/** Words in the steps that have a guide of their own. */
const WORDS: [string, RegExp][] = [["yo", /yarn over|fio por cima/i], ["top", /\bthe V\b|\bdo V\b/], ["knot", /slip knot|nó corrediço/i]];

/** By what they are about. Whatever is in no group is under the last. */
const GROUPS: [title: string, ids: string[]][] = [
  ["Stitches, from short to tall", ["slst", "sc", "esc", "hdc", "ehdc", "dc", "edc", "tr", "dtr", "rsc"]],
  ["Into other places", ["ring", "space", "blo", "flo", "frontPost", "backPost", "spike"]],
  ["Textures", ["cluster", "bobble", "popcorn", "puff", "cable"]],
  ["Rows and rounds", ["turn", "join", "spiral", "color"]],
  ["Yarn, size and finishing", ["weight", "gauge", "stuff", "sew", "finish"]],
];
const REST = GUIDE_IDS.filter((g) => !FIRST.includes(g) && !GROUPS.some(([, ids]) => ids.includes(g)));
const TERMS: Record<Terms, string> = { us: "as in the US", uk: "as in the UK", pt: "em português" };

/** How to make one stitch, in steps, or the list of all of them. */
export function GuideSheet({ id, also = [], terms, onOpen, onClose }: { id: string; /** Other things that the same stitch needs. */ also?: string[]; terms: Terms; onOpen(id: string): void; onClose(): void }) {
  const lang = terms === "pt" ? "pt" : "en";
  if (id === "all") return (
    <Sheet label="How to crochet" onClose={onClose}>
      <h2>How to crochet</h2>
      <label className="field">Names of stitches<select value={terms} onChange={(e) => change({ terms: e.target.value as Terms })}>{(Object.keys(TERMS) as Terms[]).map((t) => <option key={t} value={t}>{TERMS[t]}</option>)}</select></label>
      <h3>From the start, in order</h3>
      <div className="guide-grid" lang={lang}>{FIRST.map((g, i) => <button key={g} type="button" onClick={() => onOpen(g)}><b>{i + 1}.</b> <span>{guide(g, terms).title}</span></button>)}</div>
      {GROUPS.map(([title, ids], i) => (
        <section key={title}>
          <h3>{title}</h3>
          <div className="guide-grid" lang={lang}>{[...ids, ...(i === GROUPS.length - 1 ? REST : [])].map((g) => <button key={g} type="button" onClick={() => onOpen(g)}><StitchSign kind={g} /><span>{guide(g, terms).title}</span></button>)}</div>
        </section>
      ))}
    </Sheet>
  );
  const at = FIRST.indexOf(id), after = at >= 0 ? FIRST[at + 1] : undefined, moments = MOMENTS[id];
  const g = guide(id, terms), short = Object.hasOwn(STITCH_DEFS, id) ? STITCH_DEFS[id].terms[terms] : undefined;
  return (
    <Sheet label={g.title} onClose={onClose}>
      <div lang={lang}>
        <h2>{g.title}{short && <small className="abbreviation">{short}</small>}</h2>
        <ol className="guide-steps">{g.steps.map((s, i) => <li key={s}><span>{linked(s, id, onOpen)}</span>{moments?.[i] && <figure>{moments[i]!.map((m, k) => <HookPicture key={k} m={m} label={say(m)} />)}</figure>}</li>)}</ol>
        {g.note && <p className="guide-note">{g.note}</p>}
      </div>
      {also.length > 0 && <p className="chips"><span>Also in this stitch:</span>{also.map((a) => <button key={a} type="button" lang={lang} onClick={() => onOpen(a)}>{guide(a, terms).title}</button>)}</p>}
      <p className="guide-links">
        {/* Only the name of the stitch goes to the other site, and only on a tap. */}
        <a className="button" target="_blank" rel="noreferrer" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${lang === "pt" ? "croché como fazer" : "crochet how to"} ${g.title}${terms === "uk" ? " UK terms" : ""}`)}`}>Find a video on YouTube</a>
        {after && <button type="button" onClick={() => onOpen(after)}>Next: {guide(after, terms).title}</button>}
        <button type="button" onClick={() => onOpen("all")}>How to crochet</button>
      </p>
    </Sheet>
  );
}

/** Makes the first of each known word lead to its guide. */
function linked(text: string, own: string, onOpen: (id: string) => void): ReactNode {
  for (const [id, re] of WORDS) {
    const m = id === own ? null : re.exec(text);
    if (m) return <Fragment>{linked(text.slice(0, m.index), own, onOpen)}<button type="button" className="link" onClick={() => onOpen(id)}>{m[0]}</button>{text.slice(m.index + m[0].length)}</Fragment>;
  }
  return text;
}
