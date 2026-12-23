import { guide, techniques, yarnColor, type Pattern, type Terms, type WorkStep } from "@skein/core";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FlatChart } from "./FlatChart.js";
import { drawable, Signs } from "./Signs.js";
import { Lines, Said } from "./Phrases.js";
import { duration, rowWord, shareOf, useTime } from "./progress.js";
import { markColors } from "./Scene.js";
import { lineOf, piecesOf, Shape, Strip, Tape, useWidth, type Piece } from "./score.js";
import { useSpeech } from "./speech.js";
import { change, useSettings, type Notes } from "./store.js";
import { Icon, Looks, Menu, Sheet } from "./ui.js";

interface Props {
  id: string; pattern: Pattern; steps: WorkStep[]; index: number; done: number; terms: Terms; notes: Notes;
  /** Where to put what belongs on the model. */
  stage: HTMLElement | null;
  onGo(index: number, done?: number): void; onNote(step: string, text: string): void; onGuide(id: string, also?: string[]): void; onFinish(): void;
}
interface Spot { index: number; done: number }

/** The words of a row without its number and its count, which have places of their own. */
function wordsOf(step: WorkStep): { number: string | undefined; words: string; total: string | undefined } {
  if (!step.moves.length) return { number: undefined, words: step.text, total: undefined };
  const [, text, total] = /^(.*?)(?: \((\d+)\))?$/s.exec(step.text)!, row = /\.R(\d+)$/.exec(step.id)?.[1];
  return { number: row === "0" ? undefined : row, words: text.replace(/^[^:([]{1,40}: /, ""), total };
}

/** The whole pattern as a running list. The row in hand is open, and its stitches fill up as they are made. */
export function Make({ id, pattern, steps, index, done, terms, notes, stage, onGo, onNote, onGuide, onFinish }: Props) {
  const lang = terms === "pt" ? "pt" : "en", [aloud, setAloud] = useState(false), [writing, setWriting] = useState(false), [whole, setWhole] = useState(false), { shown, rows: form, makeLook } = useSettings(), signs = form === "symbols";
  const step = steps[index], { moves } = step, counts = moves.length > 0, word = rowWord(pattern, step), full = counts && done >= moves.length;
  const list = useRef<HTMLDivElement>(null), block = useRef<HTMLDivElement>(null), wide = useWidth(list), big = wide > 0 && matchMedia("(min-width: 821px) and (min-height: 561px)").matches;
  const move = moves[done], line = useMemo(() => lineOf(pattern, step), [pattern, step]), pieces = useMemo(() => piecesOf(pattern, steps, index), [pattern, steps, index]);
  const piece = pieces.find((p) => p.now) ?? pieces.filter((p) => p.name === step.heading).pop() ?? pieces[pieces.length - 1];

  /** The place a jump began at, to go back to if it was a mistake. */
  const [left, setLeft] = useState<Spot & { to: number; jump: boolean }>();
  const began = useRef<Spot>({ index, done });
  const begin = () => { if (!shown) change({ shown: true }); };
  const row = (by: number) => { begin(); if (steps[index + by]) { setLeft({ index, done, to: index + by, jump: false }); onGo(index + by); } else if (by > 0) onFinish(); };
  const undo = () => { if (left) { setLeft(undefined); onGo(left.index, left.done); } };
  const jump = (to: number, at = 0) => { if (to === index && at === done) return; setLeft({ index, done, to, jump: true }); onGo(to, at); };
  const forward = () => {
    begin();
    if (done >= moves.length) { row(1); return; }
    setLeft(undefined);
    // A buzz says that the row is full, without a look at the screen.
    if (done + 1 === moves.length) navigator.vibrate?.(60);
    onGo(index, done + 1);
  };
  const back = () => { if (left && !left.jump && left.to === index && done === 0) undo(); else if (done > 0) onGo(index, done - 1); else if (index > 0) onGo(index - 1, steps[index - 1].moves.length); };
  /** To where a mistaken "Round done" was tapped, or to the start of this row, or to the one before. */
  const rowBack = () => { if (left && !left.jump && left.to === index && done === 0) undo(); else if (done > 0) { setLeft({ index, done, to: index, jump: true }); onGo(index, 0); } else if (index > 0) { setLeft(undefined); onGo(index - 1); } };

  const spent = useTime(id, `${step.id} ${done}`), share = shareOf(steps, index, done);
  useStayAwake();
  const canSpeak = useSpeech(aloud, step, done, terms);
  useEffect(() => { setWriting(false); }, [step.id]);
  useEffect(() => {
    // Page turners, worked with a foot, send the page keys.
    const act: Record<string, () => void> = { ArrowRight: forward, " ": forward, PageDown: forward, ArrowLeft: back, PageUp: back, ArrowDown: () => row(1), ArrowUp: rowBack };
    const key = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (!act[e.key] || e.ctrlKey || e.metaKey || e.altKey || at.closest?.(".editor, input, select, textarea, dialog") || (e.key === " " && at.closest?.("button"))) return;
      e.preventDefault(); act[e.key]();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  // The row in hand always comes to rest in the same place, one row from the top. The name of its piece is on the model.
  const [away, setAway] = useState<"up" | "down">(), [top, setTop] = useState(0), first = useRef(true);
  /** Where the list is going while it still moves, so that quick taps do not stop it halfway. */
  const goal = useRef<{ top: number; until: number }>(undefined);
  const settle = useCallback((smooth: boolean) => {
    const at = block.current, before = at?.previousElementSibling as HTMLElement | null;
    if (!at) return;
    const top = at.offsetTop - (list.current!.clientHeight < at.offsetHeight + 60 || before?.classList.contains("part-name") ? 0 : before?.offsetHeight ?? 0);
    goal.current = { top, until: performance.now() + 700 };
    list.current!.scrollTo({ top, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
  }, []);
  useLayoutEffect(() => { if (!wide) return; settle(!first.current && Math.abs(index - began.current.index) < 4); first.current = false; began.current = { index, done }; }, [index, wide, big, form, settle]);
  // In a long row, what is in hand is kept in sight.
  useEffect(() => {
    const l = list.current!, now = block.current?.querySelectorAll<HTMLElement>(":is(.phrases, .open-signs) [data-now]");
    if (!now?.length || away) return;
    const from = goal.current && performance.now() < goal.current.until ? goal.current.top : l.scrollTop, zero = l.getBoundingClientRect().top - l.scrollTop;
    const a = now[0].getBoundingClientRect().top - zero, b = now[now.length - 1].getBoundingClientRect().bottom - zero, top = b + 56 > from + l.clientHeight ? b + 56 - l.clientHeight : a < from ? Math.max(0, a - 56) : from;
    if (top === from) return;
    goal.current = { top, until: performance.now() + 700 };
    l.scrollTo({ top, behavior: "smooth" });
  /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [done, index, form]);
  useEffect(() => { if (away) settle(true); /* only when the work goes on */ /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [done]);
  const scrolled = () => {
    const l = list.current!, at = block.current!, over = 60;
    setAway(at.offsetTop + at.offsetHeight < l.scrollTop + over ? "up" : at.offsetTop > l.scrollTop + l.clientHeight - over ? "down" : undefined);
    setTop(Math.floor(l.scrollTop / 500));
  };
  const show = (to: number) => { setWhole(false); requestAnimationFrame(() => { const el = list.current!.querySelector<HTMLElement>(`[data-step="${to}"]`); if (el) list.current!.scrollTo({ top: el.offsetTop - 40 }); }); };

  const near = move?.stitches[0] ?? step.stitches[0], marks = near === undefined ? undefined : markColors(yarnColor(pattern, near));
  const tap = useRef(jump); tap.current = jump;
  const onTap = useCallback((i: number) => tap.current(i), []);
  const note = notes[step.id], { number, words, total } = wordsOf(step), room = wide - 2 * (big ? 76 : 52);
  const high = big ? 62 : 52, from = (top * 500) / high - 14, to = from + 60;
  const cue = pattern.cues.find((c) => c.line === step.source)?.type;
  const how = counts ? (move ? techniques(pattern, move.stitches) : []) : cue === "stuff" || cue === "sew" ? [cue] : step.id.endsWith(".end") ? ["finish"] : [];
  const rows = steps.filter((s) => s.moves.length && s.heading === step.heading), last = rows[rows.length - 1] && wordsOf(rows[rows.length - 1]).number;
  const extra = steps.filter((s) => !s.moves.length && s.heading === step.heading), names = { row: ["Row back", "Row done", "Next row"], round: ["Round back", "Round done", "Next round"], step: ["Step back", "Step done", "Step done"] }[word];
  const where = counts ? (number ? `${cap(word)} ${number}${last ? ` of ${last}` : ""}` : "Beginning") : extra.length > 1 ? `Step ${extra.indexOf(step) + 1} of ${extra.length}` : "Last step";

  const help = how.length > 0 && <button type="button" className="how" aria-label={`How to: ${guide(how[0], terms).title}`} title="How to make it" onClick={() => onGuide(how[0], how.slice(1))}><Icon name="help" /></button>;
  const origin = left && `Go back to ${left.index === index ? `stitch ${left.done + 1}` : `${steps[left.index].heading === step.heading ? "" : `${steps[left.index].heading}, `}${placeName(steps[left.index], rowWord(pattern, steps[left.index]))}`}`;
  return (
    <section className="follow" aria-label="Make it" style={{ ...(marks?.other && { "--now": marks.now, "--on-now": "#fff" }) } as React.CSSProperties}>
      <div className="score" data-words={!signs || undefined} ref={list} onScroll={scrolled} data-big={big || undefined}>
        {wide > 0 && steps.map((s, i) => [
          s.heading !== steps[i - 1]?.heading && <h2 key={`${s.id} name`} className="part-name" lang={lang}>{s.heading}</h2>,
          i !== index ? <Row key={s.id} pattern={pattern} step={s} i={i} past={i < index} signs={signs} drawn={signs && ((i > from && i < to) || Math.abs(i - index) < 12)} room={room} big={big} lang={lang} noted={!!notes[s.id]} onTap={onTap} /> : (
            <div key={s.id} ref={block} data-step={i} className="open" data-counts={counts || undefined} aria-current="step">
              {counts && <div className="open-head">
                <span className="n">{number ?? <Icon name="hook" />}</span>
                <Count pattern={pattern} step={step} done={done} plain={!signs || drawable(step)} />
                {help}
                <button type="button" className="square" aria-label={signs ? "Show words" : "Show symbols"} title={signs ? "Show words" : "Show symbols"} onClick={() => change({ rows: signs ? "words" : "symbols" })}><Icon name={signs ? "words" : "symbols"} /></button>
              </div>}
              {counts && (signs ? drawable(step) ? <div className="open-signs"><Signs pattern={pattern} step={step} line={line} done={done} p={big ? 36 : 27} onMove={(m) => jump(index, m)} /></div> : <Tape line={line} done={done} wide={wide} big={big} onMove={(m) => jump(index, m)} /> : <div className="open-words" lang={lang}>{step.phrases ? <Lines phrases={step.phrases} move={move} full={full} /> : <p>{words}</p>}</div>)}
              {(signs || !counts || !move) && <div className="say" data-signs={(signs && counts) || undefined} aria-live="polite">
                {counts && !signs ? <div className="what"><b>{total ? "Count them, then go on" : "Go on when you are ready"}</b></div> : counts ? <>
                  <div className="what" data-signs lang={lang}>
                    {!move ? <b>{total ? "Count them, then go on" : "Go on when you are ready"}</b> : <><span className="unseen">{move.text}</span><b aria-hidden="true">{beside(step, done).map((t) => <span key={t}>{cap(t)}</span>)}</b></>}
                  </div>
                </> : <div className="what sentence">
                  <b lang={lang}>{sentence(step)}</b>
                  {how.length > 0 && <button type="button" className="link" onClick={() => onGuide(how[0])}>How to: {guide(how[0], terms).title}</button>}
                </div>}
              </div>}
              {note && <button type="button" className="open-note" onClick={() => setWriting(true)}><Icon name="note" />{note}</button>}
            </div>
          ),
        ])}
      </div>
      {away ? <button type="button" className="return square" aria-label={`Back to ${where.replace(/ of .*/, "").toLowerCase()}`} title={`Back to ${where.replace(/ of .*/, "").toLowerCase()}`} onClick={() => settle(true)}><Icon name={away} /></button>
        : left?.jump && left.to === index && <button type="button" className="return square" aria-label={origin} title={origin} onClick={undo}><Icon name="undo" /></button>}
      {!shown && counts && !left && <p className="hint">Make the marked stitch, then tap <Icon name="right" />. If you would rather count yourself, make the whole {word} and tap <Icon name="down" />. <Icon name="help" /> shows what a symbol means. On the model, <i style={{ background: marks?.now }} /> is this stitch, and the pale ones are the rest of the {word}.</p>}
      {/* The arrows go the way things move: up and down through the rows, left and right along the stitches. */}
      <div className="keys">
        <Key name={counts ? names[0] : "Step back"} icon="up" disabled={index === 0 && done === 0} onClick={rowBack} />
        {/* Off in a step without stitches, so that a second tap on "Round done" does not skip it. */}
        <Key name={names[1]} icon="down" disabled={!counts} hidden={!counts} onClick={() => row(1)} />
        <Key name="Stitch back" icon="left" disabled={index === 0 && done === 0} onClick={back} />
        <Key name={!counts ? names[1] : !full ? "Next stitch" : steps[index + 1] ? "Go on" : "Finish"} icon={!counts || (full && !steps[index + 1]) ? "check" : "right"} go onClick={forward} />
      </div>

      {stage && createPortal(<>
        {makeLook === "flat" && <FlatChart pattern={pattern} steps={steps} index={index} done={done} now={marks?.other ? marks.now : undefined} onGo={jump} />}
        <div className="where"><b lang={lang}>{step.heading}</b></div>
        <button type="button" className="whole" aria-label={`The whole pattern, ${Math.floor(share * 100)}% done`} title="The whole pattern" onClick={() => setWhole(true)}>{piece && <Shape piece={{ ...piece, colors: piece.colors.map(() => "currentColor") }} wide={big ? 72 : 44} high={big ? 96 : 56} />}</button>
        <div className="stage-tools">
          <Menu label="Look of the model" icon="view" side="right">{(close) => <Looks making onDone={close} />}</Menu>
          {canSpeak && <button type="button" aria-pressed={aloud} aria-label="Read aloud" title="Say each stitch, with a voice on this device" onClick={() => setAloud(!aloud)}><Icon name="speak" /></button>}
          <button type="button" aria-label={note ? "Your note" : "Add a note"} title={note ? "Your note" : "Add a note"} onClick={() => setWriting(true)}><Icon name="note" /></button>
        </div>
      </>, stage)}

      {writing && <Sheet label={`Note for ${placeName(step, word)}`} onClose={() => setWriting(false)}>
        <h2>Note for {placeName(step, word)}</h2>
        <textarea data-focus aria-label="Your note" rows={4} value={note ?? ""} placeholder="Such as: used a 4 mm hook here" onChange={(e) => onNote(step.id, e.target.value)} />
        <p><button type="button" className="primary" aria-label="Done" title="Done" onClick={() => setWriting(false)}><Icon name="check" /></button></p>
      </Sheet>}
      {whole && <Sheet label="The whole pattern" onClose={() => setWhole(false)}>
        <h2>The whole pattern</h2>
        <p>{Math.floor(share * 100)}% done{spent >= 60e3 && <span title="Breaks longer than 5 minutes are left out.">, {duration(spent)} so far</span>}. Tap a piece to see its rows in the list. You keep your place.</p>
        <Pieces pieces={pieces} onPick={(p) => show(p.step)} />
      </Sheet>}
    </section>
  );
}

function Key({ name, icon, go, disabled, hidden, onClick }: { name: string; icon: string; go?: boolean; disabled?: boolean; hidden?: boolean; onClick(): void }) {
  return <button type="button" className={go ? "go" : undefined} aria-label={name} title={name} aria-hidden={hidden || undefined} disabled={disabled} onClick={onClick}><Icon name={icon} /></button>;
}

/** The pieces of a pattern side by side, each in proportion to the others. */
export function Pieces({ pieces, chosen, onPick }: { pieces: Piece[]; chosen?: string; onPick(p: Piece): void }) {
  const most = Math.max(...pieces.map((p) => Math.max(...p.counts))), longest = Math.max(...pieces.map((p) => p.counts.length));
  return (
    <ul className="pieces">{pieces.map((p) => {
      const n = p.counts.length;
      return <li key={p.part}><button type="button" aria-pressed={chosen === undefined ? undefined : chosen === p.part} onClick={() => onPick(p)}>
        <Shape piece={p} wide={84} high={Math.max(24, Math.min(96, (96 * n) / Math.min(longest, 32)))} most={most} />
        <b>{p.name}</b><small>{p.made > 0 || p.now ? (p.made >= n ? "Done" : `${p.made} of ${n} ${p.rounds ? "rounds" : "rows"}`) : `${n} ${p.rounds ? (n === 1 ? "round" : "rounds") : n === 1 ? "row" : "rows"}`}</small>
      </button></li>;
    })}</ul>
  );
}

const Row = memo(function Row({ pattern, step, i, past, signs, drawn, room, big, lang, noted, onTap }: { pattern: Pattern; step: WorkStep; i: number; past: boolean; signs: boolean; drawn: boolean; room: number; big: boolean; lang: string; noted: boolean; onTap(i: number): void }) {
  const counts = step.moves.length > 0, line = useMemo(() => (drawn && counts ? lineOf(pattern, step) : undefined), [drawn, counts, pattern, step]), { number, words, total } = wordsOf(step);
  return (
    <button type="button" className="row" data-step={i} data-past={past || undefined} aria-label={`Go to ${placeName(step, rowWord(pattern, step))}: ${words}`} onClick={() => onTap(i)}>
      <span className="n">{number ?? (counts && <Icon name="hook" />)}</span>
      <span className="row-main">{line && drawable(step) ? <Signs pattern={pattern} step={step} line={line} p={big ? 19 : 16} /> : line ? <Strip line={line} done={past ? Infinity : -1} room={room} big={big} /> : (!signs || !counts) && <span className="w" lang={lang}>{!counts ? sentence(step) : step.phrases ? <Said phrases={step.phrases} /> : words}</span>}</span>
      <span className="c">{noted ? <Icon name="note" /> : total}</span>
    </button>
  );
});

/** Which stitch of the row this is. Moves that make none are counted only where they come between others. */
function Count({ pattern, step, done, plain: alone }: { pattern: Pattern; step: WorkStep; done: number; /** Without the repeat, which stands elsewhere. */ plain?: boolean }) {
  const sizes = useMemo(() => step.moves.map((m) => m.stitches.filter((i) => pattern.stitches[i].counted).length), [pattern, step]);
  const first = sizes.findIndex((n) => n), end = sizes.length - 1 - [...sizes].reverse().findIndex((n) => n), plain = first >= 0 && !sizes.slice(first, end + 1).includes(0);
  const all = plain ? sizes.reduce((n, m) => n + m, 0) : sizes.length, before = plain ? sizes.slice(0, done).reduce((n, m) => n + m, 0) : done, { repeat } = step.moves[done] ?? {}, here = plain ? sizes[done] ?? 0 : done < sizes.length ? 1 : 0;
  const text = done >= sizes.length ? `${all}` : here === 0 ? "" : here === 1 ? `${before + 1}` : `${before + 1}–${before + here}`;
  return <div className="count" data-long={text.length > 3 || undefined}>{text && <><b>{text}</b> <span>of {all}{!plain && " steps"}</span></>}{repeat && !alone && <small>repeat {repeat.at} of {repeat.of}</small>}</div>;
}

/** What the symbol of a stitch does not say: where it goes when that is not simply the next stitch, and what to do before it. */
function beside(step: WorkStep, done: number): string[] {
  const { text, stitches } = step.moves[done], out: string[] = [], drawn = drawable(step), before = BEFORE.exec(text), rest = before ? before[2] : text;
  // In rows the work is turned after the chains that begin a row, before its first stitch.
  const start = step.moves.findIndex((m) => !/^(?:.+, )?\d+ (?:chains?|correntes?)\b/.test(m.text));
  if (!drawn && done === start && /, (?:turn|virar)\b/.test(step.text)) out.push(/, virar\b/.test(step.text) ? "virar primeiro" : "turn first");
  if (before && !drawn) out.push(`first ${lower(before[1])}`);
  if (stitches.length > 5) out.push(short(rest)[0].replace(/ (?:in the next stitch|no próximo ponto)$/, ""));
  else {
    const place = /(?:^|\s)((?:in|into) (?:the|a|chain) .+|(?:no|na|nos|nas|num|numa) .+)$/.exec(rest)?.[1];
    if (place && !/^(?:in the next stitch|no próximo ponto)$/.test(place)) out.push(place);
    const remark = /\(([^()]+)\)$/.exec(rest);
    if (remark) out.push(remark[1]);
  }
  return out;
}
/** A finishing step without the name of its piece, which stands above it. */
const sentence = (step: WorkStep) => cap(step.text.startsWith(`${step.heading}: `) ? step.text.slice(step.heading.length + 2) : step.text);
const BEFORE = /^((?:skip|miss|saltar|change to|mudar para) [^,]+), (.+)$/i;
/** A name to read at a glance, and what does not fit in one: the stitches of a corner, or a remark. */
function short(text: string): [name: string, detail?: string] {
  const before = BEFORE.exec(text);
  if (before) return [cap(short(before[2])[0]), `First ${lower(before[1])}`];
  const corner = /^\((.+)\) (.+)$/.exec(text), remark = /^(.+?) \((.+)\)$/.exec(text);
  return corner ? [corner[2], corner[1]] : remark ? [remark[1], remark[2]] : [text];
}
function placeName(step: WorkStep, word: string): string {
  const { number } = wordsOf(step);
  return number ? `${word} ${number}` : step.moves.length ? "the beginning" : "this step";
}
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);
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
