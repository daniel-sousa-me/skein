import { charts, CONVENTIONS, guide, techniques, writtenLines, type CompileResult, type Terms, type WorkStep } from "@skein/core";
import { useEffect, useMemo, useRef } from "react";
import { Charts } from "./Charts.js";
import { change, useSettings, type Notes } from "./store.js";
import { Lines, Said } from "./Phrases.js";
import { Icon, Segmented } from "./ui.js";

export type Form = "text" | "chart" | "counts";
interface Props {
  result: CompileResult; form: Form; line: number | undefined; steps: WorkStep[]; notes: Notes;
  onForm(f: Form): void; onLine(line: number): void; onMake(line: number): void; onGuide(id: string): void;
  sizes: string[] | undefined; size: string | undefined; onSize: ((s: string) => void) | undefined;
  /** Missing while the model is still settling. */
  onPrint: ((charts: boolean) => void) | undefined;
}

/** The pattern to read: written out, as symbol charts, or as a table of its rows. */
export function Read({ result, form, line, steps, notes, sizes, size, onSize, onForm, onLine, onMake, onGuide, onPrint }: Props) {
  const { terms, full } = useSettings();
  const lines = useMemo(() => writtenLines(result, { terms, full }), [result, terms, full]);
  const drawn = useMemo(() => (form === "chart" ? charts(result, { terms }) : []), [form, result, terms]);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.querySelector(".linked")?.scrollIntoView({ block: "nearest" }); }, [line, form]);
  const makes = new Set(steps.map((s) => s.source)), written = new Map<number, string[]>();
  for (const s of steps) if (notes[s.id] && s.source !== undefined) written.set(s.source, [...(written.get(s.source) ?? []), notes[s.id]]);
  return (
    <div className="written">
      <div className="written-bar">
        <Segmented label="Form" value={form} onChange={onForm} options={[{ value: "text", label: "Text" }, { value: "chart", label: "Chart", title: "Every stitch as a symbol" }, { value: "counts", label: "Counts", title: "How many stitches each row has" }]} />
        {form !== "counts" && <select aria-label="Terms" value={form === "text" && !full ? `${terms} short` : terms} onChange={(e) => { const [t, short] = e.target.value.split(" "); change({ terms: t as Terms, ...(form === "text" && { full: !short }) }); }}>
          {(["us", "uk", "pt"] as Terms[]).flatMap((t) => { const name = t === "pt" ? "Português" : `${CONVENTIONS[t].title} terms`; return [<option key={t} value={t}>{name}</option>, ...(form === "text" ? [<option key={`${t} short`} value={`${t} short`}>{name}, {t === "pt" ? "abreviado" : "abbreviated"}</option>] : [])]; })}
        </select>}
        {sizes && <select aria-label="Size to make" title="Size to make" value={size} disabled={!onSize} onChange={(e) => onSize!(e.target.value)}>{sizes.map((s) => <option key={s} value={s}>Size {s}</option>)}</select>}
        <span className="written-tools">
          {form !== "counts" && <button type="button" disabled={!onPrint} aria-label="Print" title={onPrint ? "Print" : "Available when the model has settled, for a pattern without errors"} onClick={() => onPrint?.(form === "chart")}><Icon name="print" /></button>}
        </span>
      </div>
      {form === "chart" && <Charts pattern={result.pattern!} charts={drawn} line={line} onLine={onLine} />}
      {form === "counts" && <Counts result={result} line={line} onLine={onLine} body={body} />}
      {form === "text" && <div className="written-body" ref={body} lang={terms === "pt" ? "pt" : "en"}>
        {lines.map((l, i) => {
          if (!l.text) return null;
          const m = /^(# |## |- )?(.*)$/.exec(l.text)!;
          const Tag = m[1] === "# " ? "h1" : m[1] === "## " ? "h2" : "p";
          const linked = l.source !== undefined && l.source === line;
          const numbered = l.row !== undefined, className = [numbered ? "item round-line" : m[1] === "- " ? "item" : Tag === "p" && l.source !== undefined ? "item plain" : "", linked ? "linked" : ""].join(" ").trim();
          if (l.source === undefined || Tag !== "p") return <Tag key={i} className={className}>{m[2]}</Tag>;
          const does = makes.has(l.source), { row } = l;
          return (
            <div key={i} className={className}>
              <button type="button" onClick={() => onLine(l.source!)}>{row ? <><b>{row.label}</b><span>{l.text.length > 70 ? <Lines phrases={row.phrases} /> : <Said phrases={row.phrases} />}</span><small>{row.count}</small></> : m[2]}</button>
              {does && written.get(l.source)?.map((n, k) => <em key={k} className="read-note" lang="">{n}</em>)}
            </div>
          );
        })}
      </div>}
      {/* Over the end of the text and not in it, so that no line moves under the hand. */}
      {line !== undefined && makes.has(line) && <div className="line-do">
        <button type="button" className="primary" aria-label="Make it from here" title="Make it from here" onClick={() => onMake(line)}><Icon name="right" /></button>
        {helps(result, line).map((g) => <button key={g} type="button" onClick={() => onGuide(g)}>How to: {guide(g, terms).title}</button>)}
      </div>}
    </div>
  );
}

