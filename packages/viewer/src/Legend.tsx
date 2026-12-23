import { CONVENTIONS, kindColor, type Pattern, type Terms } from "@skein/core";

const T = "M5 4H19M12 4V21";
/** The signs of crochet charts, as they stand in the model. */
const SIGNS: Record<string, string> = {
  ch: "M4 12a8 4 0 1 0 16 0a8 4 0 1 0 -16 0", slst: "M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0", sc: "M6 5L18 19M18 5L6 19",
  hdc: T, dc: `${T}M8 14L16 10`, tr: `${T}M8 12.5L16 8.5M8 16.5L16 12.5`, dtr: `${T}M8 11L16 7M8 14.5L16 10.5M8 18L16 14`,
  esc: "M6 3L18 14M18 3L6 14M12 9V17M10 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", ehdc: "M5 4H19M12 4V17M10 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0", edc: "M5 4H19M12 4V17M8 12L16 8M10 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
  inc: "M12 21L5 5M12 21L19 5M5.500 13.500L12 11M18.500 13.500L12 11", dec: "M12 3L5 20M12 3L19 20M5.500 11L12 13.500M18.500 11L12 13.500", mr: "M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14", ring: "M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14",
  rsc: "M6 9L18 21M18 9L6 21M6 5q3 -4 6 0t6 0",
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

/** The chart sign of a stitch, or nothing for what has none. */
export function StitchSign({ kind }: { kind: string }) {
  return SIGNS[kind] ? <svg className="stitch-sign" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SIGNS[kind]} /></svg> : null;
}
