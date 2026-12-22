import { useEffect, useRef, useState, type ReactNode } from "react";

interface SegmentedProps<T extends string> { label: string; value: T; options: { value: NoInfer<T>; label: string; title?: string }[]; onChange(v: NoInfer<T>): void }

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" title={o.title} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

const PATHS: Record<string, string> = {
  back: "M15 5l-7 7 7 7", search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0 -13M15.5 15.5L20 20", more: "M5 12h.01M12 12h.01M19 12h.01", close: "M6 6l12 12M18 6L6 18",
  overview: "M4 5h16v14H4zM4 10h16M9 10v9", make: "M5 19L16 8M16 8a2.5 2.5 0 1 1 3 -3.5q.5 2 -1.5 3l-2 1", read: "M12 6q-4 -3 -8 -1v13q4 -2 8 1q4 -3 8 -1V5q-4 -2 -8 1v13", edit: "M8 7l-5 5 5 5M16 7l5 5-5 5",
  large: "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5", small: "M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5", eye: "M2 12q4 -6 10 -6t10 6q-4 6 -10 6t-10 -6M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0 -6", centre: "M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0 -6",
};
export function Icon({ name }: { name: string }) {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

/** A button that opens a small panel. It closes on a choice, on Escape, and on a tap outside. */
export function Menu({ label, icon, text, side = "left", children }: { label: string; icon: string; text?: string; side?: "left" | "right"; children(close: () => void): ReactNode }) {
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
      <button type="button" aria-expanded={open} aria-label={text ? undefined : label} title={label} className={text ? undefined : "square"} onClick={() => setOpen(!open)}><Icon name={icon} />{text}</button>
      {open && <div className="menu-panel" data-side={side} role="group" aria-label={label}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
export function MenuItem({ title, detail, disabled, onClick }: { title: string; detail?: string; disabled?: boolean; onClick(): void }) {
  return <button type="button" className="menu-item" disabled={disabled} onClick={onClick}><b>{title}</b>{detail && <small>{detail}</small>}</button>;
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