/** What is worth explaining about one line. */
function helps(result: CompileResult, line: number): string[] {
  const p = result.pattern!, made = p.stitches.filter((s) => s.span.line === line).map((s) => s.id), cue = p.cues.find((c) => c.line === line)?.type;
  return made.length ? techniques(p, made).filter((g) => g !== "join").slice(0, 4) : cue === "stuff" || cue === "sew" ? [cue] : [];
}

/** Each row with its stitches, and how many more they are than in the one before. */
function Counts({ result, line, onLine, body }: { result: CompileResult; line: number | undefined; onLine(line: number): void; body: React.RefObject<HTMLDivElement | null> }) {
  const p = result.pattern!, total = p.stitches.filter((s) => s.counted).length;
  const parts = p.parts.filter((q) => !/\[(?!1\])\d+\]$/.test(q.id)), copies = (id: string) => p.parts.filter((q) => q.id.replace(/\[\d+\]$/, "") === id.replace(/\[\d+\]$/, "")).length;
  return (
    <div className="written-body counts" ref={body}>
      <p><b>{total.toLocaleString("en")} stitches</b> in all, without turning chains and joins.</p>
      {parts.map((part) => {
        const counts = part.rows.map((r) => r.stitches.filter((i) => p.stitches[i].counted).length || (r.offers ?? 0)), sum = part.rows.reduce((n, r) => n + r.stitches.filter((i) => p.stitches[i].counted).length, 0), n = copies(part.id);
        return (
          <table key={part.id}>
            <caption>{part.id.replace(/\[\d+\]$/, "").replace(/_/g, " ")}{n > 1 && ` (make ${n})`}{p.parts.length > 1 && <>: {sum.toLocaleString("en")} stitches{n > 1 && " each"}</>}</caption>
            <thead><tr><th scope="col">{part.mode === "rows" ? "Row" : "Round"}</th><th scope="col">Stitches</th><th scope="col">Change</th></tr></thead>
            <tbody>{part.rows.map((r, i) => {
              const at = r.stitches.length ? p.stitches[r.stitches[0]].span.line : undefined, by = i ? counts[i] - counts[i - 1] : 0;
              return <tr key={r.number} className={at !== undefined && at === line ? "linked" : undefined} onClick={at === undefined ? undefined : () => onLine(at)}><td>{at === undefined ? r.number : <button type="button">{r.number}</button>}</td><td>{counts[i]}</td><td>{by ? (by > 0 ? `+${by}` : `−${-by}`) : ""}</td></tr>;
            })}</tbody>
          </table>
        );
      })}
    </div>
  );
}
