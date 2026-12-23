import { inkOf, layChart, type Pattern } from "@skein/core";
import type { ChartJob, Laid } from "./chart.js";

let pattern: Pattern | undefined;

self.onmessage = (e: MessageEvent<ChartJob>) => {
  if (e.data.pattern) pattern = e.data.pattern;
  const part = pattern?.parts.find((p) => p.id === e.data.part);
  let laid: Laid | undefined;
  if (pattern && part) {
    const chart = layChart(pattern, part), { signs, numbers, left, right, low, high } = inkOf(pattern, part, chart);
    laid = { signs: signs.map(({ s, lines }) => ({ id: s.stitch.id, row: s.row, feet: s.feet, top: s.top, along: s.along, lines })), numbers, left, right, low, high, ring: chart.ring, borrowed: chart.borrowed, link: chart.link };
  }
  (self as unknown as Worker).postMessage({ id: e.data.id, laid });
};
