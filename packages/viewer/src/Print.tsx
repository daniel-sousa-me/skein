import { charts, CONVENTIONS, type CompileResult, type SimResult, type Terms } from "@skein/core";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Flow, paginate, paperStyle, SIZES, type Choice, type Design, type Size } from "./Paper.js";
import { useWidth } from "./score.js";
import { useSettings, type Notes } from "./store.js";
import { Icon, Segmented, Sheet } from "./ui.js";

const DESIGNS: Record<Design, [name: string, detail: string, picture: ReactNode]> = {
  magazine: ["Magazine", "A cover with a doily, then the pattern.", <><rect className="line" x="8" y="4" width="24" height="34" /><circle className="art" cx="20" cy="22" r="8.500" /><circle className="fill" cx="20" cy="22" r="4.500" /><path className="art" d="M10 35q2-3 4 0q2-3 4 0q2-3 4 0q2-3 4 0q2-3 4 0" /><path className="line" d="M12 9h12" strokeWidth="3" /><rect className="line" x="36" y="4" width="24" height="34" /><path className="art" d="M40 9h16M40 24h16" strokeDasharray="2 1.500" /><path className="line" d="M40 14h16M40 19h16M40 29h16M40 34h10" /></>],
  leaflet: ["Leaflet", "The picture on top and the rows below, on as few pages as they need.", <><rect className="line" x="20" y="3" width="26" height="36" /><circle className="art" cx="39" cy="10" r="4.500" /><circle className="fill" cx="39" cy="10" r="2.400" /><path className="line" d="M24 9h8" strokeWidth="3" /><path className="art" d="M22 18q2-3 4 0q2-3 4 0q2-3 4 0q2-3 4 0q2-3 4 0" /><path className="line" d="M23 23h8M23 28h8M23 33h8M35 23h8M35 28h8" /></>],
  plain: ["Plain", "Black on white, to save ink.", <><rect className="line" x="20" y="3" width="26" height="36" /><path className="line" d="M24 9h12" strokeWidth="3" /><path className="line" d="M24 16h18M24 21h18M24 26h18M24 31h12" /></>],
};
const LETTERS = { small: 0.86, usual: 1, large: 1.3 };

interface Props {
  source: string; result: CompileResult; measured: SimResult["measurements"]; notes: Notes;
  /** Whether it was asked for from the charts. */
  start: { charts: boolean };
  /** The colours to choose from, with what can be read on each. */
  colors: { name: string; main: string }[];
  photo: string | undefined;
  /** The model as it is turned now. Missing until its yarn is laid. */
  picture(): string | undefined;
  onClose(): void;
}

