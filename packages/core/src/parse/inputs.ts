import { closest } from "../validate/diagnostics.js";
import type { InputAst } from "./ast.js";
import { lexLine, type Token } from "./lexer.js";
import { pickSize, readSizes } from "./sizes.js";

type Unit = InputAst["unit"];
const MM: Record<string, number> = { mm: 1, cm: 10 };
const tidy = (v: number) => Math.round(v * 1e6) / 1e6;

/** A number as the file writes it, such as `34cm` or `6`. */
export const written = (value: number, unit: Unit): string => `${tidy(value)}${unit ?? ""}`;
/** The same for people: `34 cm`. */
export const spoken = (value: number, unit: Unit): string => `${tidy(value)}${unit ? ` ${unit}` : ""}`;

/**
 * Reads `input chest = 34cm from 24cm to 60cm by 0.5cm make 36cm, "Around the chest"`. Lengths are kept in the
 * unit of the first one. `error` says what was expected at a token, or at the end of the line.
 */
export function readInput(tokens: Token[]): { input?: Omit<InputAst, "span">; make?: { from: number; to: number }; error?: { what: string; at?: Token; hint?: string } } {
  let i = 1, unit: Unit, first = true;
  const example = 'For example: input chest = 34cm from 24cm to 60cm, "Around the chest"';
  const id = tokens[i++];
  if (id?.type !== "id") return { error: { what: "a name for the number", at: id, hint: example } };
  const word = (text: string) => (tokens[i]?.text === text ? (i++, true) : false);
  let bad: { what: string; at?: Token; hint?: string } | undefined;
  const value = (what: string): number => {
    const t = tokens[i];
    if (t?.type !== "num") { bad ??= { what, at: t, hint: example }; return 0; }
    i++;
    const u = tokens[i]?.type === "id" && Object.hasOwn(MM, tokens[i].text) ? tokens[i++].text as "cm" | "mm" : undefined;
    if (first) { unit = u; first = false; }
    else if ((u === undefined) !== (unit === undefined)) bad ??= { what: unit ? `a length in ${unit}, like the first one` : "a number without a unit, like the first one", at: tokens[i - 1], hint: example };
    return u && unit ? tidy((Number(t.text) * MM[u]) / MM[unit]) : Number(t.text);
  };
  if (!word("=")) return { error: { what: "`=` and the number it has to begin with", at: tokens[i], hint: example } };
  const initial = value("a number or a length");
  if (!word("from")) bad ??= { what: "`from` and the smallest it can be", at: tokens[i], hint: example };
  const min = value("the smallest it can be");
  if (!word("to")) bad ??= { what: "`to` and the largest it can be", at: tokens[i], hint: example };
  const max = value("the largest it can be");
  const step = word("by") ? value("the size of one step") : unit === "cm" ? 0.5 : 1;
  let make: { from: number; to: number } | undefined, made: number | undefined;
  if (tokens[i]?.text === "make") {
    const from = i++;
    made = value("the number to make it with");
    make = { from, to: i };
  }
  word(",");
  const label = tokens[i]?.type === "str" ? tokens[i++].text.slice(1, -1).trim() : undefined;
  if (!bad && i < tokens.length) bad = { what: "the end of the line", at: tokens[i], hint: example };
  if (bad) return { error: bad };
  return { input: { id: id.text, ...(label && { label }), unit, value: made ?? initial, initial, min, max, step }, make };
}

/** The inputs of a pattern, read from its header alone. */
export function inputsOf(source: string): InputAst[] {
  const out: InputAst[] = [], lines = source.split("\n");
  for (const { tokens } of inputLines(lines)) {
    const { input } = readInput(tokens);
    if (input) out.push({ ...input, span: { line: tokens[0].span.line, col: tokens[0].span.col, endLine: tokens[0].span.line, endCol: tokens[tokens.length - 1].span.endCol } });
  }
  return out;
}

