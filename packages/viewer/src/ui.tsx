import type { Look } from "@skein/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { vee } from "./score.js";
import { change, useSettings } from "./store.js";

interface SegmentedProps<T extends string> { label: string; value: T; options: { value: NoInfer<T>; label: string; title?: string }[]; onChange(v: NoInfer<T>): void }

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" title={o.title} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

const PATHS: Record<string, string> = {
  home: "M4 11.500 12 4.500l8 7M6.500 9.500V20h11V9.500M10.200 20v-5.500h3.600V20",
  back: "M15 4 7 12l8 8", more: "M5 12h.01M12 12h.01M19 12h.01", close: "M6 6l12 12M18 6 6 18", plus: "M12 5v14M5 12h14",
  left: "M20 12H4M10 6l-6 6 6 6", right: "M4 12h16M14 6l6 6-6 6", up: "M12 20V4M6 10l6-6 6 6", down: "M12 4v16M6 14l6 6 6-6",
  large: "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5", small: "M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5", centre: "M4 11a8 8 0 1 1 1.500 5.500M4 5v6h6",
  view: "M4 7h9M19 7h1M16 4.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5M4 17h1M11 17h9M8 14.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5",
  speak: "M4 9.500v5h3.500L12 18V6L7.500 9.500ZM15.500 9a4 4 0 0 1 0 6M18.300 6.500a8 8 0 0 1 0 11", note: "M4 20l1-4.500L16.500 4 20 7.500 8.500 19ZM14 6.500 17.500 10",
  help: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.8.4-1 .9-1 1.700M12 16.700v.01",
  stuff: "M6 15a4 4 0 0 1 0-7 5 5 0 0 1 9-1.500A4.500 4.500 0 0 1 18.500 15 4 4 0 0 1 12 18a4 4 0 0 1-6-3Z",
  needle: "M4 20 17 7M17 7c-1-2 1-4 3-3s1 4-1 4c-1 0-2-1-2-1ZM19 5c-6-3-9 1-11 0S4 2 3 5", hook: "M5 20 17 7.500c1.500-1.700 0-4-2-3.200L13.500 5.500",
  undo: "M9 5 4 10l5 5M4 10h10a5.500 5.500 0 0 1 0 11h-3", redo: "M15 5l5 5-5 5M20 10H10a5.500 5.500 0 0 0 0 11h3", check: "M4 12.500l5.500 5.500L20 7", find: "M10.500 4a6.500 6.500 0 1 0 0 13a6.500 6.500 0 1 0 0-13M15.500 15.500 20.500 20.500",
  camera: "M4 8h4l1.500-3h5L16 8h4v11H4ZM12 10a3.200 3.200 0 1 0 0 6.400a3.200 3.200 0 1 0 0-6.400", print: "M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7Z", symbols: "M12 21V4M6 4h12M8 14l8-4.500", words: "M2.500 18 7.500 6l5 12M4.200 14h6.600M20.500 11v7M20.500 14.500a3 3.500 0 1 0-6 0a3 3.500 0 1 0 6 0",
  share: "M12 15V4M8 8l4-4 4 4M5 12v7h14v-7", pen: "M4 20l1-4L16 5l3 3L8 19ZM14 7l3 3",
  coin: "M4 4h7.500l8.500 8.500-7.500 7.500L4 11.500ZM8.200 8.200h.01",
  person: "M12 4a3.500 3.500 0 1 0 0 7a3.500 3.500 0 1 0 0-7M5 20c0-4 3-6 7-6s7 2 7 6",
  alike: "M5 12a7 7 0 0 1 12-5l2 2M19 5v4h-4M19 12a7 7 0 0 1-12 5l-2-2M5 19v-4h4",
  report: "M9 4h6v3H9ZM7 5.500H5V20h14V5.500h-2M8.500 11.500h7M8.500 15.500h4.500",
  install: "M12 4v11M8 11l4 4 4-4M5 19h14",
  book: "M4.500 5.500C7 4.300 10 4.500 12 6c2-1.500 5-1.700 7.500-.5V19c-2.500-1.200-5.500-1-7.500.5c-2-1.500-5-1.700-7.500-.5ZM12 6v13.500",
  cut: "M6 4.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5M6 14.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5M8 8.500 20 17M8 15.500 20 7",
};
export function Icon({ name }: { name: string }) {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 4 : 2.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

/** A button that opens a small panel. It closes on a choice, on Escape, and on a tap outside. */
export function Menu({ label, icon, side = "left", children }: { label: string; icon: string; side?: "left" | "right"; children(close: () => void): ReactNode }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", out, true); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", out, true); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="menu" ref={box}>
      <button type="button" aria-expanded={open} aria-label={label} title={label} className="square" onClick={() => setOpen(!open)}><Icon name={icon} /></button>
      {open && <div className="menu-panel" data-side={side} role="group" aria-label={label}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
export function MenuItem({ title, detail, disabled, pressed, onClick }: { title: string; detail?: string; disabled?: boolean; /** Of something that is on or off. */ pressed?: boolean; onClick(): void }) {
  return <button type="button" className="menu-item" disabled={disabled} aria-pressed={pressed} onClick={onClick}><b>{title}</b>{detail && <small>{detail}</small>}</button>;
}

/** Where the model is above the words, and not beside them. */
export const NARROW = "(max-width: 820px) and (orientation: portrait), (max-width: 560px)";
/** One finished stitch. */
export function Mark() { return <svg className="logo" viewBox="0 0 24 24" aria-hidden="true"><path d={vee(1, 1, 22)} /></svg>; }

const LOOKS: Record<Look | "flat", [label: string, detail: string]> = { yarn: ["Realistic", "Like the finished piece, in its yarn."], clear: ["Simple", "One plain bar for each stitch, easy to count."], symbols: ["Symbols", "The symbol of each stitch, on the model."], flat: ["Chart", "Flat, as on paper. Tap a stitch to go to it."] };
/** How the model is drawn, inside a menu. While making it is remembered by itself, as single stitches count there, and a flat chart can take its place. */
export function Looks({ making, onDone }: { making: boolean; onDone?(): void }) {
  const settings = useSettings(), look = making ? settings.makeLook : settings.look;
  return <div role="group" aria-label="Look">{(Object.keys(LOOKS) as (Look | "flat")[]).filter((l) => making || l !== "flat").map((l) => <button key={l} type="button" className="menu-item" aria-pressed={l === look} onClick={() => { change(making ? { makeLook: l } : { look: l as Look }); onDone?.(); }}><b>{LOOKS[l][0]}</b><small>{LOOKS[l][1]}</small></button>)}</div>;
}

/** A window over the app. */
export function Sheet({ label, className, onClose, children }: { label: string; className?: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>("[data-focus]")?.focus(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={`sheet ${className ?? ""}`} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-body">
        <button type="button" className="square sheet-close" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        {children}
      </div>
    </dialog>
  );
}
