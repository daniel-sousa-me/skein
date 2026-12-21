interface SegmentedProps<T extends string> { label: string; value: T; options: { value: NoInfer<T>; label: string; title?: string }[]; onChange(v: NoInfer<T>): void }

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" title={o.title} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
