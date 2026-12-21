import type { WorkStep } from "@skein/core";
import { useEffect } from "react";

const KEY = "skein.place.";
/** The place in a pattern is kept by the pattern's name, so that it survives small changes to the pattern. */
export function readPlace(name: string): string | undefined {
  try { return localStorage.getItem(KEY + name) ?? undefined; } catch { return undefined; }
}
export function writePlace(name: string, id: string): void {
  try { localStorage.setItem(KEY + name, id); } catch { /* private browsing, or full */ }
}

interface Props { steps: WorkStep[]; index: number; lang: string; onGo(index: number): void; onStop(): void }

/** One row at a time, large enough to read from the lap. */
export function Follow({ steps, index, lang, onGo, onStop }: Props) {
  const step = steps[index], next = steps[index + 1];
  useStayAwake();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!by || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.(".editor, input, select")) return;
      if (steps[index + by]) { e.preventDefault(); onGo(index + by); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [steps, index, onGo]);
  return (
    <section className="follow" aria-label="Row by row">
      <progress value={index} max={steps.length - 1} aria-label="Progress" />
      <div className="follow-head"><b lang={lang}>{step.heading}</b><span>{index + 1} of {steps.length}</span><button type="button" onClick={onStop}>Stop</button></div>
      <p className="follow-now" lang={lang} aria-live="polite">{step.text}</p>
      <p className="follow-next" lang={lang}>{next ? `${next.heading === step.heading ? "" : `${next.heading}: `}${next.text}` : "\u00a0"}</p>
      <div className="follow-go">
        <button type="button" disabled={index === 0} onClick={() => onGo(index - 1)}>Back</button>
        <button type="button" className="primary" disabled={!next} onClick={() => onGo(index + 1)}>{next ? "Done, next" : "Last step"}</button>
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
