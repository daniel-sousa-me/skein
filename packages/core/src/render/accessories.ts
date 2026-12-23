import { cos, PI, sin, TAU } from "../math/trig.js";
import { buildModel } from "../sim/model.js";
import { add, cross, dot, length, scale, sub, type Vec } from "../sim/place.js";
import type { Cut, Pattern } from "../types.js";
import { ballTop } from "./tubes.js";
import { parseColor, type Rgb } from "./segments.js";

/** What is not crochet: eyes, beads, glued shapes and embroidery, as triangles in mm. */
export interface Accessories {
  /** Three corners per triangle, three numbers per corner, counter-clockwise seen from outside. */
  positions: number[];
  /** One per corner. */
  normals: number[];
  /** One per triangle. */
  colors: Rgb[];
  /** One per triangle: polished like plastic or glass, and not matt like felt. */
  glossy: boolean[];
  /** One per triangle: painted on top of the shape beneath it, like a pupil. */
  painted: boolean[];
}

const BLACK: Rgb = [0x1b, 0x19, 0x1c], WHITE: Rgb = [0xf7, 0xf7, 0xf4];
/** Longest edge of a triangle in mm, so that pictures can sort them between the stitches. */
const FINE = 3.5;

const facesOf = new WeakMap<Pattern, Int32Array>();

/**
 * `sky` is the way up, which is where the pupils of googly eyes fall away from. A picture that draws bobbles
 * without their ball says so with `raised`.
 */
