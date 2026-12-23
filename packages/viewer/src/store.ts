import type { Look, Terms } from "@skein/core";
import { useSyncExternalStore } from "react";

/** Everything the app remembers stays in this browser. Private browsing, or a full store, only means that it forgets. */
function read<T>(key: string): T | undefined {
  try { return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? undefined; } catch { return undefined; }
}
function write(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

/** A pattern that somebody opened, changed or began to make. */
export interface Saved {
  id: string;
  source: string;
  /** The example it began as. */
  from?: string;
  /** The text as it was added, to go back to. */
  original?: string;
  opened: number;
  /** The model, as a small picture. */
  picture?: string;
  /** How far the work is, from 0 to 1, and where. */
  share?: number;
  where?: string;
  /** Somebody said that the pattern is their own, so that their changes are not another person's pattern adapted. */
  mine?: boolean;
}

const LIBRARY = "skein.library";
export function library(): Saved[] {
  const all = read<Saved[]>(LIBRARY);
  return Array.isArray(all) ? all.filter((s) => s && typeof s.id === "string" && typeof s.source === "string").sort((a, b) => b.opened - a.opened) : [];
}
/** Adds or changes one pattern, and says whether the browser could keep it. */
export function keep(id: string, change: Partial<Saved>): boolean {
  const all = library(), old = all.find((s) => s.id === id);
  if (!old && change.source === undefined) return true;
  return write(LIBRARY, [{ source: "", opened: Date.now(), ...old, ...change, id }, ...all.filter((s) => s.id !== id)]);
}
/** Removes a pattern with its progress and notes, and returns the way back. */
export function forget(id: string): () => void {
  const saved = library().find((s) => s.id === id), kept = new Map<string, string>();
  write(LIBRARY, library().filter((s) => s.id !== id));
  try {
    for (const k of ["place", "time", "notes"].map((k) => `skein.${k}.${id}`)) { const v = localStorage.getItem(k); if (v !== null) kept.set(k, v); localStorage.removeItem(k); }
  } catch { /* nothing is kept */ }
  return () => { if (saved) keep(id, saved); try { for (const [k, v] of kept) localStorage.setItem(k, v); } catch { /* full */ } };
}

export function nameOf(source: string): string { return /^\s*pattern\s+"([^"]+)"/m.exec(source)?.[1] ?? "Untitled"; }
/** What the first line says about the pattern, if it is a comment. */
export function about(source: string): string | undefined { return /^\s*#\s*(\S.*)/.exec(source)?.[1]; }
/** A key for a new pattern. Progress, notes and photos are kept under it, also when the pattern gets another name. */
export function newId(source: string): string {
  const name = nameOf(source), taken = new Set(library().map((s) => s.id));
  let id = name;
  for (let n = 2; taken.has(id); n++) id = `${name} (${n})`;
  return id;
}

/** Earlier versions kept one pattern only. */
export function adoptDraft(examples: Readonly<Record<string, string>>): void {
  try {
    const draft = localStorage.getItem("skein.draft");
    if (!draft) return;
    if (!Object.values(examples).includes(draft)) keep(newId(draft), { source: draft });
    localStorage.removeItem("skein.draft");
  } catch { /* nothing to adopt */ }
}

/** Notes to oneself, by the step they belong to, or `""` for the whole pattern. */
export type Notes = Record<string, string>;
export function readNotes(id: string): Notes { return read<Notes>(`skein.notes.${id}`) ?? {}; }
export function writeNotes(id: string, notes: Notes): void { write(`skein.notes.${id}`, notes); }

export interface Settings { terms: Terms; /** Names in place of abbreviations. */ full: boolean; /** How the model is drawn, and how while making, where single stitches count. */ look: Look; makeLook: Look | "flat"; /** How the rows are written while making: with chart symbols or in words, never both. */ rows: "symbols" | "words"; /** The first steps have been explained. */ shown: boolean }
const SETTINGS = "skein.settings", listeners = new Set<() => void>();
let settings: Settings = { terms: spoken(), full: true, look: "yarn", makeLook: "clear", rows: "symbols", shown: false, ...read<Partial<Settings>>(SETTINGS) };
if (!["us", "uk", "pt"].includes(settings.terms)) settings = { ...settings, terms: "us" };

/** The terms people around here use, until they choose others. */
function spoken(): Terms {
  const l = navigator.language ?? "";
  return /^pt/i.test(l) ? "pt" : /^en-(GB|IE|AU|NZ|ZA|IN)/i.test(l) ? "uk" : "us";
}
export function change(some: Partial<Settings>): void { settings = { ...settings, ...some }; write(SETTINGS, settings); for (const l of listeners) l(); }
export function useSettings(): Settings {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => settings);
}
