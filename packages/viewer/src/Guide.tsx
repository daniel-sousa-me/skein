import { guide, GUIDE_IDS, STITCH_DEFS, type Terms } from "@skein/core";
import { Sheet } from "./ui.js";

const GROUPS: [title: string, level: 1 | 2 | 3][] = [["The basics", 1], ["Next steps", 2], ["For later", 3]];
const TERMS: Record<Terms, string> = { us: "US terms", uk: "UK terms", pt: "Portuguese terms" };

/** How to make one stitch, in steps, or the list of all of them. */
export function GuideSheet({ id, terms, onOpen, onClose }: { id: string; terms: Terms; onOpen(id: string): void; onClose(): void }) {
  const lang = terms === "pt" ? "pt" : "en";
  if (id === "all") return (
    <Sheet label="Stitch guide" onClose={onClose}>
      <h2>Stitch guide</h2>
      <p className="soft-text">How to make each stitch, in {TERMS[terms]}.</p>
      {GROUPS.map(([title, level]) => (
        <section key={level}>
          <h3>{title}</h3>
          <div className="chips" lang={lang}>{GUIDE_IDS.map((g) => guide(g, terms)).filter((g) => g.level === level).map((g) => <button key={g.id} type="button" onClick={() => onOpen(g.id)}>{g.title}</button>)}</div>
        </section>
      ))}
    </Sheet>
  );
  const g = guide(id, terms), short = Object.hasOwn(STITCH_DEFS, id) ? STITCH_DEFS[id].terms[terms] : undefined;
  return (
    <Sheet label={g.title} onClose={onClose}>
      <div lang={lang}>
        <h2>{g.title}{short && <small className="abbreviation">{short}</small>}</h2>
        <ol className="guide-steps">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        {g.note && <p className="guide-note">{g.note}</p>}
      </div>
      <p className="guide-links">
        {/* Only the name of the stitch goes to the other site, and only on a tap. */}
        <a className="button" target="_blank" rel="noreferrer" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${lang === "pt" ? "croché como fazer" : "crochet how to"} ${g.title}${terms === "uk" ? " UK terms" : ""}`)}`}>Find a video on YouTube</a>
        <button type="button" onClick={() => onOpen("all")}>All stitches</button>
      </p>
    </Sheet>
  );
}
