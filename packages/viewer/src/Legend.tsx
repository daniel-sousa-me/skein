import { CONVENTIONS, kindColor, type Pattern, type Terms } from "@skein/core";

const T = "M5 4H19M12 4V21";
/** The signs of crochet charts, as they stand in the model. */
const SIGNS: Record<string, string> = {
  ch: "M4 12a8 4 0 1 0 16 0a8 4 0 1 0 -16 0", slst: "M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0", sc: "M6 5L18 19M18 5L6 19",
  hdc: T, dc: `${T}M8 14L16 10`, tr: `${T}M8 12.5L16 8.5M8 16.5L16 12.5`, dtr: `${T}M8 11L16 7M8 14.5L16 10.5M8 18L16 14`,
};

/** Says which colour and sign each kind of stitch in the pattern has, and how many there are. */
export function Legend({ pattern, terms }: { pattern: Pattern; terms: Terms }) {
  const counts = new Map<string, number>();
  for (const s of pattern.stitches) if (SIGNS[s.kind]) counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1);
  return (
    <ul className="legend" aria-label="Kinds of stitch" lang={terms === "pt" ? "pt" : "en"}>
      {Object.keys(SIGNS).filter((k) => counts.has(k)).map((k) => (
        <li key={k}>
          <svg viewBox="0 0 24 24" fill="none" stroke={`rgb(${kindColor(k).join()})`} strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d={SIGNS[k]} /></svg>
          <span>{CONVENTIONS[terms].names[k]}</span><small>{counts.get(k)}</small>
        </li>
      ))}
    </ul>
  );
}
