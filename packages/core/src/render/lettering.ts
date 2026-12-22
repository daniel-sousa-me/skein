/**
 * Letters as strokes on a grid 4 wide and 8 high, with the baseline at 0. Drawing the text avoids
 * depending on fonts, which differ between machines and are missing where pictures are made.
 */
const GLYPHS: Record<string, string> = {
  "0": "0,6 0,2 1,0 3,0 4,2 4,6 3,8 1,8 0,6", "1": "1,6 2.5,8 2.5,0", "2": "0,7 1,8 3,8 4,7 4,5 0,0 4,0",
  "3": "0,7 1,8 3,8 4,7 4,5.5 3,4.3 1.5,4.3|3,4.3 4,3.2 4,1 3,0 1,0 0,1", "4": "3,0 3,8 0,2.5 4,2.5", "5": "4,8 0,8 0,5 3,5 4,4 4,1 3,0 0,0",
  "6": "3.6,8 1.5,7 0,4 0,1.2 1,0 3,0 4,1.2 4,3.2 3,4.5 1,4.5 0,3", "7": "0,8 4,8 1.5,0", "8": "1,4.4 0,5.4 0,7 1,8 3,8 4,7 4,5.4 3,4.4 1,4.4 0,3.4 0,1 1,0 3,0 4,1 4,3.4 3,4.4",
  "9": "0.4,0 2.5,1 4,4 4,6.8 3,8 1,8 0,6.8 0,4.8 1,3.5 3,3.5 4,5",
  a: "4,5 4,0|4,4 3,5 1,5 0,4 0,1 1,0 3,0 4,1", b: "0,8 0,0|0,4 1,5 3,5 4,4 4,1 3,0 1,0 0,1", c: "4,4 3,5 1,5 0,4 0,1 1,0 3,0 4,1", d: "4,8 4,0|4,4 3,5 1,5 0,4 0,1 1,0 3,0 4,1",
  e: "0,2.7 4,2.7 4,4 3,5 1,5 0,4 0,1 1,0 3,0 4,0.8", f: "3,8 2,8 1.2,7 1.2,0|0,5 2.8,5", g: "4,5 4,-1.2 3,-2.2 1,-2.2 0,-1.5|4,4 3,5 1,5 0,4 0,1 1,0 3,0 4,1", h: "0,8 0,0|0,4 1,5 3,5 4,4 4,0",
  i: "0.5,5 0.5,0|0.5,7 0.5,7.2", j: "1.5,5 1.5,-1.2 0.7,-2.2 0,-2.2|1.5,7 1.5,7.2", k: "0,8 0,0|3.6,5 0,1.8|1.3,2.9 3.8,0", l: "0.5,8 0.5,0", m: "0,0 0,5|0,4 1,5 2,5 2.7,4 2.7,0|2.7,4 3.7,5 4.7,5 5.4,4 5.4,0",
  n: "0,0 0,5|0,4 1,5 3,5 4,4 4,0", o: "0,4 0,1 1,0 3,0 4,1 4,4 3,5 1,5 0,4", p: "0,5 0,-2.2|0,4 1,5 3,5 4,4 4,1 3,0 1,0 0,1", q: "4,5 4,-2.2|4,4 3,5 1,5 0,4 0,1 1,0 3,0 4,1",
  r: "0,5 0,0|0,3.5 1,5 2.6,5", s: "3.6,4.3 3,5 1,5 0,4.2 0.6,2.9 3.2,2.2 3.8,1 3,0 1,0 0,0.8", t: "1.2,7 1.2,1 2,0 3,0|0,5 2.8,5", u: "0,5 0,1 1,0 3,0 4,1|4,5 4,0", v: "0,5 2,0 4,5",
  w: "0,5 1.3,0 2.7,5 4,0 5.4,5", x: "0,5 4,0|4,5 0,0", y: "0,5 2,0|4,5 1.3,-2.2 0,-2.2", z: "0,5 4,5 0,0 4,0",
  A: "0,0 2.3,8 4.6,0|0.8,2.8 3.8,2.8", B: "0,0 0,8 3,8 4,7 4,5.3 3,4.3 0,4.3|3,4.3 4.3,3.2 4.3,1 3.2,0 0,0", C: "4.3,6.8 3.2,8 1.2,8 0,6.5 0,1.5 1.2,0 3.2,0 4.3,1.2", D: "0,0 0,8 2.8,8 4.4,6.3 4.4,1.7 2.8,0 0,0",
  E: "4,8 0,8 0,0 4,0|0,4.2 3.3,4.2", F: "4,8 0,8 0,0|0,4.2 3.3,4.2", G: "4.3,6.8 3.2,8 1.2,8 0,6.5 0,1.5 1.2,0 3.2,0 4.4,1.2 4.4,3.6 2.6,3.6", H: "0,8 0,0|4.4,8 4.4,0|0,4.2 4.4,4.2", I: "0.5,8 0.5,0", J: "3,8 3,1.4 2,0 1,0 0,1.2",
  K: "0,8 0,0|4.2,8 0,3.2|1.5,4.9 4.4,0", L: "0,8 0,0 3.8,0", M: "0,0 0,8 2.7,2.5 5.4,8 5.4,0", N: "0,0 0,8 4.4,0 4.4,8", O: "0,6.4 0,1.6 1.4,0 3.4,0 4.8,1.6 4.8,6.4 3.4,8 1.4,8 0,6.4", P: "0,0 0,8 3,8 4.2,7 4.2,4.8 3,3.8 0,3.8",
  Q: "0,6.4 0,1.6 1.4,0 3.4,0 4.8,1.6 4.8,6.4 3.4,8 1.4,8 0,6.4|3,2 5,-0.6", R: "0,0 0,8 3,8 4.2,7 4.2,5 3,4 0,4|2.4,4 4.4,0", S: "4,7 3,8 1,8 0,7 0,5.4 1,4.5 3.2,3.6 4.2,2.6 4.2,1 3.2,0 1,0 0,1", T: "0,8 4.6,8|2.3,8 2.3,0",
  U: "0,8 0,1.4 1.2,0 3.2,0 4.4,1.4 4.4,8", V: "0,8 2.3,0 4.6,8", W: "0,8 1.6,0 3.2,7 4.8,0 6.4,8", X: "0,8 4.4,0|4.4,8 0,0", Y: "0,8 2.2,4 4.4,8|2.2,4 2.2,0", Z: "0,8 4.2,8 0,0 4.2,0",
  " ": "", ".": "0.5,0 0.5,0.2", ",": "0.8,0.2 0.3,-1.4", ":": "0.5,0 0.5,0.2|0.5,4 0.5,4.2", ";": "0.8,0.2 0.3,-1.4|0.8,4 0.8,4.2", "-": "0,3 2.6,3", "(": "1.8,9 0.4,6.5 0.4,1 1.8,-1.5", ")": "0,9 1.4,6.5 1.4,1 0,-1.5",
  "'": "0.5,8 0.5,6.2", "\"": "0.3,8 0.3,6.2|1.7,8 1.7,6.2", "/": "0,-0.6 3,8.4", "+": "0,3 4,3|2,1 2,5", "=": "0,2 4,2|0,4 4,4", "*": "2,6 2,3|0.7,5.3 3.3,3.7|3.3,5.3 0.7,3.7", "?": "0,7 1,8 3,8 4,7 4,5.4 2,3.6 2,2.4|2,0 2,0.2", "!": "0.5,8 0.5,2.4|0.5,0 0.5,0.2",
  "&": "4.6,0 1,5.6 1,7 2,8 3,7 3,6 0,2.6 0,1 1,0 2.6,0 4.4,2.6", "_": "0,-0.6 4,-0.6", "#": "1,0 1.8,8|3,0 3.8,8|0,2.6 4.6,2.6|0.4,5.4 4.8,5.4",
};
/** Marks over and under letters, drawn around the middle of the letter and above it. */
const MARKS: Record<string, string> = { "\u0301": "-0.4,1 0.9,2.6", "\u0300": "0.4,1 -0.9,2.6", "\u0302": "-1.3,1 0,2.4 1.3,1", "\u0303": "-1.6,1.1 -0.7,2 0.7,1.2 1.6,2.1", "\u0308": "-1,1.4 -1,1.6|1,1.4 1,1.6", "\u030a": "0,1 0.8,1.7 0,2.4 -0.8,1.7 0,1", "\u0327": "0,0 0.5,-1.1 -0.5,-2" };

