import { charts, CONVENTIONS, writtenLines, type CompileResult, type Terms } from "@skein/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { Charts } from "./Charts.js";
import { Segmented } from "./ui.js";

interface Props { result: CompileResult; terms: Terms; line: number | undefined; onTerms(t: Terms): void; onLine(line: number): void; /** Missing while the model is still settling. */ onPrint: ((charts: boolean) => void) | undefined }

export function Written({ result, terms, line, onTerms, onLine, onPrint }: Props) {
  const lines = useMemo(() => writtenLines(result, { terms }), [result, terms]);
  const [form, setForm] = useState<"text" | "chart">("text"), drawn = useMemo(() => (form === "chart" ? charts(result, { terms }) : []), [form, result, terms]);
  const [copied, setCopied] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.querySelector(".linked")?.scrollIntoView({ block: "nearest" }); }, [line]);
  const copy = async () => {
    await navigator.clipboard.writeText(lines.map((l) => l.text).join("\n") + "\n");
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="written">
      <div className="written-bar">
        <Segmented label="Terms" value={terms} onChange={onTerms} options={(["us", "uk", "pt"] as Terms[]).map((t) => ({ value: t, label: t.toUpperCase(), title: CONVENTIONS[t].title }))} />
        <Segmented label="Form" value={form} onChange={setForm} options={[{ value: "text", label: "Text" }, { value: "chart", label: "Chart", title: "Draw every stitch as a symbol" }]} />
        <span className="written-tools">
          <button type="button" disabled={!onPrint} title={form === "chart" ? "Print the pattern with its charts" : "Print the pattern"} onClick={() => onPrint?.(form === "chart")}>Print</button>
          {form === "text" && <button type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>}
        </span>
      </div>
      {form === "chart" ? <Charts pattern={result.pattern!} charts={drawn} line={line} onLine={onLine} /> : <div className="written-body" ref={body} lang={terms === "pt" ? "pt" : "en"}>
        {lines.map((l, i) => {
          if (!l.text) return null;
          const m = /^(# |## |- )?(.*)$/.exec(l.text)!;
          const Tag = m[1] === "# " ? "h1" : m[1] === "## " ? "h2" : "p";
          const linked = l.source !== undefined && l.source === line;
          const className = [m[1] === "- " ? "item" : "", linked ? "linked" : ""].join(" ").trim();
          return l.source === undefined || Tag !== "p"
            ? <Tag key={i} className={className}>{m[2]}</Tag>
            : <p key={i} className={className}><button type="button" onClick={() => onLine(l.source!)}>{m[2]}</button></p>;
        })}
      </div>}
    </div>
  );
}
