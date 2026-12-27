import { STITCH_DEFS } from "../data/stitches.js";
import type { Span } from "../types.js";
import { closest, fail, joinSpans } from "../validate/diagnostics.js";
import { lexLine, type Token } from "./lexer.js";

/** A number, or a length in millimetres. */
export interface Value { v: number; length: boolean }

/** What a sum can name: the numbers of the header, the gauge, and the row in hand. */
export interface Scope {
  vars: ReadonlyMap<string, number>;
  /** The names that stand for a length. */
  lengths: ReadonlySet<string>;
  gauge: { stitches: number; rows: number; cm: number };
  /** The number of the row that the line is for. */
  row?: number;
  /** Names whose own line is wrong. What uses them is not blamed as well. */
  broken?: ReadonlySet<string>;
}

/** The message of a problem that follows from one already reported, and is not shown. */
export const SILENT = "\u0000";

const FUNCTIONS = ["round", "up", "down", "min", "max", "stitches", "rows", "width", "height"];
const HABITS: Record<string, string> = { floor: "down", ceil: "up", ceiling: "up", abs: "max", int: "round" };
const UNITS: Record<string, number> = { mm: 1, cm: 10 };
/** Sums come out as they are written: 0.1 + 0.2 is 0.3. */
const tidy = (v: number) => Math.round(v * 1e6) / 1e6;

/** Works out the sum between two braces, such as `{round(stitches(chest), 6)}`. */
export function evaluateText(text: string, span: Span, scope: Scope): Value {
  // Every token of the sum is reported at the place of the braces.
  const tokens = lexLine(text, span.line, true).map((t) => ({ ...t, span }));
  if (!tokens.length) fail("E_SYNTAX", span, "There is nothing between the braces.", { hint: "Put a sum in them, for example `{rounds + 2}`." });
  return evaluate(tokens, span, scope);
}

