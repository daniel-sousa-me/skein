import { guide, GUIDE_IDS, STITCH_DEFS, type Terms } from "@skein/core";
import { Fragment, type ReactNode } from "react";
import { HookPicture, MOMENTS, say } from "./HookPicture.js";
import { Sheet } from "./ui.js";

/** What to learn first, in this order. It is enough for the ball. */
const FIRST = ["hold", "yo", "knot", "ch", "mr", "sc", "top", "inc", "dec", "numbers"];
/** Words in the steps that have a guide of their own. */
const WORDS: [string, RegExp][] = [["yo", /yarn over|fio por cima/i], ["top", /\bthe V\b|\bdo V\b/], ["knot", /slip knot|nó corrediço/i]];

const GROUPS: [title: string, level: 1 | 2 | 3][] = [["The basics", 1], ["Next steps", 2], ["For later", 3]];
const TERMS: Record<Terms, string> = { us: "US terms", uk: "UK terms", pt: "Portuguese terms" };

/** How to make one stitch, in steps, or the list of all of them. */
export function GuideSheet({ id, terms, onOpen, onClose }: { id: string; terms: Terms; onOpen(id: string): void; onClose(): void }) {
  const lang = terms === "pt" ? "pt" : "en";
  if (id === "all") return (
    <Sheet label="Stitch guide" onClose={onClose}>
      <h2>Stitch guide</h2>
      <p className="soft-text">How to make each stitch, in {TERMS[terms]}.</p>
      <p><button type="button" onClick={() => onOpen("start")}>New to crochet? First steps</button></p>
      {GROUPS.map(([title, level]) => (
        <section key={level}>
          <h3>{title}</h3>
          <div className="chips" lang={lang}>{GUIDE_IDS.map((g) => guide(g, terms)).filter((g) => g.level === level).map((g) => <button key={g.id} type="button" onClick={() => onOpen(g.id)}>{g.title}</button>)}</div>
        </section>
      ))}
    </Sheet>
  );
  if (id === "start") return (
    <Sheet label="First steps" onClose={onClose}>
      <h2>First steps</h2>
      <p className="soft-text">Take some yarn that is not too thin or dark, and a hook that fits it. Go through these in order. After that you can make the ball, and then the bear.</p>
      <ol className="first-steps" lang={lang}>{FIRST.map((f, i) => <li key={f}><button type="button" onClick={() => onOpen(f)}>{i + 1}. {guide(f, terms).title}</button></li>)}</ol>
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
      <p className="guide-links">
        {/* Only the name of the stitch goes to the other site, and only on a tap. */}
        <a className="button" target="_blank" rel="noreferrer" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${lang === "pt" ? "croché como fazer" : "crochet how to"} ${g.title}${terms === "uk" ? " UK terms" : ""}`)}`}>Find a video on YouTube</a>
        {after && <button type="button" onClick={() => onOpen(after)}>Next: {guide(after, terms).title}</button>}
        <button type="button" onClick={() => onOpen("all")}>All stitches</button>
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