/** What to put on paper and how it should look, with the pages beside it. */
export function Print({ source, result, measured, notes, start, colors, photo, picture, onClose }: Props) {
  const settings = useSettings(), parts = result.ast!.parts.map((p) => p.id), some = Object.values(notes).some(Boolean);
  const [choice, setChoice] = useState<Choice>({ design: "magazine", size: settings.terms === "us" && /^en-(US|CA)/.test(navigator.language) ? "letter" : "a4", rows: settings.rows === "symbols" ? "both" : "words", terms: settings.terms, full: settings.full, scale: 1, materials: true, boxes: true, chart: start.charts ? "only" : "none", notes: true, without: [] });
  const [show, setShow] = useState<"model" | "photo" | "none">("model"), [tint, setTint] = useState(0), [model, setModel] = useState<string>(), [count, setCount] = useState(0);
  const change = (some: Partial<Choice>) => setChoice((c) => ({ ...c, ...some }));
  useEffect(() => {
    let t = 0;
    const take = () => { const p = picture(); if (p) setModel(p); else t = window.setTimeout(take, 300); };
    t = window.setTimeout(take, 50);
    return () => clearTimeout(t);
  /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const drawn = useMemo(() => (choice.chart !== "none" ? charts(result, { terms: choice.terms }) : []), [choice.chart === "none", choice.terms, result]);

  const frame = useRef<HTMLIFrameElement>(null), desk = useRef<HTMLDivElement>(null), room = useWidth(desk), [doc, setDoc] = useState<Document>(), [flow, setFlow] = useState<HTMLElement | null>(null);
  const toChart = useRef(false);
  const { main } = colors[tint], css = useMemo(() => paperStyle(choice, main), [choice, main]), shown = show === "photo" ? photo : show === "model" ? model : undefined;
  // The letters have to be there before anything is measured.
  useEffect(() => {
    if (!doc || !flow) return;
    let late = false;
    doc.title = result.ast!.name;
    doc.body.className = choice.design;
    void Promise.all([500, 800].map((w) => doc.fonts.load(`${w} 16px "M PLUS Rounded 1c"`))).catch(() => {}).then(() => { if (late) return;
      setCount(paginate(doc, flow, result.ast!.name, choice.design));
      // What was just asked for is what is seen.
      if (toChart.current) doc.querySelector(".page .p-chart")?.closest(".page")!.scrollIntoView();
      toChart.current = false;
    });
    return () => { late = true; };
  }, [doc, flow, css, choice, shown, drawn, result]);
  const page = (SIZES[choice.size][1] * 96) / 25.4 + 50, k = Math.max(0.1, room / page);

  const check = (what: "materials" | "boxes" | "notes", label: string) => <label className="tick"><input type="checkbox" checked={choice[what]} onChange={(e) => change({ [what]: e.target.checked })} />{label}</label>;
  return (
    <Sheet label="Print" className="print-sheet" onClose={onClose}>
      <div className="print-choices">
        <h2>Print</h2>
        <div className="layouts" role="radiogroup" aria-label="Design" style={{ "--main": main } as React.CSSProperties}>{(Object.keys(DESIGNS) as Design[]).map((d) => (
          <button key={d} type="button" role="radio" aria-checked={d === choice.design} title={DESIGNS[d][1]} onClick={() => change({ design: d })}><svg viewBox="6 0 56 42" data-plain={d === "plain" || undefined} aria-hidden="true">{DESIGNS[d][2]}</svg><b>{DESIGNS[d][0]}</b></button>
        ))}</div>
        {choice.design !== "plain" && <div className="print-row"><b>Colour</b><span className="tints" role="radiogroup" aria-label="Colour">{colors.map((c, i) => <button key={c.name} type="button" role="radio" aria-checked={i === tint} aria-label={c.name} title={c.name} style={{ background: c.main, color: "#fff" }} onClick={() => setTint(i)}>{i === tint && <Icon name="check" />}</button>)}</span></div>}
        <div className="print-row"><b>Paper</b><Segmented label="Paper" value={choice.size} onChange={(size) => change({ size })} options={(Object.keys(SIZES) as Size[]).map((s) => ({ value: s, label: SIZES[s][0] }))} /></div>
        <div className="print-row"><b>Chart</b><Segmented label="Chart" value={choice.chart} onChange={(chart) => { toChart.current = chart !== "none"; change({ chart }); }} options={[{ value: "none", label: "None" }, { value: "with", label: "With rows" }, { value: "only", label: "Alone" }]} /></div>
        {choice.chart !== "only" && <div className="print-row"><b>Rows</b><Segmented label="Rows" value={choice.rows} onChange={(rows) => change({ rows })} options={[{ value: "words", label: "Words" }, { value: "symbols", label: "Symbols" }, { value: "both", label: "Both" }]} /></div>}
        <div className="print-row"><b>Picture</b><Segmented label="Picture" value={show} onChange={setShow} options={[{ value: "model", label: "Model", title: "As it is turned now" }, ...(photo ? [{ value: "photo" as const, label: "Photo" }] : []), { value: "none", label: "None" }]} /></div>
        <div className="print-row"><b>Letters</b><Segmented label="Letters" value={(Object.keys(LETTERS) as (keyof typeof LETTERS)[]).find((l) => LETTERS[l] === choice.scale)!} onChange={(l) => change({ scale: LETTERS[l] })} options={[{ value: "small", label: "Small" }, { value: "usual", label: "Usual" }, { value: "large", label: "Large" }]} /></div>
        <div className="print-row"><b>Terms</b><select aria-label="Terms" value={`${choice.terms}${choice.full ? "" : " short"}`} onChange={(e) => { const [t, short] = e.target.value.split(" "); change({ terms: t as Terms, full: !short }); }}>
          {(["us", "uk", "pt"] as Terms[]).flatMap((t) => { const name = t === "pt" ? "Português" : `${CONVENTIONS[t].title} terms`; return [<option key={t} value={t}>{name}</option>, <option key={`${t} short`} value={`${t} short`}>{name}, {t === "pt" ? "abreviado" : "abbreviated"}</option>]; })}
        </select></div>
        {(choice.chart !== "only" || some) && <fieldset><legend>Also on the paper</legend>{choice.chart !== "only" && <>{check("materials", "What you need")}{check("boxes", "Boxes to tick")}</>}{some && check("notes", "Your notes")}</fieldset>}
        {parts.length > 1 && <fieldset><legend>Parts</legend>{parts.map((p) => {
          const has = !choice.without.includes(p);
          // Something has to be on the paper.
          return <label key={p} className="tick"><input type="checkbox" checked={has} disabled={has && choice.without.length === parts.length - 1} onChange={() => change({ without: has ? [...choice.without, p] : choice.without.filter((q) => q !== p) })} /><span className="part-word">{p.replace(/_/g, " ")}</span></label>;
        })}</fieldset>}
      </div>
      <div className="desk" ref={desk}>
        <iframe ref={frame} className="print" title="Pages to print" srcDoc="<!DOCTYPE html><html><head></head><body></body></html>" onLoad={() => setDoc(frame.current!.contentDocument!)} style={{ width: page, height: `${100 / k}%`, transform: `scale(${k})` }} />
        {doc && createPortal(<style>{css}</style>, doc.head)}
        {doc && createPortal(<div id="flow" ref={setFlow}><Flow source={source} result={result} measured={measured} notes={notes} charts={drawn} picture={shown} choice={choice} /></div>, doc.body)}
        <button type="button" className="primary print-go" aria-label="Print" title="Print" disabled={!count || (show === "model" && !model)} onClick={() => { const w = frame.current!.contentWindow!; w.focus(); w.print(); }}><Icon name="print" /></button>
        <span className="pages-count" role="status">{count > 0 && (count === 1 ? "1 page" : `${count} pages`)}</span>
      </div>
    </Sheet>
  );
}