interface Glyph { lines: [number, number][][]; wide: number }
const read = (text: string) => text.split("|").filter(Boolean).map((l) => l.split(" ").map((p) => p.split(",").map(Number) as [number, number]));
const known = new Map<string, Glyph>();
function glyph(c: string): Glyph {
  const found = known.get(c);
  if (found) return found;
  // An unknown letter is an empty box, so that nobody takes the text for complete.
  const [base, ...marks] = c.normalize("NFD"), lines = read(base === "\u0131" ? GLYPHS.i : GLYPHS[base] ?? "0,0 0,8 4,8 4,0 0,0");
  const wide = base === " " ? 2.4 : Math.max(0.5, ...lines.flat().map((p) => p[0])), tall = /[a-z]/.test(base) && !/[bdfhklt]/.test(base) ? 5 : 8;
  const all = marks.length && base === "i" ? lines.slice(0, 1) : lines.slice();
  for (const m of marks) all.push(...read(MARKS[m] ?? "").map((l) => l.map(([x, y]): [number, number] => [x + wide / 2, m === "\u0327" ? y : y + tall])));
  const g = { lines: all, wide };
  known.set(c, g);
  return g;
}

const GAP = 1.9;
/** How wide a text is when its capitals are `size` high. */
export function textWidth(text: string, size: number): number {
  return ([...text.normalize("NFC")].reduce((w, c) => w + glyph(c).wide + GAP, 0) - GAP) * (size / 8);
}
/** The strokes of a text that starts at `x` with its baseline at `y`, as the data of an SVG path. */
export function lettering(text: string, x: number, y: number, size: number): string {
  let out = "", at = x;
  const k = size / 8, r = (v: number) => Math.round(v * 100) / 100 + 0;
  for (const c of text.normalize("NFC")) {
    const g = glyph(c);
    for (const line of g.lines) line.forEach(([gx, gy], i) => { out += `${i ? "L" : "M"}${r(at + gx * k)} ${r(y - gy * k)}`; });
    at += (g.wide + GAP) * k;
  }
  return out;
}
/** Breaks a text into lines no wider than `room`. */
export function wrap(text: string, size: number, room: number): string[] {
  const out: string[] = [];
  for (const word of text.split(" ")) {
    const last = out.length ? `${out[out.length - 1]} ${word}` : word;
    if (out.length && textWidth(last, size) <= room) out[out.length - 1] = last; else out.push(word);
  }
  return out;
}