/** Works out a sum that takes up all of these tokens. */
export function evaluate(tokens: Token[], whole: Span, scope: Scope): Value {
  let i = 0;
  const peek = () => tokens[i] as Token | undefined;
  const expected = (what: string): never => {
    const t = peek();
    return fail("E_SYNTAX", t?.span ?? whole, `Expected ${what} in the sum, but ${t ? `found \`${t.text}\`` : "it ends"}.`, { hint: "A sum has numbers, names, `+`, `-`, `x`, `/`, brackets, and `round`, `up`, `down`, `min`, `max`, `stitches`, `rows`, `width` and `height`." });
  };
  const accept = (text: string) => (peek()?.text === text ? (i++, true) : false);
  const number = (a: Value, what: string, at: Span): number => {
    if (a.length) fail("E_SYNTAX", at, `${what} is a number, not a length.`, { hint: "`stitches(length)` and `rows(length)` turn a length into a number." });
    return a.v;
  };

  const sum = (): Value => {
    let a = product();
    for (;;) {
      const t = peek();
      if (t?.text !== "+" && t?.text !== "-") return a;
      i++;
      const b = product();
      if (a.length !== b.length) fail("E_SYNTAX", t.span, "A length and a number cannot be added.", { hint: "Give both in cm, or turn the length into stitches with `stitches(length)`." });
      a = { v: t.text === "+" ? a.v + b.v : a.v - b.v, length: a.length };
    }
  };
  const product = (): Value => {
    let a = signed();
    for (;;) {
      const t = peek(), short = t?.type === "id" ? /^x(\d+)$/.exec(t.text) : null;
      if (short) { i++; a = { v: a.v * Number(short[1]), length: a.length }; continue; }
      if (t?.text !== "x" && t?.text !== "*" && t?.text !== "/") return a;
      i++;
      const b = signed();
      if (t.text === "/") {
        if (b.v === 0) fail("E_SYNTAX", t.span, "The sum divides by 0.", { hint: "Keep what stands under the line above 0, for example with `max(1, …)`." });
        if (b.length && !a.length) fail("E_SYNTAX", t.span, "A number cannot be divided by a length.", { hint: "Divide a length by a length, or a number by a number." });
        a = { v: a.v / b.v, length: a.length && !b.length };
      } else {
        if (a.length && b.length) fail("E_SYNTAX", t.span, "Two lengths cannot be multiplied.", { hint: "Multiply a length by a number." });
        a = { v: a.v * b.v, length: a.length || b.length };
      }
    }
  };
  const signed = (): Value => {
    if (accept("-")) { const a = signed(); return { v: -a.v, length: a.length }; }
    return atom();
  };
  const atom = (): Value => {
    const t = peek();
    if (!t) return expected("a number or a name");
    if (t.text === "(") {
      i++;
      const a = sum();
      if (!accept(")")) expected("`)`");
      return a;
    }
    if (t.type === "num") {
      i++;
      const unit = peek();
      if (unit?.type === "id" && Object.hasOwn(UNITS, unit.text)) { i++; return { v: tidy(Number(t.text) * UNITS[unit.text]), length: true }; }
      return { v: Number(t.text), length: false };
    }
    if (t.type !== "id") return expected("a number or a name");
    i++;
    if (peek()?.text === "(") return call(t);
    if (t.text === "row") {
      if (scope.row === undefined) fail("E_SYNTAX", t.span, "`row` is the number of the row in hand, so it only means something inside a row.", { hint: "Use it in a row, for example `R2-R6: [sc {row - 2}, inc] x6`." });
      return { v: scope.row!, length: false };
    }
    const named = scope.vars.get(t.text);
    if (scope.broken?.has(t.text) || Number.isNaN(named)) fail("E_UNKNOWN_REF", t.span, SILENT);
    if (named === undefined) {
      const near = closest(t.text, [...scope.vars.keys(), ...FUNCTIONS]);
      fail("E_UNKNOWN_REF", t.span, `There is no number called \`${t.text}\`.`, { hint: near ? `Did you mean \`${near}\`?` : "Name it in the header first, for example: let body = 24" });
    }
    return { v: named!, length: scope.lengths.has(t.text) };
  };
  const call = (name: Token): Value => {
    i++;
    const args: Value[] = [], kinds: (Token | undefined)[] = [];
    if (!accept(")")) {
      do {
        // The second thing that `rows` and `height` take is the name of a stitch.
        const t = peek();
        if (args.length === 1 && (name.text === "rows" || name.text === "height") && t?.type === "id" && Object.hasOwn(STITCH_DEFS, t.text)) { i++; kinds.push(t); args.push({ v: 0, length: false }); }
        else { kinds.push(undefined); args.push(sum()); }
      } while (accept(","));
      if (!accept(")")) expected("`,` or `)`");
    }
    const span = joinSpans(name.span, tokens[i - 1].span);
    const takes = (least: number, most: number) => {
      if (args.length < least || args.length > most) fail("E_SYNTAX", span, `\`${name.text}\` takes ${least === most ? least : `${least} to ${most}`} ${most === 1 ? "thing" : "things"} in its brackets, but ${args.length} ${args.length === 1 ? "is" : "are"} given.`, { hint: EXAMPLES[name.text] });
    };
    const length = (a: Value) => {
      if (!a.length) fail("E_SYNTAX", span, `\`${name.text}\` takes a length.`, { hint: EXAMPLES[name.text] });
      return a.v;
    };
    const gauge = () => {
      const g = scope.gauge;
      if (!(g.stitches > 0 && g.rows > 0 && g.cm > 0)) fail("E_SYNTAX", span, `\`${name.text}\` needs the gauge, which comes further down.`, { hint: "Move the `gauge` line above this one." });
      return { stitchMm: (g.cm * 10) / g.stitches, rowMm: (g.cm * 10) / g.rows };
    };
    const tall = () => {
      const kind = kinds[1];
      if (args.length === 2 && !kind) fail("E_SYNTAX", span, `The second thing in \`${name.text}\` is the stitch that the rows are made of.`, { hint: EXAMPLES[name.text] });
      const rows = kind ? STITCH_DEFS[kind.text].heightRows : 1;
      if (!(rows > 0)) fail("E_SYNTAX", kind!.span, `Rows of \`${kind!.text}\` have no height.`, { hint: "Name the stitch that the rows are made of, such as `dc`." });
      return gauge().rowMm * rows;
    };
    switch (name.text) {
      case "round": case "up": case "down": {
        takes(1, 2);
        const [a, to] = args, step = to?.v ?? 1;
        if (to && to.length !== a.length) fail("E_SYNTAX", span, `\`${name.text}\` rounds a number to a number, or a length to a length.`, { hint: EXAMPLES[name.text] });
        if (!(step > 0)) fail("E_SYNTAX", span, `\`${name.text}\` rounds to a multiple of something above 0.`, { hint: EXAMPLES[name.text] });
        const n = tidy(a.v / step);
        return { v: tidy((name.text === "round" ? Math.round(n) : name.text === "up" ? -Math.floor(-n) : Math.floor(n)) * step), length: a.length };
      }
      case "min": case "max": {
        if (!args.length) takes(1, 99);
        if (args.some((a) => a.length !== args[0].length)) fail("E_SYNTAX", span, `\`${name.text}\` compares numbers with numbers, or lengths with lengths.`, { hint: EXAMPLES[name.text] });
        return { v: args.map((a) => a.v).reduce((a, b) => (name.text === "min" ? Math.min(a, b) : Math.max(a, b))), length: args[0].length };
      }
      case "stitches": takes(1, 1); return { v: tidy(length(args[0]) / gauge().stitchMm), length: false };
      case "rows": takes(1, 2); return { v: tidy(length(args[0]) / tall()), length: false };
      case "width": takes(1, 1); return { v: tidy(number(args[0], "What `width` takes", span) * gauge().stitchMm), length: true };
      case "height": takes(1, 2); return { v: tidy(number(args[0], "What `height` takes", span) * tall()), length: true };
    }
    const habit = Object.hasOwn(HABITS, name.text) ? HABITS[name.text] : closest(name.text, FUNCTIONS);
    return fail("E_SYNTAX", name.span, `\`${name.text}\` is not something a sum can do.`, { hint: habit ? `Did you mean \`${habit}\`?` : `There are ${FUNCTIONS.map((f) => `\`${f}\``).join(", ")}.` });
  };

  const out = sum();
  if (peek()) expected("the end");
  return { v: tidy(out.v), length: out.length };
}

const EXAMPLES: Record<string, string> = {
  round: "For example `round(stitches(chest), 6)`, which is the nearest multiple of 6.",
  up: "For example `up(stitches(chest), 2)`, which is the next even number.",
  down: "For example `down(stitches(chest), 2)`, which is the even number below.",
  min: "For example `min(rounds, 8)`.",
  max: "For example `max(0, rounds - 3)`.",
  stitches: "For example `stitches(30cm)`, which is how many stitches are 30 cm wide.",
  rows: "For example `rows(12cm)` in single crochet, or `rows(12cm, dc)` in double crochet.",
  width: "For example `width(40)`, which is how wide 40 stitches are.",
  height: "For example `height(10)` in single crochet, or `height(10, dc)` in double crochet.",
};

/** A value as people read it: `34 cm`, `7.5 cm`, `12`. */
export function say(value: Value): string {
  if (!value.length) return String(Math.round(value.v * 100) / 100);
  return `${Math.round(value.v) / 10} cm`;
}

/** Puts the values of sums into a text: `"Work until it measures {length}."` */
export function fillIn(text: string, span: Span, scope: Scope): string {
  return text.replace(/\{([^{}]*)\}/g, (_, sum: string) => say(evaluateText(sum, span, scope)));
}

/**
 * Replaces every sum in braces by what it comes to, before the line is read. `R{n}` and `x{n}` become a row and a
 * number of times. A length goes on as millimetres.
 */
export function settle(tokens: Token[], scope: Scope): Token[] {
  if (!tokens.some((t) => t.type === "expr" || t.type === "str")) return tokens;
  const out: Token[] = [];
  for (const t of tokens) {
    if (t.type === "str" && t.text.includes("{")) { out.push({ ...t, text: `"${fillIn(t.text.slice(1, -1), t.span, scope)}"` }); continue; }
    if (t.type !== "expr") { out.push(t); continue; }
    const value = evaluateText(t.text.slice(1, -1), t.span, scope), before = out[out.length - 1];
    const lead = before?.type === "id" && (before.text === "R" || before.text === "x") && before.span.endCol === t.span.col && before.span.line === t.span.line ? before.text : undefined;
    if (lead !== undefined) {
      if (value.length || !Number.isInteger(value.v) || value.v < 0) fail("E_SYNTAX", t.span, `\`${t.text}\` comes to ${say(value)}, but ${lead === "R" ? "a row has" : "a repeat takes"} a whole number.`, { hint: value.length ? "`rows(length)` and `stitches(length)` turn a length into a number." : "Round it, for example with `round(…)`." });
      out[out.length - 1] = { type: "id", text: `${lead}${value.v}`, span: joinSpans(before.span, t.span), chosen: true };
      continue;
    }
    if (value.v < 0) out.push({ type: "punct", text: "-", span: t.span, sum: t.text });
    out.push({ type: "num", text: String(Math.abs(value.v)), span: t.span, chosen: true, sum: t.text, ...(value.length && { length: true as const }) });
    if (value.length) out.push({ type: "id", text: "mm", span: t.span });
  }
  return out;
}
