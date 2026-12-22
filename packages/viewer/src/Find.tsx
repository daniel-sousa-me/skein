import { guide, GUIDE_IDS, type Terms } from "@skein/core";
import { useEffect, useMemo, useState } from "react";
import { Sheet } from "./ui.js";

/** Something the app can do. `words` are other names that people may look for. */
export interface Action { title: string; detail?: string; words?: string; /** One of many alike, such as every row. The list has one entry for them until somebody types. */ many?: boolean; run(): void }

/** Words that lead to a guide without being in its name. */
const MORE: Record<string, string> = { yo: "yoh wrap", weight: "worsted aran dk thickness label", gauge: "tension swatch", numbers: "brackets count parentheses", top: "loops v where", finish: "ends sew in weave tail", color: "stripes", sew: "attach join pieces", dec: "invisible", spiral: "marker", mr: "magic circle loop adjustable", hold: "tension grip" };
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Finds anything the app can do or explain, by what people call it. */
export function Find({ actions, terms, hint, onGuide, onClose }: { actions: Action[]; terms: Terms; /** Words to try. */ hint: string; onGuide(id: string): void; onClose(): void }) {
  const [text, setText] = useState(""), [at, setAt] = useState(0);
  const all = useMemo<Action[]>(() => [...actions, ...GUIDE_IDS.map((id) => {
    const g = guide(id, terms);
    return { title: `How to: ${g.title}`, words: `stitch learn help ${MORE[id] ?? ""} ${id} ${guide(id, "us").title} ${guide(id, "uk").title} ${guide(id, "pt").title}`, run: () => onGuide(id) };
  })], [actions, terms, onGuide]);
  const asked = plain(text).split(/\s+/).filter((w) => w && !/^(how|to|do|i|the|a|an|can|my|is|what|of|it|this|that|me|want|need|please|made|make|with|for|in|on|own|did|was|am|are)$/.test(w));
  const found = asked.length ? all.map((a, i) => {
    const title = plain(a.title), rest = plain(`${a.detail ?? ""} ${a.words ?? ""}`);
    const score = asked.reduce((n, w) => n + (title.split(/\W+/).some((t) => t.startsWith(w)) ? 3 : rest.split(/\W+/).some((t) => t.startsWith(w)) ? 2 : title.includes(w) ? 1 : 0), 0);
    const hits = asked.filter((w) => `${title} ${rest}`.split(/\W+/).some((t) => t.startsWith(w)) || title.includes(w)).length;
    return { a, i, score: 2 * hits >= asked.length ? score : 0 };
  }).filter((f) => f.score > 0).sort((x, y) => y.score - x.score || x.i - y.i).map((f) => f.a).slice(0, 12) : actions.filter((a) => !a.many);
  useEffect(() => setAt(0), [text]);
  const pick = (a: Action | undefined) => { if (a) { onClose(); a.run(); } };
  return (
    <Sheet label="Find anything" className="find" onClose={onClose}>
      <input type="search" data-focus aria-label="What do you want to do?" placeholder="What do you want to do?" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((n) => Math.max(0, Math.min(found.length - 1, n + (e.key === "ArrowDown" ? 1 : -1)))); }
        if (e.key === "Enter") pick(found[at]);
        if (e.key === "Escape") { e.preventDefault(); onClose(); }
      }} />
      <div className="find-list">
        {found.map((a, i) => <button key={a.title} type="button" className="menu-item" data-at={i === at || undefined} onClick={() => pick(a)}><b>{a.title}</b>{a.detail && <small>{a.detail}</small>}</button>)}
        {!found.length && <p className="soft-text">Nothing by that name. Try another word, such as {hint} or the name of a stitch.</p>}
      </div>
    </Sheet>
  );
}

/** Ctrl+K anywhere, or `/` outside of text. */
export function useFindKey(open: () => void): void {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.("input, textarea, select, .cm-editor");
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing && !document.querySelector("dialog[open]"))) { e.preventDefault(); open(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);
}
