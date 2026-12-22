import { guide, techniques, yarnColor, type Pattern, type Terms, type WorkStep } from "@skein/core";
import { useEffect, useRef, useState } from "react";
import { ColorMap } from "./ColorMap.js";
import { duration, rowWord, shareOf, stepName, useTime } from "./progress.js";
import { markColors } from "./Scene.js";
import { useSpeech } from "./speech.js";
import { change, useSettings, type Notes } from "./store.js";

interface Props {
  id: string; pattern: Pattern; steps: WorkStep[]; index: number; done: number; terms: Terms; notes: Notes;
  onGo(index: number, done?: number): void; onNote(step: string, text: string): void; onGuide(id: string): void; onFinish(): void;
}

/** One row at a time, large enough to read from the lap, with a counter to go through it stitch by stitch. */
export function Make({ id, pattern, steps, index, done, terms, notes, onGo, onNote, onGuide, onFinish }: Props) {
  const lang = terms === "pt" ? "pt" : "en", [aloud, setAloud] = useState(false), [writing, setWriting] = useState(false), { shown } = useSettings();
  const step = steps[index], next = steps[index + 1], { moves } = step;
  const move = moves[done], after = moves[done + 1], counts = moves.length > 0, word = rowWord(pattern, step);
  /** Where a jump to another row began, for whoever tapped it by mistake. */
  const left = useRef<{ index: number; done: number; to: number }>(undefined);
  const row = (by: number) => { left.current = { index, done, to: index + by }; if (steps[index + by]) onGo(index + by); else if (by > 0) onFinish(); };
  const forward = () => {
    if (!shown) change({ shown: true });
    if (done >= moves.length) { row(1); return; }
    // A buzz says that the row is full, without a look at the screen.
    if (done + 1 === moves.length) navigator.vibrate?.(60);
    onGo(index, done + 1);
  };
  const back = () => { const from = left.current; left.current = undefined; if (from && from.to === index && done === 0) onGo(from.index, from.done); else if (done > 0) onGo(index, done - 1); else if (index > 0) onGo(index - 1, steps[index - 1].moves.length); };
  const spent = useTime(id, `${step.id} ${done}`), share = shareOf(steps, index, done);
  useStayAwake();
  const canSpeak = useSpeech(aloud, step, done, terms);
  useEffect(() => setWriting(false), [step.id]);
  useEffect(() => {
    const act: Record<string, () => void> = { ArrowRight: forward, " ": forward, ArrowLeft: back, ArrowDown: () => row(1), ArrowUp: () => row(-1) };
    // Page turners, worked with a foot, send these.
    act.PageDown = forward; act.PageUp = back;
    const key = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (!act[e.key] || e.ctrlKey || e.metaKey || e.altKey || at.closest?.(".editor, input, select, textarea, dialog") || (e.key === " " && at.closest?.("button"))) return;
      e.preventDefault(); act[e.key]();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });
  const cue = pattern.cues.find((c) => c.line === step.source)?.type;
  const how = counts ? (move ? techniques(pattern, move.stitches) : []) : cue === "stuff" || cue === "sew" ? [cue] : step.id.endsWith(".end") ? ["finish"] : [];
  const headings = [...new Set(steps.map((s) => s.heading))];
  const note = notes[step.id];
  // The count at the end of a row gets a line of its own, and a long row is folded away, as the counter says what comes next.
  const [, words, total] = /^(.*?)(?: \((\d+)\))?$/s.exec(step.text)!, long = counts && words.length > 150;
  const near = move?.stitches[0] ?? step.stitches[0], marks = near === undefined ? undefined : markColors(yarnColor(pattern, near));
  return (
    <section className="follow" aria-label="Make it">
      <progress value={share} aria-label="Progress" />
      <div className="follow-head">
        <select aria-label="Go to a step" value={index} onChange={(e) => onGo(Number(e.target.value))}>
          {headings.map((h) => <optgroup key={h} label={h}>{steps.map((s, i) => (s.heading === h ? <option key={s.id} value={i}>{h}: {stepName(pattern, s)}</option> : null))}</optgroup>)}
        </select>
        <span>{Math.floor(share * 100)}%{spent >= 60e3 && <span title="Time spent on this pattern. Breaks longer than 5 minutes are left out.">, {duration(spent)}</span>}</span>
      </div>
      {long ? <details className="follow-row"><summary>The whole {word}{total && `, ${total} stitches`}</summary><p lang={lang}>{words}</p></details>
        : <p className={counts ? "follow-row" : "follow-row alone"}><span lang={lang}>{words}</span>{total && <small> {total} stitches when done</small>}</p>}
      {counts && <ColorMap pattern={pattern} made={step.stitches} now={move?.stitches ?? []} />}
      {counts && (
        <div className="counter" aria-live="polite">
          <b className="counter-now" lang={lang}>{move && marks && <i className="mark" style={{ background: marks.now }} />}{move ? move.text : `This ${word} is done`}</b>
          <span className="counter-at">{Math.min(done + 1, moves.length)}<small> of {moves.length}</small></span>
          <span className="counter-more">
            {[move?.run && move.run.of < moves.length && `${move.run.at} of ${move.run.of}`, move?.repeat && `repeat ${move.repeat.at} of ${move.repeat.of}`].filter(Boolean).join(", ")}
            {move && <span lang={lang}>{(move.run && move.run.of < moves.length) || move.repeat ? ", " : ""}{after ? `then ${after.text}` : `the last one of this ${word}`}</span>}
          </span>
        </div>
      )}
      {(how.length > 0 || canSpeak || note === undefined) && <div className="follow-help">
        {how.length > 0 && <span>How to:</span>}
        {how.map((g) => <button key={g} type="button" lang={lang} aria-label={`How to: ${guide(g, terms).title}`} onClick={() => onGuide(g)}>{guide(g, terms).title}</button>)}
        {canSpeak && <button type="button" aria-pressed={aloud} title="Say each stitch, with a voice on this device" onClick={() => setAloud(!aloud)}>Read aloud</button>}
        {!note && !writing && <button type="button" className="link" onClick={() => setWriting(true)}>Add a note</button>}
      </div>}
      {(note || writing) && <label className="own-note"><span>Your note</span><textarea autoFocus={writing} rows={2} value={note ?? ""} placeholder="Such as: used a 4 mm hook here" onChange={(e) => onNote(step.id, e.target.value)} onBlur={() => setWriting(false)} /></label>}
      {!shown && counts && <p className="hint">Make the stitch above, then tap <b>Next stitch</b>. On the model it has this colour: <i className="mark" style={{ background: marks?.now }} />, and the rest of the {word} this one: <i className="mark" style={{ background: marks?.row }} />. If you would rather count yourself, make the whole {word} and tap <b>{cap(word)} done</b>. <button type="button" className="link" onClick={() => onGuide("start")}>I have never crocheted before</button></p>}
      <div className="follow-go" data-counts={counts || undefined}>
        <button type="button" disabled={index === 0 && done === 0} onClick={back}>Back</button>
        {counts && done < moves.length && <button type="button" className="primary" onClick={forward}>Next stitch</button>}
        {counts && done >= moves.length ? <button type="button" className="primary" onClick={() => row(1)}>{next ? `Next ${rowWord(pattern, next)}` : "Finish"}</button>
          : <button type="button" className={counts ? undefined : "primary"} onClick={() => { if (!shown) change({ shown: true }); row(1); }}>{counts ? `${cap(word)} done` : next ? "Done" : "Finish"}</button>}
      </div>
    </section>
  );
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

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
