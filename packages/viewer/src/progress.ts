import type { Pattern, WorkStep } from "@skein/core";
import { useEffect, useRef, useState } from "react";

const KEY = "skein.place.";
/** The step, and how many of its moves are done. */
export interface Place { step: string; done: number }

export function readPlace(id: string): Place | undefined {
  try {
    const p = JSON.parse(localStorage.getItem(KEY + id) ?? "null") as Partial<Place> | null;
    return typeof p?.step === "string" && Number.isInteger(p.done) && p.done! >= 0 ? { step: p.step, done: p.done! } : undefined;
  } catch { return undefined; }
}
export function writePlace(id: string, place: Place): void {
  try { localStorage.setItem(KEY + id, JSON.stringify(place)); } catch { /* private browsing, or full */ }
}
/** Forgets where the work stands, and returns the way back. */
export function clearPlace(id: string): () => void {
  const place = readPlace(id), time = readTime(id);
  try { localStorage.removeItem(KEY + id); localStorage.removeItem(`skein.time.${id}`); } catch { /* nothing is kept */ }
  return () => { if (place) writePlace(id, place); try { localStorage.setItem(`skein.time.${id}`, String(time)); } catch { /* full */ } };
}

/** Pauses longer than this are breaks, and do not count. */
const BREAK = 5 * 60e3;
export function readTime(id: string): number {
  try { const t = Number(localStorage.getItem(`skein.time.${id}`)); return t > 0 && t < 1e12 ? t : 0; } catch { return 0; }
}
export function duration(ms: number): string {
  const min = Math.floor(ms / 60e3);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}
/** Adds up the time between one step and the next. */
export function useTime(id: string, at: string): number {
  const last = useRef<{ id: string; at: string; when: number }>(undefined), [total, setTotal] = useState(() => readTime(id));
  useEffect(() => {
    const when = Date.now(), before = last.current;
    last.current = { id, at, when };
    if (!before || before.id !== id || before.at === at) return;
    const sum = readTime(id) + (when - before.when < BREAK ? when - before.when : 0);
    try { localStorage.setItem(`skein.time.${id}`, String(sum)); } catch { /* private browsing, or full */ }
    setTotal(sum);
  }, [id, at]);
  return total;
}

/** What a step is called: `round 5`, or `sew on` for a step of the finishing. */
export function stepName(pattern: Pattern, step: WorkStep): string {
  const row = /^(.*)\.R(\d+)$/.exec(step.id);
  if (!row) return step.moves.length ? step.text : step.text.length > 48 ? `${step.text.slice(0, 46)}…` : step.text;
  if (row[2] === "0") return "Beginning";
  return `${pattern.parts.find((p) => p.id === row[1])?.mode === "rows" ? "Row" : "Round"} ${row[2]}`;
}
export function rowWord(pattern: Pattern, step: WorkStep): "row" | "round" | "step" {
  if (!step.moves.length) return "step";
  const part = step.id.replace(/\.R\d+$/, "");
  return pattern.parts.find((p) => p.id === part)?.mode === "rows" ? "row" : "round";
}
/** How much is done, by stitches. The finishing counts a little too. */
export function shareOf(steps: WorkStep[], index: number, done: number): number {
  const weight = (s: WorkStep) => s.moves.length || 6, all = steps.reduce((n, s) => n + weight(s), 0);
  return all ? (steps.slice(0, index).reduce((n, s) => n + weight(s), 0) + (steps[index]?.moves.length ? done : 0)) / all : 0;
}
