import type { PartChart, Pattern } from "@skein/core";
import { useEffect, useRef } from "react";

/** Symbol charts. A tap on a sign goes to its line, and the signs of the selected line stand out. */
export function Charts({ pattern, charts, line, onLine }: { pattern: Pattern; charts: PartChart[]; line: number | undefined; onLine(line: number): void }) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let first: Element | undefined;
    for (const g of body.current!.querySelectorAll("[data-stitch]")) {
      const on = line !== undefined && pattern.stitches[Number(g.getAttribute("data-stitch"))].span.line === line;
      g.classList.toggle("lit", on);
      if (on) first ??= g;
    }
    first?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [charts, line, pattern]);
  return (
    <div className="written-body charts" ref={body} onClick={(e) => {
      const g = (e.target as Element).closest?.("[data-stitch]");
      if (g) onLine(pattern.stitches[Number(g.getAttribute("data-stitch"))].span.line);
    }}>
      {/* The charts come from this program, with every name in them drawn as strokes or escaped. */}
      {charts.map((c) => <div key={c.part} className="chart" style={{ "--wide": `${/width="(\d+)"/.exec(c.svg)![1]}px` } as React.CSSProperties} dangerouslySetInnerHTML={{ __html: c.svg }} />)}
    </div>
  );
}
