import { CONVENTIONS, writtenLines, type CompileResult, type Terms } from "@malha/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { Segmented } from "./ui.js";

interface Props { result: CompileResult; terms: Terms; line: number | undefined; onTerms(t: Terms): void; onLine(line: number): void }

export function Written({ result, terms, line, onTerms, onLine }: Props) {
  const lines = useMemo(() => writtenLines(result, { terms }), [result, terms]);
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
        <button type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>
      </div>
      <div className="written-body" ref={body} lang={terms === "pt" ? "pt" : "en"}>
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
      </div>
    </div>
  );
}
