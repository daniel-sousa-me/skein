import { yarnColor, type Pattern, type WorkStep } from "@skein/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { chartOf, type Laid } from "./chart.js";
import { Icon } from "./ui.js";

/** The middle of the view in the units of the chart, and the pixels of one unit. */
interface View { x: number; y: number; k: number }
type Point = [x: number, y: number];

const CLOSEST = 70, SMALLEST = 4;

interface Props { pattern: Pattern; steps: WorkStep[]; index: number; done: number; /** The colour of what is in hand, where it is not the usual one. */ now: string | undefined; onGo(index: number, move: number): void }

/** The piece in hand as a flat symbol chart. Stitches take the colour of their yarn as they are made, and a tap goes to one. */
export function FlatChart({ pattern, steps, index, done, now, onGo }: Props) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), view = useRef<View>(undefined), frame = useRef(0), [size, setSize] = useState<Point>([0, 0]), [moved, setMoved] = useState(false);
  // A step without stitches, such as sewing, shows the piece that was made last.
  let at = index;
  while (at > 0 && !steps[at].moves.length) at--;
  const step = steps[at], [, id, number] = /^(.*)\.R(\d+)$/.exec(step.id) ?? [], made = at < index ? step.moves.length : done;
  const [got, setGot] = useState<{ pattern: Pattern; id: string; laid: Laid | undefined }>(), laid = got?.pattern === pattern && got.id === id ? got.laid : undefined;
  useEffect(() => {
    if (id === undefined) return;
    let late = false;
    void chartOf(pattern, id).then((l) => { if (!late) setGot({ pattern, id, laid: l }); });
    return () => { late = true; };
  }, [pattern, id]);
  const chart = useMemo(() => laid && { ...laid, spots: laid.signs.map((s) => {
    const foot: Point | undefined = s.feet.length ? [s.feet.reduce((n, f) => n + f[0], 0) / s.feet.length, s.feet.reduce((n, f) => n + f[1], 0) / s.feet.length] : undefined;
    const a: Point = foot ?? [s.top[0] - s.along[0] * 0.42, s.top[1] - s.along[1] * 0.42], b: Point = foot ? s.top : [s.top[0] + s.along[0] * 0.42, s.top[1] + s.along[1] * 0.42], yarn = yarnColor(pattern, s.id);
    return { id: s.id, row: s.row, lines: s.lines, a, b, wide: foot ? 0.94 : 0.5, yarn: `rgb(${yarn.join(" ")})`, light: yarn[0] * 0.3 + yarn[1] * 0.59 + yarn[2] * 0.11 > 125 };
  }) }, [laid, pattern]);
  const several = useMemo(() => new Set(chart?.spots.map((s) => s.yarn)).size > 1, [chart]);
  const row = Number(number), hand = useMemo(() => new Set(step.moves[made]?.stitches), [step, made]), ahead = useMemo(() => new Set(step.moves.slice(made).flatMap((m) => m.stitches)), [step, made]);

  const draw = useCallback(() => {
    const el = canvas.current, v = view.current, g = el?.getContext("2d");
    if (el && g && !chart) g.clearRect(0, 0, el.width, el.height);
    if (!el || !v || !g || !chart || !size[0]) return;
    const dpr = Math.min(3, devicePixelRatio || 1), [w, h] = size, { k } = v, ink = getComputedStyle(el).color, stage = getComputedStyle(el).backgroundColor, mark = now ?? getComputedStyle(el).getPropertyValue("--now"), onMark = now ? "#fff" : getComputedStyle(el).getPropertyValue("--on-now");
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineJoin = "round";
    const X = (x: number) => w / 2 + (x - v.x) * k, Y = (y: number) => h / 2 - (y - v.y) * k, line = (points: readonly (readonly [number, number])[], closed?: boolean) => { g.beginPath(); points.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); if (closed) g.closePath(); };
    const seen = chart.spots.filter((s) => { const x = X(s.b[0]), y = Y(s.b[1]), m = 5 * k; return x > -m && x < w + m && y > -m && y < h + m; });
    const isMade = (s: { id: number; row: number }) => s.row < row || (s.row === row && !ahead.has(s.id));
    // The fabric so far, under the signs.
    g.lineCap = "butt";
    for (const s of seen) {
      const here = hand.has(s.id), is = isMade(s);
      if (here || (!is && !several)) continue;
      g.globalAlpha = is ? 1 : 0.22;
      g.strokeStyle = s.yarn; g.lineWidth = (s.wide + 0.04) * k;
      line([s.a, s.b]); g.stroke();
    }
    g.globalAlpha = 1;
    // What is in hand, with an edge around all of it.
    const held = seen.filter((s) => hand.has(s.id));
    for (const edge of [Math.max(2, k * 0.1), 0]) for (const s of held) {
      const x = X(s.a[0]), y = Y(s.a[1]), dx = X(s.b[0]) - x, dy = Y(s.b[1]) - y, long = Math.hypot(dx, dy), half = Math.max(s.wide * k, 8) / 2;
      g.save(); g.translate(x, y); g.rotate(Math.atan2(dy, dx));
      g.fillStyle = edge ? "#fff" : mark;
      g.beginPath(); g.roundRect(-edge, -half - edge, long + 2 * edge, 2 * (half + edge), k * 0.16 + edge); g.fill();
      g.restore();
    }
    if (held[0]) el.dataset.now = `${Math.round(X((held[0].a[0] + held[0].b[0]) / 2))} ${Math.round(Y((held[0].a[1] + held[0].b[1]) / 2))}`;
    g.lineCap = "round";
    const thin = Math.max(0.9, k * 0.068);
    if (chart.ring) { g.strokeStyle = ink; g.lineWidth = thin; g.beginPath(); g.arc(X(0), Y(0), chart.ring * k, 0, 7); g.stroke(); }
    if (chart.link) { g.globalAlpha = 0.6; g.strokeStyle = ink; g.lineWidth = Math.max(1.6, k * 0.09); g.setLineDash([0.1, Math.max(5, k * 0.3)]); line(chart.link); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    for (const b of chart.borrowed) { g.globalAlpha = 0.4; g.strokeStyle = ink; g.lineWidth = thin; g.beginPath(); g.ellipse(X(b.at[0]), Y(b.at[1]), 0.39 * k, 0.19 * k, -Math.atan2(b.along[1], b.along[0]), 0, 7); g.stroke(); }
    for (const s of seen) {
      const here = hand.has(s.id), is = isMade(s);
      g.globalAlpha = here || is ? 1 : s.row === row ? 0.95 : 0.5;
      g.strokeStyle = g.fillStyle = here ? onMark : is ? (s.light ? "#14265c" : "#fff") : ink;
      for (const l of s.lines) { g.lineWidth = thin * (l.bold ?? 1) * (here ? 1.3 : 1); line(l.points, l.closed); if (l.filled) g.fill(); g.stroke(); }
    }
    if (k > 8) {
      g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 4; g.strokeStyle = stage; g.fillStyle = ink;
      for (const n of chart.numbers) { g.globalAlpha = n.row === row ? 1 : 0.65; g.font = `${n.row === row ? 800 : 600} ${Math.max(11, Math.min(20, k * 0.62))}px ${getComputedStyle(el).fontFamily}`; g.strokeText(`${n.row}`, X(n.at[0]), Y(n.at[1])); g.fillText(`${n.row}`, X(n.at[0]), Y(n.at[1])); }
    }
    g.globalAlpha = 1;
  }, [chart, size, row, hand, ahead, now, several]);

  /** Glides to a view. */
  const paint = useRef(draw);
  const glide = useCallback((to: View) => {
    cancelAnimationFrame(frame.current);
    const from = view.current, t0 = performance.now();
    if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches) { view.current = to; paint.current(); return; }
    const tick = (t: number) => {
      const f = Math.min(1, Math.max(0, t - t0) / 220), e = 1 - (1 - f) ** 3;
      view.current = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e };
      paint.current();
      if (f < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /** Shows all of a small chart, and of a large one what is around the stitch in hand. */
  const follow = useCallback((free: boolean) => {
    if (!chart || !size[0]) return;
    const [w, h] = size, small = w < 560, pad = small ? { l: 14, t: 44, r: 56, b: 14 } : { l: 30, t: 64, r: 30, b: 64 }, wide = w - pad.l - pad.r, high = h - pad.t - pad.b, across = chart.right - chart.left, up = chart.high - chart.low;
    const spots = chart.spots.filter((s) => (hand.size ? hand.has(s.id) : s.row === row)), n = Math.max(1, spots.length), x = spots.length ? spots.reduce((q, s) => q + (s.a[0] + s.b[0]) / 2, 0) / n : 0, y = spots.length ? spots.reduce((q, s) => q + (s.a[1] + s.b[1]) / 2, 0) / n : 0;
    const v = view.current;
    if (free && v) {
      // Someone who looks around keeps their view, unless the work leaves it.
      const px = w / 2 + (x - v.x) * v.k, py = h / 2 - (y - v.y) * v.k;
      if (px > pad.l && px < w - pad.r && py > pad.t && py < h - pad.b) paint.current(); else glide({ x, y, k: v.k });
      return;
    }
    const all = Math.min(wide / across, high / up), k = all >= (small ? 15 : 18) ? Math.min(all, 44) : small ? 22 : 30;
    const hold = (p: number, low: number, top: number, room: number) => (top - low <= room / k ? (low + top) / 2 : Math.max(low + room / k / 2, Math.min(top - room / k / 2, p)));
    glide({ x: hold(x, chart.left, chart.right, wide) + (pad.r - pad.l) / 2 / k, y: hold(y, chart.low, chart.high, high) + (pad.t - pad.b) / 2 / k, k });
  }, [chart, size, hand, row, glide]);

  useLayoutEffect(() => {
    const el = box.current!, seen = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const last = useRef(chart);
  useLayoutEffect(() => {
    paint.current = draw;
    draw();
    // Another piece begins with a view of its own.
    if (last.current !== chart) { last.current = chart; view.current = undefined; setMoved(false); follow(false); } else follow(moved);
  /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [draw, follow]);
  useEffect(() => { const look = matchMedia("(prefers-color-scheme: dark)"), again = () => paint.current(); look.addEventListener("change", again); return () => look.removeEventListener("change", again); }, []);

  const fingers = useRef(new Map<number, Point>()), dragged = useRef(false);
  const spot = (e: { clientX: number; clientY: number }): Point => { const r = canvas.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const zoom = useCallback((by: number, [px, py]: Point) => {
    const v = view.current;
    if (!v) return;
    cancelAnimationFrame(frame.current);
    const k = Math.max(SMALLEST, Math.min(CLOSEST, v.k * by)), dx = px - size[0] / 2, dy = size[1] / 2 - py;
    view.current = { x: v.x + dx / v.k - dx / k, y: v.y + dy / v.k - dy / k, k };
    paint.current(); setMoved(true);
  }, [size]);
  useEffect(() => {
    const el = canvas.current!, wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)), spot(e)); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoom]);
  const move = (e: PointerEvent) => {
    const all = fingers.current, was = all.get(e.pointerId), to = spot(e);
    if (!was || !view.current) return;
    const other = [...all].find(([i]) => i !== e.pointerId)?.[1];
    if (!other && !dragged.current && Math.hypot(to[0] - was[0], to[1] - was[1]) < 6) return;
    dragged.current = true;
    all.set(e.pointerId, to);
    cancelAnimationFrame(frame.current);
    // With two fingers, each of them moves the middle by half.
    const v = view.current, share = other ? 0.5 : 1;
    view.current = { ...v, x: v.x - ((to[0] - was[0]) * share) / v.k, y: v.y + ((to[1] - was[1]) * share) / v.k };
    if (other) zoom(Math.max(1, Math.hypot(to[0] - other[0], to[1] - other[1])) / Math.max(1, Math.hypot(was[0] - other[0], was[1] - other[1])), [(to[0] + other[0]) / 2, (to[1] + other[1]) / 2]);
    else { paint.current(); setMoved(true); }
  };
  const tap = ([px, py]: Point) => {
    const v = view.current;
    if (!v || !chart) return;
    const x = v.x + (px - size[0] / 2) / v.k, y = v.y - (py - size[1] / 2) / v.k;
    let best: number | undefined, near = Math.max(0.7, 22 / v.k);
    for (const s of chart.spots) {
      const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], f = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (y - s.a[1]) * dy) / (dx * dx + dy * dy || 1))), far = Math.hypot(x - s.a[0] - f * dx, y - s.a[1] - f * dy);
      if (far < near) { near = far; best = s.id; }
    }
    if (best === undefined) return;
    const to = steps.findIndex((s) => s.moves.some((m) => m.stitches.includes(best)));
    if (to >= 0) onGo(to, steps[to].moves.findIndex((m) => m.stitches.includes(best)));
  };
  return (
    <div className="flat-chart" ref={box}>
      <canvas ref={canvas} role="img" aria-label={`Chart of ${step.heading}`}
        onPointerDown={(e) => { if (!fingers.current.size) dragged.current = false; else dragged.current = true; fingers.current.set(e.pointerId, spot(e)); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={move}
        onPointerUp={(e) => { const was = fingers.current.delete(e.pointerId); if (was && !dragged.current) tap(spot(e)); }}
        onPointerCancel={(e) => fingers.current.delete(e.pointerId)} />
      {id !== undefined && !laid && <p className="chart-wait" role="status">Drawing the chart…</p>}
      {moved && <button type="button" className="chart-back square" aria-label="Follow the work" title="Follow the work" onClick={() => { setMoved(false); follow(false); }}><Icon name="centre" /></button>}
    </div>
  );
}
