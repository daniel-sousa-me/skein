import type { Credits, License } from "@skein/core";
import { Icon } from "./ui.js";

/** What a licence says about each thing somebody may want to do with a pattern. A demand only shows where it is made. */
const FACTS: [key: "share" | "adapt" | "sell" | "credit" | "alike", icon: string, yes: string, no: string][] = [
  ["share", "share", "You may pass copies on", "Copies are not to be passed on"],
  ["adapt", "pen", "You may pass on a changed version", "Changed versions are not to be passed on"],
  ["sell", "coin", "You may sell it", "It is not to be sold"],
  ["credit", "person", "Name the author", ""],
  ["alike", "alike", "Changed versions keep this licence", ""],
];
export function facts(license: License): { key: string; icon: string; text: string; no: boolean }[] {
  return FACTS.filter(([key, , , no]) => license[key] || no).map(([key, icon, yes, no]) => ({ key, icon, text: license[key] ? yes : no, no: !license[key] }));
}

export function host(url: string): string { return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, ""); }
const link = (url: string) => /^https?:\/\/\S+$/.test(url);

/** Who made it, in one short line: for a card. */
export function byline(c: Credits): string { return [c.author, c.licenseText?.replace(/ \d\.\d$/, "")].filter(Boolean).join(" · "); }

/** Who made the pattern, where it comes from, and what its licence allows. */
export function Credit({ credits: c, changed }: { credits: Credits; changed?: boolean }) {
  if (!c.author && !c.licenseText && !c.source) return null;
  return (
    <div className="credit">
      {(c.author || c.source) && <p className="by">{c.author && <>by <b>{c.author}</b></>}{c.source && (link(c.source) ? <a href={c.source} target="_blank" rel="noreferrer" title="Where the pattern was published">{host(c.source)}</a> : <span>{c.source}</span>)}</p>}
      {(c.adapted || (changed && c.author)) && <p className="soft-text">{c.adapted ?? "This copy has changes of your own."}</p>}
      {c.license ? (
        <details className="rights">
          <summary aria-label={`Licence: ${c.license.name}. ${facts(c.license).map((f) => f.text).join(". ")}.`}><b>{c.license.name}</b>{facts(c.license).map((f) => <span key={f.key} className="fact" data-no={f.no || undefined} title={f.text}><Icon name={f.icon} /></span>)}</summary>
          <ul>{facts(c.license).map((f) => <li key={f.key} data-no={f.no || undefined}><span className="fact" data-no={f.no || undefined}><Icon name={f.icon} /></span>{f.text}</li>)}</ul>
          <p className="soft-text">This is about the pattern.{c.license.url && <> <a href={c.license.url} target="_blank" rel="noreferrer">Read the licence</a></>}</p>
        </details>
      ) : c.licenseText && <p className="rights-text"><b>Licence</b> {c.licenseText}</p>}
    </div>
  );
}