export function accessories(pattern: Pattern, x: ArrayLike<number>, sky: Vec, raised = true): Accessories {
  const out: Accessories = { positions: [], normals: [], colors: [], glossy: [], painted: [] };
  const cues = pattern.cues.filter((c) => c.type === "eye" || c.type === "bead" || c.type === "glue" || c.type === "embroider");
  if (!cues.length) return out;
  const { stitches } = pattern;
  const at = (i: number): Vec => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
  let faces = facesOf.get(pattern);
  if (!faces) facesOf.set(pattern, (faces = buildModel(pattern).faces));

  /** The way out of the fabric at a stitch, the way to the next round, and across both. */
  const frame = (id: number): { n: Vec; column: Vec; row: Vec } => {
    let n: Vec = [0, 0, 0];
    for (let t = 0; t < faces.length; t += 3) {
      const a = faces[t], b = faces[t + 1], c = faces[t + 2];
      if (a === id || b === id || c === id) n = add(n, cross(sub(at(b), at(a)), sub(at(c), at(a))));
    }
    n = unit(n, [0, 0, 1]);
    const base = stitches[id].anchors[0]?.stitch;
    let column = base === undefined ? sky : sub(at(id), at(base));
    column = sub(column, scale(n, dot(column, n)));
    column = unit(column, unit(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]), [0, 1, 0]));
    return { n, column, row: cross(column, n) };
  };
  const mm = (id: number) => pattern.contexts[stitches[id].context].stitchMm;

  /** Where something lies on a stitch, `out` stitch widths above the fabric. On a bobble it lies on top of the ball. */
  const seat = (id: number, out: number): Vec => {
    const { n } = frame(id), s = stitches[id], base = s.anchors[0]?.stitch;
    if (!raised || !s.pops || base === undefined) return add(at(id), scale(n, out * mm(id)));
    return add(scale(add(at(id), at(base)), 0.5), scale(n, s.pops * ballTop(pattern, s) * mm(id)));
  };

  const triangle = (p: Vec[], n: Vec[], color: Rgb, glossy: boolean, painted = false) => {
    const turned = dot(cross(sub(p[1], p[0]), sub(p[2], p[0])), add(add(n[0], n[1]), n[2])) < 0;
    for (const k of turned ? [0, 2, 1] : [0, 1, 2]) { out.positions.push(...p[k]); out.normals.push(...n[k]); }
    out.colors.push(color); out.glossy.push(glossy); out.painted.push(painted);
  };
  /** A grid of points with normals, `rows` by `columns`. */
  const sheet = (rows: number, columns: number, point: (i: number, j: number) => [Vec, Vec], color: Rgb, glossy: boolean, painted = false) => {
    const g = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: columns + 1 }, (_, j) => point(i, j)));
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
      const [a, b, c, d] = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]];
      if (i > 0) triangle([a[0], b[0], d[0]], [a[1], b[1], d[1]], color, glossy, painted);
      triangle([b[0], c[0], d[0]], [b[1], c[1], d[1]], color, glossy, painted);
    }
  };

  /** Half an egg on the fabric: `r` wide, `h` high, and sunk in a little so that no gap shows. */
  const dome = (id: number, r: number, h: number, color: Rgb) => {
    const { n, column, row } = frame(id), c = seat(id, 0.2);
    const surface = (u: number, v: number, lift = 1): [Vec, Vec] => {
      const w = Math.sqrt(Math.max(0, 1 - (u * u + v * v) / (r * r)));
      const p = add(c, add(scale(add(scale(row, u), scale(column, v)), lift), scale(n, h * w * lift)));
      return [p, unit(add(scale(add(scale(row, u), scale(column, v)), 1 / (r * r)), scale(n, Math.max(w, 0.02) / h)), n)];
    };
    sheet(6, 24, (i, j) => {
      const a = (i / 6) * (PI / 2), t = (j / 24) * TAU;
      return surface(r * sin(a) * cos(t), r * sin(a) * sin(t));
    }, color, true);
    /** A round spot painted on the dome. */
    return (u: number, v: number, size: number, paint: Rgb, lift: number) =>
      sheet(3, 20, (i, j) => surface(u + size * (i / 3) * cos((j / 20) * TAU), v + size * (i / 3) * sin((j / 20) * TAU), lift), paint, true, true);
  };

  for (const cue of cues) {
    if (cue.type === "bead") dome(cue.stitch, cue.sizeMm / 2, 0.42 * cue.sizeMm, parseColor(cue.color));
    if (cue.type === "eye") {
      const r = cue.sizeMm / 2;
      if (cue.googly) {
        const paint = dome(cue.stitch, r, 0.5 * r, WHITE), { column, row } = frame(cue.stitch);
        const down: Vec = [-dot(sky, row), -dot(sky, column), 0], l = Math.max(length(down), 0.3);
        paint((down[0] / l) * 0.42 * r, (down[1] / l) * 0.42 * r, 0.5 * r, cue.color ? parseColor(cue.color) : BLACK, 1.03);
      } else {
        const paint = dome(cue.stitch, r, 0.75 * r, cue.color ? parseColor(cue.color) : BLACK);
        if (cue.color) paint(0, 0, 0.55 * r, BLACK, 1.03);
      }
    }
    if (cue.type === "glue") {
      const { n, column, row } = frame(cue.stitch);
      const t = (cue.turn * PI) / 180, l = (cue.lean * PI) / 180;
      const across = add(scale(row, cos(t)), scale(column, sin(t))), along = add(scale(column, cos(t)), scale(row, -sin(t)));
      // A standing shape grows out of the fabric, and leaning tips it toward the next round.
      const u = scale(across, cue.mirrored ? -1 : 1);
      const v = cue.standing ? add(scale(n, cos(l)), scale(along, sin(l))) : along;
      const w = cue.standing ? sub(scale(along, cos(l)), scale(n, sin(l))) : n;
      const from = cue.standing ? add(at(cue.stitch), scale(w, -cue.cut.thickMm / 2)) : add(at(cue.stitch), scale(n, 0.36 * mm(cue.stitch)));
      slab(cue.cut, (p, k) => add(from, add(scale(u, p[0]), add(scale(v, p[1]), scale(w, k * cue.cut.thickMm)))), w);
    }
    if (cue.type === "embroider") {
      const color = parseColor(pattern.yarns[cue.yarn].color);
      const points = cue.stitches.map((id) => ({ n: frame(id).n, p: add(at(id), scale(frame(id).n, 0.42 * mm(id))) }));
      const radius = 0.24 * mm(cue.stitches[0]), steps = 6;
      const path: { p: Vec; n: Vec }[] = [];
      for (let k = 0; k + 1 < points.length; k++) {
        const a = points[k], b = points[k + 1], d = sub(b.p, a.p);
        // Each length of yarn leaves along the fabric, so that it curves over it and not through it.
        const ta = sub(d, scale(a.n, dot(d, a.n))), tb = sub(d, scale(b.n, dot(d, b.n)));
        for (let i = k ? 1 : 0; i <= steps; i++) {
          const s = i / steps, q = s * s, c = q * s;
          path.push({
            p: add(add(scale(a.p, 2 * c - 3 * q + 1), scale(b.p, 3 * q - 2 * c)), add(scale(ta, c - 2 * q + s), scale(tb, c - q))),
            n: unit(add(scale(a.n, 1 - s), scale(b.n, s)), a.n),
          });
        }
      }
      const round = path.map(({ p, n }, i) => {
        const d = unit(sub(path[Math.min(i + 1, path.length - 1)].p, path[Math.max(i - 1, 0)].p), [1, 0, 0]);
        const side = unit(cross(d, n), n);
        return Array.from({ length: 9 }, (_, j): [Vec, Vec] => {
          const out = add(scale(side, cos((j / 8) * TAU)), scale(cross(side, d), sin((j / 8) * TAU)));
          return [add(p, scale(out, radius)), out];
        });
      });
      for (let i = 0; i + 1 < round.length; i++) for (let j = 0; j < 8; j++) {
        const [a, b, c, d] = [round[i][j], round[i + 1][j], round[i + 1][j + 1], round[i][j + 1]];
        triangle([a[0], b[0], c[0]], [a[1], b[1], c[1]], color, false);
        triangle([a[0], c[0], d[0]], [a[1], c[1], d[1]], color, false);
      }
    }
  }
  return out;

  /** A flat shape with a thickness. `place` takes a point of the outline, and 0 or 1 for its two sides. */
  function slab(cut: Cut, place: (p: [number, number], k: number) => Vec, w: Vec): void {
    const color = parseColor(cut.color);
    const split = (p: Vec[], n: Vec) => {
      let longest = 0, k = 0;
      for (let i = 0; i < 3; i++) { const l = length(sub(p[(i + 1) % 3], p[i])); if (l > longest + 1e-9) { longest = l; k = i; } }
      if (longest <= FINE || out.colors.length > 20_000) { triangle(p, [n, n, n], color, false); return; }
      const [a, b, c] = [p[k], p[(k + 1) % 3], p[(k + 2) % 3]], m = scale(add(a, b), 0.5);
      split([a, m, c], n); split([m, b, c], n);
    };
    for (const t of triangulate(cut.points)) {
      split(t.map((p) => place(p, 1)), w);
      split(t.map((p) => place(p, 0)), scale(w, -1));
    }
    const way = area(cut.points) < 0 ? -1 : 1;
    cut.points.forEach((p, i) => {
      const q = cut.points[(i + 1) % cut.points.length];
      const [a, b, c, d] = [place(p, 0), place(q, 0), place(q, 1), place(p, 1)];
      // The outline runs counter-clockwise when its area is positive, with the outside on the right.
      const o: [number, number] = [p[0] + way * (q[1] - p[1]), p[1] - way * (q[0] - p[0])];
      const n = unit(sub(place(o, 0), a), w);
      split([a, b, c], n); split([a, c, d], n);
    });
  }
}

type Point = [number, number];

function area(p: Point[]): number {
  let sum = 0;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; sum += a[0] * b[1] - b[0] * a[1]; });
  return sum / 2;
}

/** Cuts an outline into triangles, one corner at a time. */
function triangulate(outline: Point[]): [Point, Point, Point][] {
  const p = area(outline) < 0 ? outline.slice().reverse() : outline.slice(), out: [Point, Point, Point][] = [];
  const side = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  while (p.length > 3) {
    let ear = p.findIndex((b, i) => {
      const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length];
      return side(a, b, c) > 0 && !p.some((q) => q !== a && q !== b && q !== c && side(a, b, q) >= 0 && side(b, c, q) >= 0 && side(c, a, q) >= 0);
    });
    // An outline that crosses itself has no clean corner left. Cutting any keeps this from hanging.
    if (ear < 0) ear = 0;
    out.push([p[(ear + p.length - 1) % p.length], p[ear], p[(ear + 1) % p.length]]);
    p.splice(ear, 1);
  }
  out.push([p[0], p[1], p[2]]);
  return out;
}

function unit(a: Vec, fallback: Vec): Vec { const l = length(a); return l > 1e-9 ? scale(a, 1 / l) : fallback; }
