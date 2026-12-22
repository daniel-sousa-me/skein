import type { Diagnostic, Span } from "../types.js";

export type TokenType = "id" | "num" | "str" | "color" | "punct" | "bad";
export interface Token { type: TokenType; text: string; span: Span; /** One of several numbers, given for the size in hand. */ chosen?: true; /** What is wrong with the line. */ error?: Diagnostic }

const ID = /[\p{L}_][\p{L}\p{N}_]*/uy;
const NUM = /\d+(?:\.\d+)?/y;
const STR = /"[^"]*"/y;
const COLOR = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\p{L}\p{N}_])/uy;
const PUNCT = /\.\.|[()[\],:=.@/-]/y;

/** Splits one line into tokens. Columns are 1-based and `endCol` is exclusive. */
export function lexLine(text: string, line: number): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const isLet = /^\s*let\b/.test(text);
  const isColored = /^\s*(yarn|eye|bead|cut)\b/.test(text);
  while (i < text.length) {
    const c = text[i];
    if (c === " " || c === "\t" || c === "\r" || c === "\u00a0" || c === "\ufeff") { i++; continue; }
    // `#` starts a comment, except for the one colour of a line about yarn or an accessory.
    if (c === "#") {
      const color = isColored && !tokens.some((t) => t.type === "color") ? match(COLOR, text, i) : undefined;
      if (color === undefined) break;
      push("color", color);
      continue;
    }
    let s: string | undefined;
    if ((s = match(ID, text, i)) !== undefined) push("id", s);
    else if ((s = match(NUM, text, i)) !== undefined) push("num", s);
    else if ((s = match(STR, text, i)) !== undefined) push("str", s);
    else if ((s = match(PUNCT, text, i)) !== undefined) push("punct", s);
    else if (isLet && c === "+") push("punct", c);
    else push("bad", String.fromCodePoint(text.codePointAt(i)!));
  }
  return tokens;

  function push(type: TokenType, s: string) {
    tokens.push({ type, text: s, span: { line, col: i + 1, endLine: line, endCol: i + 1 + s.length } });
    i += s.length;
  }
}

function match(re: RegExp, text: string, at: number): string | undefined {
  re.lastIndex = at;
  return re.exec(text)?.[0];
}
