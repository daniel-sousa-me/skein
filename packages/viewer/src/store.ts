import type { Look, Terms } from "@skein/core";
import { useSyncExternalStore } from "react";
import { readAll, withStore } from "./db.js";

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
  /** The first one that was made of this pattern, when this is another. */
  of?: string;
  /** What this one is called, to tell it from the others: who it is for, or its colour. */
  label?: string;
  /** When the first stitch was made, and the last. */
  started?: number;
  finished?: number;
  /** Somebody said that the pattern is their own, so that their changes are not another person's pattern adapted. */
  mine?: boolean;
}

/** The patterns, as they are in the store. Reading is at once, and writing follows in the background. */
const patterns = new Map<string, Saved>(), LIBRARY = "skein.library";
/** Without the large store, as in some private windows, the small one holds them as before. */
let large = false;
const tabs = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("skein");
if (tabs) tabs.onmessage = (e: MessageEvent<{ id: string; saved?: Saved }>) => { if (e.data.saved) patterns.set(e.data.id, e.data.saved); else patterns.delete(e.data.id); };
const sound = (s: unknown): s is Saved => !!s && typeof (s as Saved).id === "string" && typeof (s as Saved).source === "string";

/** What the large store has not written yet: a pattern by its id, or null for one that was removed. */
const UNWRITTEN = "skein.unwritten", latest = new Map<string, number>();
let turns = 0;
function note(id: string, saved: Saved | null | undefined): void {
  const all = { ...read<Record<string, Saved | null>>(UNWRITTEN) };
  if (saved === undefined) delete all[id]; else all[id] = saved;
  try { if (Object.keys(all).length) localStorage.setItem(UNWRITTEN, JSON.stringify(all)); else localStorage.removeItem(UNWRITTEN); } catch { /* No room: the large store is then the only copy. */ }
}

/** Reads the patterns before anything is shown. */
export async function openLibrary(): Promise<void> {
  try {
    for (const [id, s] of await readAll<Saved>("patterns")) if (sound(s)) patterns.set(id, s);
    large = true;
    // What an earlier page changed last, and could not write in time.
    const left = read<Record<string, Saved | null>>(UNWRITTEN);
    for (const [id, s] of Object.entries(left && typeof left === "object" ? left : {})) if (s === null || sound(s)) store(id, s ?? undefined);
  }
  catch { const kept = read<Saved[]>(LIBRARY); for (const s of Array.isArray(kept) ? kept.filter(sound) : []) patterns.set(s.id, s); }
}
function store(id: string, saved: Saved | undefined): boolean {
  if (saved) patterns.set(id, saved); else patterns.delete(id);
  tabs?.postMessage({ id, saved });
  if (!large) return write(LIBRARY, [...patterns.values()]);
  // The large store writes in the background, and a page that is closed or loaded again at once may be gone before it has.
  // So the change is also noted in the small store, where writing is done when it returns, until the large one has it.
  const turn = ++turns;
  latest.set(id, turn); note(id, saved ?? null);
  void withStore<unknown>("patterns", "readwrite", (s) => (saved ? s.put(saved, id) : s.delete(id)) as IDBRequest<unknown>).then(() => { if (latest.get(id) === turn) { latest.delete(id); note(id, undefined); } }, () => {});
  // Asks the browser not to clear the store when space runs short.
  if (saved && patterns.size === 1) void navigator.storage?.persist?.().catch(() => {});
  return true;
}
export function library(): Saved[] { return [...patterns.values()].sort((a, b) => b.opened - a.opened); }
/** Adds or changes one pattern, and says whether the browser could keep it. */
export function keep(id: string, change: Partial<Saved>): boolean {
  const old = patterns.get(id);
  if (!old && change.source === undefined) return true;
  return store(id, { source: "", opened: Date.now(), ...old, ...change, id });
}
/** Removes a pattern with its progress and notes, and returns the way back. */
export function forget(id: string): () => void {
  const saved = patterns.get(id), kept = new Map<string, string>();
  store(id, undefined);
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

/** All that was made, or is being made, of the same pattern. */
export function projectsOf(s: Saved): Saved[] { const first = s.of ?? s.id; return library().filter((o) => (o.of ?? o.id) === first); }
export function day(when: number): string { return new Date(when).toLocaleDateString(undefined, { day: "numeric", month: "short", ...(new Date(when).getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }); }
