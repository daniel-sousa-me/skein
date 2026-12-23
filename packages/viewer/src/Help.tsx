import { Icon } from "./ui.js";
import { REFERENCE } from "@skein/core";
import { useMemo, useRef, type ReactNode } from "react";

/** The reference of the pattern format, beside the text that is being edited. */
export function Help({ onClose }: { onClose(): void }) {
  const blocks = useMemo(() => read(REFERENCE).filter((b) => !b.text.startsWith("**How to work:**")), []), body = useRef<HTMLDivElement>(null);
  const heads = blocks.filter((b) => b.type === "h2");
  return (
    <aside className="help" aria-label="Help with the pattern format">
      <div className="help-bar">
        <select aria-label="Go to" value="" onChange={(e) => body.current?.querySelectorAll("h2")[Number(e.target.value)]?.scrollIntoView()}>
          <option value="" disabled>Go to…</option>
          {heads.map((h, i) => <option key={i} value={i}>{h.text.replace(/`/g, "")}</option>)}
        </select>
        <a className="square" href="./docs/" target="_blank" rel="noreferrer" aria-label="The guide, on a page of its own" title="The guide, on a page of its own"><Icon name="book" /></a>
        <button type="button" className="square" aria-label="Close help" title="Close help" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="help-body" ref={body}>{blocks.map((b, i) => <Block key={i} b={b} />)}</div>
    </aside>
  );
}

type B = { type: "h1" | "h2" | "h3" | "p" | "code"; text: string } | { type: "list" | "table"; text: string; rows: string[] };

/** Only what the reference uses of Markdown. */
function read(text: string): B[] {
  const out: B[] = [], lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], h = /^(#{1,3}) (.*)/.exec(l);
    if (!l.trim()) continue;
    if (h) { out.push({ type: `h${h[1].length}` as "h1", text: h[2] }); continue; }
    const take = (go: (l: string) => boolean) => { const from = i; while (i + 1 < lines.length && go(lines[i + 1])) i++; return lines.slice(from, i + 1); };
    if (l.startsWith("```")) { const code = take((x) => !x.startsWith("```")).slice(1); i++; out.push({ type: "code", text: code.join("\n") }); continue; }
    if (l.startsWith("|")) { out.push({ type: "table", text: "", rows: take((x) => x.startsWith("|")).filter((_, n) => n !== 1) }); continue; }
    if (/^(- |\d+\. )/.test(l)) { out.push({ type: "list", text: "", rows: take((x) => /^(- |\d+\. )/.test(x)).map((x) => x.replace(/^(- |\d+\. )/, "")) }); continue; }
    out.push({ type: "p", text: take((x) => x.trim() !== "" && !/^(#|\||```|- |\d+\. )/.test(x)).join(" ") });
  }
  return out;
}

function Block({ b }: { b: B }) {
  switch (b.type) {
    case "code": return <pre>{b.text}</pre>;
    case "list": return <ul>{b.rows.map((r, i) => <li key={i}>{inline(r)}</li>)}</ul>;
    case "table": return <div className="help-table"><table><tbody>{b.rows.map((r, i) => <tr key={i}>{r.slice(1, -1).split(/(?<!\\)\|/).map((c, k) => (i ? <td key={k}>{inline(c.trim())}</td> : <th key={k}>{inline(c.trim())}</th>))}</tr>)}</tbody></table></div>;
    default: { const Tag = b.type; return <Tag>{inline(b.text)}</Tag>; }
  }
}
function inline(s: string): ReactNode[] {
  return s.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((t, i) => (t.startsWith("`") ? <code key={i}>{t.slice(1, -1)}</code> : t.startsWith("**") ? <b key={i}>{t.slice(2, -2)}</b> : t));
}
