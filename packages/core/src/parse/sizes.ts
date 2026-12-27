import type { Diagnostic } from "../types.js";
import { closest, diagnostic, joinSpans } from "../validate/diagnostics.js";
import { lexLine, type Token } from "./lexer.js";

/** The sizes a file is written for, and which of them to make. */
export interface Sizes { names: string[]; at: number }

/**
 * `ch 60/68/76` gives a number for each size. Only the one for the size in hand goes on to the parser,
 * with the span of all of them. Row numbers and repeats work the same way: `R20/24/28`, `x6/7/8`.
 */
export function pickSize(tokens: Token[], sizes: Sizes | undefined, sum = false): { tokens: Token[]; error?: Diagnostic } {
  // In a sum, `/` divides when the file has no sizes to list numbers for.
  if (!tokens.some((t) => t.text === "/") || (sum && !sizes)) return { tokens };
  const out: Token[] = [];
  let error: Diagnostic | undefined;
  for (let i = 0; i < tokens.length; i++) {
    const first = tokens[i], lead = first.type === "num" ? "" : /^([xR])\d+$/.exec(first.text)?.[1];
    if (lead === undefined || tokens[i + 1]?.text !== "/" || tokens[i + 2]?.type !== "num") { out.push(first); continue; }
    const each = [first.text.slice(lead.length)];
    while (tokens[i + 1]?.text === "/" && tokens[i + 2]?.type === "num") { each.push(tokens[i + 2].text); i += 2; }
    const span = joinSpans(first.span, tokens[i].span), all = `${lead}${each.join("/")}`;
    if (!sizes) error ??= diagnostic("E_SYNTAX", span, `\`${all}\` gives a number for each of ${each.length} sizes, but the file does not name its sizes.`, { hint: "Add a line above the parts, for example: sizes S, M, L" });
    else if (each.length !== sizes.names.length) error ??= diagnostic("E_SYNTAX", span, `\`${all}\` has ${each.length} numbers, but there are ${sizes.names.length} sizes: ${sizes.names.join(", ")}.`, { expected: sizes.names.length, actual: each.length, hint: "Give one number for each size, in the same order." });
    out.push({ type: first.type, text: lead + (each[sizes?.at ?? 0] ?? each[each.length - 1]), span, chosen: true });
  }
  return { tokens: out, error };
}

/** Reads `sizes S, M, L make M`. Names are free text, in quotes if they hold a comma. */
export function readSizes(tokens: Token[], text: string): { names: string[]; make?: string; error?: string } {
  const names: string[] = [];
  let from = 1;
  const name = (a: number, b: number) => text.slice(tokens[a].span.col - 1, tokens[b - 1].span.endCol - 1).replace(/^"(.*)"$/, "$1").trim();
  for (let i = 1; i <= tokens.length; i++) {
    const end = i === tokens.length, make = !end && i > from && tokens[i].text === "make";
    if (!end && !make && tokens[i].text !== ",") continue;
    if (i === from) return { names, error: "a name for each size, such as `sizes S, M, L`" };
    names.push(name(from, i));
    from = i + 1;
    if (make) return from < tokens.length ? { names, make: name(from, tokens.length) } : { names, error: "a size after `make`" };
  }
  return { names };
}

/** The same pattern, with another size to make. It throws when there is no such size. */
export function chooseSize(source: string, size: string): string {
  const lines = source.split("\n");
  for (let n = 0; n < lines.length; n++) {
    const tokens = lexLine(lines[n], n + 1);
    if (tokens[0]?.text === "part") break;
    if (tokens[0]?.text !== "sizes") continue;
    const { names } = readSizes(tokens, lines[n]), found = names.find((s) => s === size) ?? names.find((s) => s.toLowerCase() === size.toLowerCase());
    if (found === undefined) {
      const near = closest(size, names);
      throw new Error(`There is no size "${size}". ${near ? `Did you mean "${near}"?` : `The sizes are ${names.join(", ")}.`}`);
    }
    const make = tokens.findIndex((t, i) => i > 1 && t.text === "make"), last = tokens[(make < 0 ? tokens.length : make) - 1].span.endCol - 1, end = tokens[tokens.length - 1].span.endCol - 1;
    lines[n] = `${lines[n].slice(0, last)} make ${/^[\p{L}\p{N}]+$/u.test(found) ? found : `"${found}"`}${lines[n].slice(end)}`;
    return lines.join("\n");
  }
  throw new Error(`The pattern has only one size, so "${size}" cannot be chosen.`);
}
