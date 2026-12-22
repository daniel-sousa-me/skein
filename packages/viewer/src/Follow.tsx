import type { Pattern, Terms, WorkStep } from "@skein/core";
import { useEffect, useRef, useState } from "react";
import { ColorMap } from "./ColorMap.js";
import { useSpeech } from "./speech.js";

const KEY = "skein.place.";
/** The step, and how many of its moves are done. */
export interface Place { step: string; done: number }

/** The place in a pattern is kept by the pattern's name, so that it survives small changes to the pattern. */
export function readPlace(name: string): Place | undefined {
  try {
    const p = JSON.parse(localStorage.getItem(KEY + name) ?? "null") as Partial<Place> | null;
    return typeof p?.step === "string" && Number.isInteger(p.done) && p.done! >= 0 ? { step: p.step, done: p.done! } : undefined;
  } catch { return undefined; }
}
export function writePlace(name: string, place: Place): void {
  try { localStorage.setItem(KEY + name, JSON.stringify(place)); } catch { /* private browsing, or full */ }
}

/** Pauses longer than this are breaks, and do not count. */
const BREAK = 5 * 60e3;
export function readTime(name: string): number {
  try { const t = Number(localStorage.getItem(`skein.time.${name}`)); return t > 0 && t < 1e12 ? t : 0; } catch { return 0; }
}
export function duration(ms: number): string {
  const min = Math.floor(ms / 60e3);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}
/** Adds up the time between one step and the next, by the pattern's name. */
function useTime(name: string, at: string): number {
  const last = useRef<{ name: string; at: string; when: number }>(undefined), [total, setTotal] = useState(() => readTime(name));
  useEffect(() => {
    const when = Date.now(), before = last.current;
    last.current = { name, at, when };
    if (!before || before.name !== name || before.at === at) return;
    const sum = readTime(name) + (when - before.when < BREAK ? when - before.when : 0);
    try { localStorage.setItem(`skein.time.${name}`, String(sum)); } catch { /* private browsing, or full */ }
    setTotal(sum);
  }, [name, at]);
  return total;
}

interface Props { pattern: Pattern; steps: WorkStep[]; index: number; done: number; terms: Terms; onGo(index: number, done?: number): void; onStop(): void }

/** One row at a time, large enough to read from the lap, with a counter to go through it stitch by stitch. */
export function Follow({ pattern, steps, index, done, terms, onGo, onStop }: Props) {
  const lang = terms === "pt" ? "pt" : "en", [aloud, setAloud] = useState(false);
  const step = steps[index], next = steps[index + 1], { moves } = step;
  const move = moves[done], after = moves[done + 1], counts = moves.length > 0;
  const row = (by: number) => { if (steps[index + by]) onGo(index + by); };
  const forward = () => {
    if (done >= moves.length) { row(1); return; }
    // A buzz says that the row is full, without a look at the screen.
    if (done + 1 === moves.length) navigator.vibrate?.(60);
    onGo(index, done + 1);
  };
  const back = () => { if (done > 0) onGo(index, done - 1); else if (index > 0) onGo(index - 1, steps[index - 1].moves.length); };
  const spent = useTime(pattern.name, `${step.id} ${done}`);
  useStayAwake();
  const canSpeak = useSpeech(aloud, step, done, terms);
  useEffect(() => {
    const act: Record<string, () => void> = { ArrowRight: forward, " ": forward, ArrowLeft: back, ArrowDown: () => row(1), ArrowUp: () => row(-1) };
    // Page turners, worked with a foot, send these.
    act.PageDown = forward; act.PageUp = back;
    const key = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (!act[e.key] || e.ctrlKey || e.metaKey || e.altKey || at.closest?.(".editor, input, select") || (e.key === " " && at.closest?.("button"))) return;
      e.preventDefault(); act[e.key]();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });
  return (
    <section className="follow" aria-label="Row by row">
      <progress value={index + (counts ? done / moves.length : 0)} max={steps.length} aria-label="Progress" />
      <div className="follow-head"><b lang={lang}>{step.heading}</b><span>Step {index + 1} of {steps.length}{spent >= 60e3 && <span title="Time spent on this pattern. Breaks longer than 5 minutes are left out.">, {duration(spent)}</span>}</span>{canSpeak && <button type="button" aria-pressed={aloud} title="Say each stitch, with a voice on this device" onClick={() => setAloud(!aloud)}>Read aloud</button>}<button type="button" onClick={onStop}>Stop</button></div>
      <p className={counts ? "follow-row" : "follow-row alone"} lang={lang}>{step.text}</p>
      {counts && <ColorMap pattern={pattern} made={step.stitches} now={move?.stitches ?? []} />}
      {counts && (
        <div className="counter" aria-live="polite">
          <b className="counter-now" lang={lang}>{move ? move.text : "Row done"}</b>
          <span className="counter-at">{Math.min(done + 1, moves.length)}<small> / {moves.length}</small></span>
          <span className="counter-more">
            {[move?.run && `${move.run.at} of ${move.run.of}`, move?.repeat && `repeat ${move.repeat.at} of ${move.repeat.of}`].filter(Boolean).join(", ")}
            {move && <span lang={lang}>{move.run || move.repeat ? ", " : ""}{after ? `then ${after.text}` : "last one"}</span>}
          </span>
        </div>
      )}
      <div className="follow-go">
        <button type="button" aria-label="One back" disabled={index === 0 && done === 0} onClick={back}>−1</button>
        <button type="button" className="primary" disabled={!next && done >= moves.length} onClick={forward}>{done < moves.length ? "Next stitch" : next ? "Next row" : "All done"}</button>
      </div>
      <div className="follow-rows">
        <button type="button" disabled={index === 0} onClick={() => row(-1)}>Row back</button>
        <button type="button" disabled={!next} onClick={() => row(1)}>Skip to next row</button>
      </div>
    </section>
  );
}

/** Hands are full of yarn, so the screen stays on where the browser allows it. */
function useStayAwake(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined, over = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try { const l = await navigator.wakeLock?.request("screen"); if (over) void l?.release(); else lock = l; } catch { /* low battery, for example */ }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => { over = true; document.removeEventListener("visibilitychange", ask); void lock?.release(); };
  }, []);
}
