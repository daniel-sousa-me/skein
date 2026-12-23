import { CONVENTIONS, type PhraseKey } from "../data/conventions.js";
import { STITCH_DEFS } from "../data/stitches.js";
import type { Terms } from "./written.js";

/** Written instructions as they are said aloud: `[sc 2, inc] x6 (24)` is "single crochet 2, increase, 6 times, 24". */
export function spoken(text: string, terms: Terms): string {
  const { names, phrases } = CONVENTIONS[terms], words = new Map<string, string>();
  const post = (key: PhraseKey, st: string) => phrases[key].replace(/\{(st|name)\}/, st);
  for (const [kind, def] of Object.entries(STITCH_DEFS)) {
    const short = def.terms[terms], name = names[kind];
    if (!short || !name) continue;
    words.set(short, name);
    words.set(post("frontPost", short), post("frontPostName", name)); words.set(post("backPost", short), post("backPostName", name));
  }
  // The key explains `inc` at length, so only its first word is said.
  for (const [short, long] of [["inc", "incName"], ["dec", "decName"]] as const) words.set(phrases[short], phrases[long].replace(/ \(.*/, ""));
  for (const [short, long] of [["roundKey", "roundName"], ["spaceKey", "spaceName"], ["loopKeyBack", "loopNameBack"], ["loopKeyFront", "loopNameFront"]] as const) words.set(phrases[short], phrases[long]);
  words.set(phrases.stKey.replace(/\(.*/, ""), phrases.stName.replace(/\(.*/, ""));
  words.set("x", terms === "pt" ? "vezes" : "times");

  // Longer abbreviations first, so that `ch-sp` is not read as `ch`.
  const known = [...words.keys()].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return text
    .replace(/\bRnds\b/g, "Rnd")
    .replace(/([\p{L}]+)(\d+)tog\b/gu, (_, st: string, n: string) => `${st} ${n} together`)
    .replace(/(^|[^\p{L}\p{N}])x(\d+)/gu, (_, before: string, n: string) => `${before.trim() ? before : ""}, ${n} x`)
    // `5-dc popcorn` is said as 5 double crochet.
    .replace(new RegExp(`(\\d)-(?=(?:${known})(?![\\p{L}\\p{N}-]))`, "gu"), "$1 ")
    .replace(new RegExp(`(?<![\\p{L}\\p{N}-])(?:${known})(?![\\p{L}\\p{N}-])`, "gu"), (w) => words.get(w)!)
    .replace(/[[\]()]/g, ",").replace(/\s+,/g, ",").replace(/,(\s*,)+/g, ",").replace(/([:.]) ?,/g, "$1 ").replace(/^,\s*|,\s*$/g, "").replace(/\s+/g, " ").replace(/,(?=\S)/g, ", ").trim();
}