function* inputLines(lines: string[]): Generator<{ n: number; tokens: Token[] }> {
  let sizes: { names: string[]; at: number } | undefined;
  for (let n = 0; n < lines.length; n++) {
    const read = lexLine(lines[n], n + 1);
    if (read[0]?.text === "part" && read[1]?.type === "id") return;
    if (read[0]?.text === "sizes") { const r = readSizes(read, lines[n]); sizes = { names: r.names, at: Math.max(0, r.make === undefined ? 0 : r.names.indexOf(r.make)) }; }
    if (read[0]?.text === "input") yield { n, tokens: pickSize(read, sizes).tokens };
  }
}

/**
 * The same pattern, made with another number for one of its inputs. Without a value it goes back to the number
 * that the pattern begins with. It throws when there is no such input, or the value is outside its range.
 */
export function chooseInput(source: string, name: string, value: number | undefined): string {
  const lines = source.split("\n"), names: string[] = [];
  for (const { n, tokens } of inputLines(lines)) {
    const { input, make } = readInput(tokens);
    if (!input) continue;
    names.push(input.id);
    if (input.id !== name) continue;
    if (value !== undefined && !(value >= input.min && value <= input.max)) throw new Error(`\`${name}\` goes from ${spoken(input.min, input.unit)} to ${spoken(input.max, input.unit)}, so it cannot be ${spoken(value, input.unit)}.`);
    if (value !== undefined && !input.unit && !Number.isInteger(value)) throw new Error(`\`${name}\` is a whole number, so it cannot be ${value}.`);
    const text = lines[n], end = (t: Token) => t.span.endCol - 1;
    // Without an earlier choice, the new one goes after the range and its step, before the words.
    const tail = tokens.findIndex((t, i) => i > 3 && (t.type === "str" || (t.text === "," && tokens[i + 1]?.type === "str")));
    const before = make ? end(tokens[make.from - 1]) : end(tokens[(tail < 0 ? tokens.length : tail) - 1]), after = make ? end(tokens[make.to - 1]) : before;
    lines[n] = `${text.slice(0, before)}${value === undefined || value === input.initial ? "" : ` make ${written(value, input.unit)}`}${text.slice(after)}`;
    return lines.join("\n");
  }
  const near = closest(name, names);
  throw new Error(names.length ? `There is no input called \`${name}\`. ${near ? `Did you mean \`${near}\`?` : `The inputs are ${names.join(", ")}.`}` : `The pattern has no inputs, so \`${name}\` cannot be set.`);
}

/** The same pattern with some inputs set, each written as on a command line: `chest=34cm` or `rounds=8`. It throws like `chooseInput`. */
export function setInputs(source: string, settings: string[]): string {
  let out = source;
  for (const setting of settings) {
    const m = /^\s*([^=\s]+)\s*=\s*(\d+(?:\.\d+)?)\s*(cm|mm)?\s*$/.exec(setting);
    if (!m) throw new Error(`\`${setting}\` does not set an input. Write its name, \`=\` and a number, for example \`chest=34cm\`.`);
    const input = inputsOf(out).find((i) => i.id === m[1]), unit = m[3] as Unit;
    if (input && unit && !input.unit) throw new Error(`\`${m[1]}\` is a number of things, so it has no unit.`);
    out = chooseInput(out, m[1], input?.unit && unit ? tidy((Number(m[2]) * MM[unit]) / MM[input.unit]) : Number(m[2]));
  }
  return out;
}

/** The pattern as its author gave it out: without the size and the numbers that somebody chose to make it with. */
export function withoutChoices(source: string): string {
  let out = source;
  for (const input of inputsOf(source)) out = chooseInput(out, input.id, undefined);
  return out.split("\n").map((line) => (/^\s*sizes\b/.test(line) ? line.replace(/\s+make\s+[^#]*?(?=\s*(?:#|$))/, "") : line)).join("\n");
}
