import { FORMAT, NAME } from "../brand.js";
import { HABITS, UNSUPPORTED, UNSUPPORTED_CUES } from "../data/unsupported.js";
import { LOOPS, POPS, POSTS, STITCH_DEFS, SUGAR } from "../data/stitches.js";
import type { Diagnostic, Mode, Span, StuffLevel } from "../types.js";
import { closest, diagnostic, DiagnosticError, fail, joinSpans } from "../validate/diagnostics.js";
import type { CueAst, Item, GridAst, PartAst, PartRef, PatternAst, Ref, RowAst, SpreadItem, StitchItem, Target } from "./ast.js";
import { evaluate, fillIn, settle, SILENT, type Scope } from "./expr.js";
import { readInput, spoken } from "./inputs.js";
import { lexLine, type Token } from "./lexer.js";
import { pickSize, readSizes, type Sizes } from "./sizes.js";

export interface ParseResult { ast?: PatternAst; diagnostics: Diagnostic[] }

const MAX_INT = 100_000;
const CUES = ["stuff", "sew", "tie", "pin", "stiff", "slant", "lay", "up", "view", "eye", "bead", "cut", "glue", "embroider"];
const HEADER = ["pattern", "yarn", "hook", "gauge", "sizes", "input", "let", "def", "grid", "part", "shape"];
/** The most rows that one line can stand for when each of them is read by itself. */
const MAX_EACH = 2000;
/** Words that can stand before or after a number, so no variable can have their name. */
const KEYWORDS = ["skip", "leave", "join", "tch", "color", "mr", "next", "sp", "ring", "below", "skipped"];
const TAKEN = ["in", "x", "around", "grid", "strength", "to", "on", "of", "at", "turn", "lean", "as", "mm", "cm", "sizes", "let", "make", "input", "from", "by", "row", "evenly", "scattered", "round", "up", "down", "min", "max", "stitches", "rows", "width", "height"];

/** Recursive descent over one statement per line. A bad line is reported and skipped. */
export function parse(source: string): ParseResult {
  const diagnostics: Diagnostic[] = [];
  const lines = source.split("\n");
  const ast: PatternAst = {
    name: "", meta: {}, yarns: [], inputs: [], hookMm: 0, gauge: { stitches: 0, rows: 0, cm: 0 }, grids: [], defs: new Map(), parts: [], cues: [],
  };
  const seen: Record<string, boolean> = {};
  const vars = new Map<string, number>(), lengths = new Set<string>(), defs = new Map<string, Token[]>();
  /** Names whose own line is wrong. A number that is not one stands for them, so that what uses them is not blamed too. */
  const broken = new Set<string>();
  const scope = (row?: number): Scope => ({ vars, lengths, gauge: ast.gauge, row, broken });
  const report = (d: Diagnostic) => { if (d.message !== SILENT) diagnostics.push(d); };
  /** What each row of the part in hand says, as it was written, for rows that repeat earlier ones. */
  let said = new Map<number, Token[]>();
  const metaSpans: Record<string, Span> = {};
  let sizes: Sizes | undefined;
  let section: "header" | "part" | "shape" = "header";
  let part: PartAst | undefined;
  let grid: GridAst | undefined;
  let firstPart: Span | undefined;
  let lastSpan: Span = { line: 1, col: 1, endLine: 1, endCol: 1 };

  for (let n = 0; n < lines.length; n++) {
    const read = lexLine(lines[n], n + 1);
    if (read.length === 0) continue;
    // Free text in the header, such as a date, may hold a slash of its own.
    const { tokens, error } = section === "header" && !["hook", "gauge", "input", "let", "def", "part"].includes(read[0].text) ? { tokens: read } as ReturnType<typeof pickSize> : pickSize(read, sizes, read[0].text === "let");
    lastSpan = joinSpans(tokens[0].span, tokens[tokens.length - 1].span);
    try {
      const bad = tokens.find((t) => t.type === "bad") ?? (error && { ...tokens[0], error });
      const colon = (section as string) === "part" && tokens[0].type === "id" && (/^R\d+$/.test(tokens[0].text) || (tokens[0].text === "R" && tokens[1]?.type === "expr")) ? tokens.findIndex((t) => t.text === ":") : -1;
      if (colon > 0 && !bad) rows(tokens, colon, lines[n]);
      // Free text in the header keeps its braces, which are filled in at the end.
      else {
        // A line with a character that cannot be read says that first.
        let ready = tokens;
        try { if (section !== "header" || HEADER.includes(tokens[0].text)) ready = settle(tokens, scope()); }
        catch (e) { if (!bad) throw e; rejectBad(bad); }
        statement(new Line(ready, lines[n], vars, defs, lengths), bad);
      }
    } catch (e) {
      if (!(e instanceof DiagnosticError)) throw e;
      const d = e.diagnostic;
      if (d.code === "E_VERSION") return { diagnostics: [d] };
      if (part && (section as string) === "part" && d.part === undefined) d.part = part.id;
      report(d);
    }
  }

  for (const [key, text] of Object.entries(ast.meta)) {
    try { ast.meta[key] = fillIn(text, metaSpans[key], scope()); }
    catch (e) { if (!(e instanceof DiagnosticError)) throw e; report(e.diagnostic); }
  }
  const at = firstPart ?? lastSpan;
  const missing = (key: string, example: string) => {
    if (seen[key]) return;
    const typo = Object.keys(ast.meta).find((m) => closest(m, [key]) === key);
    diagnostics.push(diagnostic("E_SYNTAX", at, `The header has no \`${key}\` line.`, {
      hint: typo ? `Did you mean \`${key}\` where the header says \`${typo}\`?` : `Add a line such as: ${example}`,
    }));
  };
  if (!diagnostics.some((d) => d.span.line <= at.line && !d.part)) {
    missing("pattern", `pattern "My pattern"`);
    missing("yarn", "yarn main: worsted #d9c7a3");
    missing("hook", "hook 3.5mm");
    missing("gauge", "gauge 20 sc x 22 rows = 10cm");
  }
  if (ast.parts.length === 0 && diagnostics.length === 0)
    diagnostics.push(diagnostic("E_SYNTAX", at, "The file has no parts.", { hint: "Add a part such as: part ball (rounds spiral):" }));
  for (const q of ast.parts)
    if (q.rows.length === 0 && !q.damaged)
      diagnostics.push(diagnostic("E_SYNTAX", q.span, `Part "${q.id}" has no rows.`, { part: q.id, hint: "Add a first row such as: R1: mr 6 (6)" }));
  return { ast, diagnostics };

  /**
   * A row line. Most stand for all of their rows at once. A line that names `row`, widens with `to`, or repeats
   * earlier rows with `as` is read once for each of its rows, because each comes out differently.
   */
  function rows(tokens: Token[], colon: number, text: string) {
    const head = settle(tokens.slice(0, colon), scope()), body = tokens.slice(colon);
    const from = Number(head[0].text.slice(1)), last = head[2] && /^R\d+$/.test(head[2].text) ? head[2] : undefined, to = head[1]?.text === "-" && last ? Number(last.text.slice(1)) : from;
    const whole = joinSpans(tokens[0].span, tokens[tokens.length - 1].span), simple = head.length === 1 || (head.length === 3 && head[1].text === "-" && last);
    const echo = body[1]?.type === "id" && body[1].text === "as";
    const each = simple && (echo || body.some((t) => (t.type === "id" && (t.text === "row" || t.text === "to")) || (t.type === "expr" && /\brow\b/.test(t.text))));
    if (!each) {
      let words: Token[];
      try { words = settle(body, scope()); }
      catch (e) {
        // The rows still count, so that the ones after them are not blamed.
        if (e instanceof DiagnosticError && simple && to >= from) { part?.rows.push({ from, to, items: [], span: whole, broken: true }); e.diagnostic.part = part?.id; e.diagnostic.row = from; }
        throw e;
      }
      statement(new Line([...head, ...words], text, vars, defs, lengths), undefined);
      if (simple) for (let n = from; n <= to && n - from <= MAX_INT; n++) said.set(n, body);
      return;
    }
    if (to < from && !(last?.chosen && to === from - 1)) fail("E_ROW_NUMBER", whole, `The range R${from}-R${to} runs backwards.`, { hint: `Write R${to}-R${from}.` });
    if (to - from >= MAX_EACH) fail("E_LIMIT", whole, `This line stands for ${to - from + 1} rows that are each worked out by themselves, and ${MAX_EACH} is the most.`, { hint: "Check the row numbers." });
    let source: { a: number; b: number } | undefined;
    if (echo) {
      const p = new Line(settle(body.slice(2), scope()), text, vars, defs, lengths), row = () => {
        const t = p.next();
        if (!t || !/^R\d+$/.test(t.text)) p.expected("the rows to repeat, such as `as R3-R6`", t);
        return Number(t!.text.slice(1));
      };
      const a = row(), b = p.accept("-") ? row() : a;
      p.end();
      let missing: number | undefined = b < a ? b : undefined;
      for (let n = a; n <= b && missing === undefined && n - a <= MAX_EACH; n++) if (!said.has(n)) missing = n;
      if (missing !== undefined || b >= from) fail("E_UNKNOWN_REF", whole, b < a ? `The rows R${a}-R${b} run backwards.` : b >= from ? `Rows can only repeat rows above them, and R${b} is not above R${from}.` : `There is no row ${missing} above this line to repeat.`, { part: part?.id, hint: "Name rows that come earlier in the same part, for example `R7-R30: as R3-R6`." });
      source = { a, b };
    }
    const seen = new Set<string>();
    for (let n = from; n <= to; n++) {
      const of = source && source.a + ((n - from) % (source.b - source.a + 1)), words = of === undefined ? body : said.get(of)!.map((t) => ({ ...t, span: whole }));
      const name: Token = { type: "id", text: `R${n}`, span: joinSpans(head[0].span, head[head.length - 1].span), chosen: true };
      const before = part?.rows.length ?? 0;
      try {
        try { statement(new Line([name, ...settle(words, scope(n))], text, new Map(vars).set("row", n), defs, lengths), undefined); }
        catch (e) {
          if (!(e instanceof DiagnosticError)) throw e;
          // The row still counts, so that the ones after it are not blamed.
          if (part && part.rows.length === before) part.rows.push({ from: n, to: n, items: [], span: whole, broken: true });
          throw new DiagnosticError({ ...e.diagnostic, part: part?.id, row: n });
        }
      } catch (e) {
        if (!(e instanceof DiagnosticError)) throw e;
        const d = e.diagnostic, key = `${d.code} ${d.message.replace(/\d+/g, "0")}`;
        if (!seen.has(key)) report(d);
        seen.add(key);
      }
      const made = part?.rows[part.rows.length - 1];
      if (of !== undefined && made && made.from === n && !made.broken) made.echo = of;
      said.set(n, words);
    }
  }

  function statement(p: Line, bad: Token | undefined) {
    const head = p.peek()!;
    const word = head.type === "id" ? head.text : "";
    const next = p.peek(1);

    if (word === "part" && next?.type === "id") {
      section = "part";
      firstPart ??= p.whole();
      part = undefined;
      said = new Map();
      part = parsePart(p, bad);
      ast.parts.push(part);
      return;
    }
    if (word === "shape" && (next === undefined || next.text === ":")) {
      section = "shape";
      p.next(); p.expect(":", "`:` after `shape`"); p.end();
      return;
    }
    if (section === "header") {
      if (head.type === "str" && grid) return gridRow(p, bad, grid);
      if (grid && !grid.rows.length) { const { id, span } = grid; grid = undefined; fail("E_SYNTAX", span, `The chart "${id}" has no lines.`, { hint: "Put its lines below it in double quotes, for example: \"..x..\"" }); }
      if (word !== "grid") grid = undefined;
      return header(p, word, bad);
    }
    if (section === "shape") {
      rejectBad(bad);
      ast.cues.push(parseCue(p, word));
      return;
    }
    // Inside a part. `part` is undefined when its own header line was unreadable.
    if (/^R\d+$/.test(word)) {
      const row = parseRow(p, bad, part?.id);
      // A range that ends just before it begins has no rows in this size.
      if (row.row.to >= row.row.from || row.error) part?.rows.push(row.row);
      if (row.error) throw new DiagnosticError(row.error);
      if (part?.endingSpan)
        fail("E_SYNTAX", p.whole(), `Row ${row.row.from} comes after the part was finished.`, { hint: "Move `close` or `fasten off` to the end of the part." });
      return;
    }
    if (word === "close" || word === "fasten") {
      p.next();
      if (word === "fasten") p.expect("off", "`off` after `fasten`");
      p.end();
      if (!part) return;
      if (part.endingSpan) fail("E_SYNTAX", p.whole(), "The part already has an ending.", { hint: "Keep one of `close` and `fasten off`." });
      part.ending = word === "close" ? "close" : "fasten-off";
      part.endingSpan = p.whole();
      return;
    }
    if (word === "note") {
      rejectBad(bad);
      p.next();
      const t = p.next();
      if (t?.type !== "str") p.expected("text in double quotes after `note`", t, "For example: note \"Place the eyes now.\"");
      p.end();
      const text = fillIn(t!.text.slice(1, -1).trim(), t!.span, scope());
      if (!text) fail("E_SYNTAX", t!.span, "The note is empty.", { hint: "Write something in it, or remove the line." });
      part?.notes.push({ text, after: part.endingSpan ? Infinity : part.rows[part.rows.length - 1]?.to ?? -1, span: p.whole() });
      return;
    }
    if (word === "grid" && next?.type === "id") fail("E_SYNTAX", p.whole(), "A chart comes before the parts.", { hint: "Move it between the header and the first part." });
    if (part) part.damaged = true;
    if (word === "let" || word === "sizes" || word === "def" || word === "input") fail("E_SYNTAX", p.whole(), `\`${word}\` belongs in the header.`, { hint: "Move it above the first part." });
    if (UNSUPPORTED[word]) unsupported(word, head.span);
    if (CUES.includes(word))
      fail("E_SYNTAX", head.span, `\`${word}\` is a shaping cue and belongs in the shape block.`, { hint: "Put a line `shape:` before the cues." });
    fail("E_SYNTAX", head.span, `Expected a row, an ending, a part or \`shape:\`, but found \`${head.text}\`.`, {
      hint: /^(r|rnd|round|row)\d*$/i.test(word) ? "Rows are written with a capital R and a number, for example `R3: sc 12 (12)`." : "A row looks like `R3: [sc, inc] x6 (18)`.",
    });
  }

  function gridRow(p: Line, bad: Token | undefined, g: GridAst) {
    rejectBad(bad);
    const t = p.next()!, cells = [...t.text.slice(1, -1)].map((c, i) => ({ c, i })).filter(({ c }) => c !== " ");
    p.end();
    const wrong = cells.find(({ c }) => !Object.hasOwn(g.key, c));
    // The line still counts, so that the ones after it are not blamed.
    g.rows.push(cells.map(({ c }) => (Object.hasOwn(g.key, c) ? g.key[c] : Object.values(g.key)[0])));
    if (wrong) fail("E_SYNTAX", t.span, `The chart "${g.id}" does not say which yarn \`${wrong.c}\` is.`, { hint: `Its key has ${Object.keys(g.key).map((k) => `\`${k}\``).join(", ")}. Add \`"${wrong.c}" ${ast.yarns[0]?.id ?? "main"}\` to the line \`grid ${g.id}\`.` });
    const wide = g.rows[0].length;
    if (!cells.length || cells.length !== wide) fail("E_SYNTAX", t.span, cells.length ? `This line of the chart "${g.id}" has ${cells.length} stitches, but the first has ${wide}.` : "This line of the chart is empty.", { expected: wide || undefined, actual: cells.length, hint: "Every line of a chart is equally wide, with one character for each stitch. Spaces do not count." });
  }

  function header(p: Line, word: string, bad: Token | undefined) {
    const once = (key: string) => {
      if (seen[key]) fail("E_DUPLICATE", p.whole(), `The header has more than one \`${key}\` line.`, { hint: "Keep one of them." });
      seen[key] = true;
    };
    const head = p.peek()!;
    if (word === NAME && p.peek(1)?.type === "num") {
      p.next();
      const v = p.int("a version number");
      if (v.value > FORMAT)
        fail("E_VERSION", p.whole(), `This file uses format ${v.value}, but this tool only understands up to ${FORMAT}.`, { hint: `Update ${NAME}, or remove the line if the file does not need the newer format.` });
      return p.end();
    }
    if (HEADER.includes(word)) rejectBad(bad);
    switch (word) {
      case "pattern": {
        once("pattern"); p.next();
        const t = p.next();
        if (t?.type !== "str") p.expected("a name in double quotes", t);
        ast.name = t!.text.slice(1, -1);
        return p.end();
      }
      case "yarn": {
        seen.yarn = true; p.next();
        const id = p.id("a yarn name");
        p.expect(":", "`:` after the yarn name");
        const words: Token[] = [];
        while (p.peek() && p.peek()!.type !== "color") words.push(p.next()!);
        if (words.length === 0) p.expected("a yarn weight such as `worsted`", p.peek());
        const color = p.next();
        if (!color) p.expected("a colour such as `#8a5a3c`", undefined);
        let ball: { g: number; m: number } | undefined;
        if (p.accept(",")) {
          const g = p.number("the weight of a ball, such as `50g`").value;
          p.expect("g", "`g`"); p.expect("=", "`=` and the length of the ball");
          const m = p.number("the length of a ball, such as `125m`").value;
          p.expect("m", "`m`");
          if (!(g > 0 && m > 0)) fail("E_SYNTAX", p.whole(), "A ball weighs and measures more than 0.", { hint: "For example: yarn main: worsted #d9c7a3, 50g = 90m" });
          ball = { g, m };
        }
        p.end();
        if (ast.yarns.some((y) => y.id === id.text))
          fail("E_DUPLICATE", id.span, `Yarn "${id.text}" is defined twice.`, { hint: "Give each yarn its own name." });
        const hex = color!.text.toLowerCase();
        ast.yarns.push({
          id: id.text, span: p.whole(),
          yarn: {
            weight: p.source(words[0].span, words[words.length - 1].span),
            color: longColor(hex), ...(ball && { ball }),
          },
        });
        return;
      }
      case "sizes": {
        once("sizes");
        const r = readSizes(p.all(), p.text);
        if (r.error) fail("E_SYNTAX", p.whole(), `Expected ${r.error}.`, { hint: "For example: sizes S, M, L make M" });
        const twice = r.names.find((s, i) => r.names.indexOf(s) !== i), at = r.make === undefined ? 0 : r.names.indexOf(r.make);
        if (twice !== undefined) fail("E_DUPLICATE", p.whole(), `The size "${twice}" is named twice.`, { hint: "Give each size its own name." });
        sizes = { names: r.names, at: Math.max(0, at) };
        ast.sizes = r.names; ast.size = r.names[sizes.at];
        if (at < 0) fail("E_UNKNOWN_REF", p.whole(), `There is no size "${r.make}" to make.`, { hint: `The sizes are ${r.names.join(", ")}.` });
        return;
      }
      case "input": case "let": {
        // What a wrong line names is known all the same, so that the rows using it are not blamed too.
        const name = p.peek(1), free = name?.type === "id" && !vars.has(name.text) && !defs.has(name.text) && !TAKEN.includes(name.text) && !KEYWORDS.includes(name.text) && !/^[xR]\d*$/.test(name.text) && !LOOPS[name.text] && !resolveStitch(name.text);
        try { return word === "input" ? input() : sum(); }
        catch (e) {
          if (name?.type === "id") broken.add(name.text);
          if (free) vars.set(name.text, NaN);
          throw e;
        }
      }
    }
    return other();

    function input() {
        const { input, error } = readInput(p.all());
        if (error) p.expected(error.what, error.at, error.hint);
        const { id, unit, min, max, step, initial, value } = input!, name = p.all()[1];
        if (TAKEN.includes(id) || KEYWORDS.includes(id) || /^[xR]\d*$/.test(id) || LOOPS[id] || resolveStitch(id)) fail("E_SYNTAX", name.span, `\`${id}\` has a meaning already, so it cannot name a number.`, { hint: "Use another word, for example: input length = 20cm from 10cm to 40cm" });
        if (vars.has(id) || defs.has(id)) fail("E_DUPLICATE", name.span, `\`${id}\` is set twice.`, { hint: "Give each number its own name." });
        const range = `from ${spoken(min, unit)} to ${spoken(max, unit)}`;
        if (!(min < max)) fail("E_SYNTAX", p.whole(), `\`${id}\` goes ${range}, which leaves nothing to choose.`, { hint: "Give the smallest number first, and a larger one after `to`." });
        if (!(step > 0)) fail("E_SYNTAX", p.whole(), "A step is more than 0.", { hint: "For example: by 0.5cm" });
        for (const [v, what] of [[initial, "begins at"], [value, "is made with"]] as const)
          if (!(v >= min && v <= max)) fail("E_LIMIT", p.whole(), `\`${id}\` ${what} ${spoken(v, unit)}, but it goes ${range}.`, { expected: v < min ? min : max, actual: v, hint: "Choose a number inside the range, or widen the range." });
        if (!unit && [initial, value, min, max, step].some((v) => !Number.isInteger(v))) fail("E_SYNTAX", p.whole(), `\`${id}\` is a number of things, so it has no decimal point.`, { hint: "Give whole numbers, or a length such as `7.5cm`." });
        vars.set(id, unit === "cm" ? Math.round(value * 1e6) / 1e5 : value);
        if (unit) lengths.add(id);
        ast.inputs.push({ ...input!, span: p.whole() });
    }
    function sum() {
        p.next();
        const id = p.id("a name for the number");
        if (TAKEN.includes(id.text) || /^[xR]\d+$/.test(id.text) || LOOPS[id.text] || resolveStitch(id.text)) fail("E_SYNTAX", id.span, `\`${id.text}\` has a meaning already, so it cannot name a number.`, { hint: "Use another word, for example: let body = 24" });
        if (vars.has(id.text)) fail("E_DUPLICATE", id.span, `\`${id.text}\` is set twice.`, { hint: "Give each number its own name." });
        p.expect("=", "`=`");
        const sum = evaluate(p.left(), p.whole(), scope()), value = sum.v;
        if (value < 0 || value > MAX_INT) fail("E_LIMIT", p.whole(), `\`${id.text}\` comes to ${value}, but it must be from 0 to ${MAX_INT}.`, { hint: "Check the sum." });
        if (sum.length) lengths.add(id.text);
        vars.set(id.text, value);
    }
    function other() { switch (word) {
      case "def": {
        p.next();
        const id = p.id("a name for the group"), known = [...KEYWORDS, ...TAKEN];
        if (known.includes(id.text) || /^[xR]\d+$/.test(id.text) || LOOPS[id.text] || resolveStitch(id.text)) fail("E_SYNTAX", id.span, `\`${id.text}\` has a meaning already, so it cannot name a group.`, { hint: "Use another word, for example: def shell = (dc 5) in next" });
        if (defs.has(id.text) || vars.has(id.text)) fail("E_DUPLICATE", id.span, `\`${id.text}\` is defined twice.`, { hint: "Give each group its own name." });
        p.expect("=", "`=` and the stitches");
        const body = p.left(), items = sequence(p, false);
        p.end();
        const odd = items.find((i) => i.type === "on" || i.type === "leave" || i.type === "join" || i.type === "tch");
        if (odd) fail("E_MODE", odd.span, `\`${odd.type}\` belongs to one row, so it cannot be part of a named group.`, { hint: "Write it in the row." });
        if (!items.length) fail("E_SYNTAX", p.whole(), "The group has no stitches in this size.", { hint: "Leave it out where it is used." });
        defs.set(id.text, body); ast.defs.set(id.text, items);
        return;
      }
      case "grid": {
        p.next();
        const id = p.id("a name for the chart"), key: Record<string, string> = {};
        p.expect(":", "`:` after the name of the chart");
        do {
          const t = p.next(), char = t?.type === "str" ? t.text.slice(1, -1) : "";
          if ([...char].length !== 1 || char === " ") p.expected("one character in double quotes", t, "The key of a chart says which yarn each character is: grid heart: \".\" white, \"x\" red");
          if (Object.hasOwn(key, char)) fail("E_DUPLICATE", t!.span, `The key says twice what \`${char}\` is.`, { hint: "Keep one of them." });
          const yarn = p.id("a yarn name"), near = closest(yarn.text, ast.yarns.map((y) => y.id));
          if (!ast.yarns.some((y) => y.id === yarn.text)) fail("E_UNKNOWN_REF", yarn.span, `There is no yarn called "${yarn.text}" above this chart.`, { hint: near ? `Did you mean \`${near}\`?` : `Add a line such as: yarn ${yarn.text}: worsted #d9c7a3` });
          key[char] = yarn.text;
        } while (p.accept(","));
        p.end();
        if (ast.grids.some((g) => g.id === id.text)) fail("E_DUPLICATE", id.span, `The chart "${id.text}" is defined twice.`, { hint: "Give each chart its own name." });
        grid = { id: id.text, key, rows: [], span: p.whole() };
        ast.grids.push(grid);
        return;
      }
      case "hook": {
        once("hook"); p.next();
        ast.hookMm = p.number("a hook size").value;
        p.expect("mm", "`mm` after the hook size");
        if (ast.hookMm <= 0) fail("E_SYNTAX", p.whole(), "The hook size must be more than 0.", { hint: "For example: hook 3.5mm" });
        return p.end();
      }
      case "gauge": {
        once("gauge"); p.next();
        const stitches = p.int("a number of stitches").value;
        p.expect("sc", "`sc`, because the gauge is given in single crochet");
        p.expect("x", "`x`");
        const rows = p.int("a number of rows").value;
        p.expect("rows", "`rows`"); p.expect("=", "`=`");
        const cm = p.number("a length").value;
        p.expect("cm", "`cm`"); p.end();
        if (!(stitches > 0 && rows > 0 && cm > 0)) fail("E_SYNTAX", p.whole(), "Every number in the gauge must be more than 0.", { hint: "For example: gauge 20 sc x 22 rows = 10cm" });
        ast.gauge = { stitches, rows, cm };
        return;
      }
    }
    if (/^R\d+$/.test(word) || word === "part")
      fail("E_SYNTAX", head.span, word === "part" ? "Expected a part name after `part`." : "This row is not inside a part.", { hint: "Start a part first, for example: part head (rounds spiral):" });
    if (word === "" || word === "shape") p.expected("a header line such as `pattern`, `yarn`, `hook` or `gauge`", head);
    // Unknown fields are kept as they are, so that newer files and personal notes survive.
    if (word in ast.meta) fail("E_DUPLICATE", head.span, `The header field \`${word}\` is given twice.`, { hint: "Keep one of them." });
    p.next();
    if (p.peek()?.text === ":") p.next();
    const rest = p.rest();
    ast.meta[word] = /^".*"$/.test(rest) ? rest.slice(1, -1) : rest;
    metaSpans[word] = p.whole();
    }
  }
}

function rejectBad(bad: Token | undefined) {
  if (bad?.error) throw new DiagnosticError(bad.error);
  if (bad) fail("E_SYNTAX", bad.span, `Unexpected character \`${bad.text}\`.`, {
    hint: bad.text === "*" ? "Repeats are written with square brackets: `[sc, inc] x6`."
      : bad.text === "×" ? "Use the letter x: `[sc, inc] x6`."
      : bad.text === "–" || bad.text === "—" ? "Use a plain hyphen: `R6-R11`."
      : bad.text === '"' ? "Close the quoted text with another double quote." : "Remove it, or start a comment with `#`.",
  });
}

function unsupported(name: string, span: Span): never {
  return fail("E_UNSUPPORTED", span, `\`${name}\` belongs to a technique that is not supported yet: ${UNSUPPORTED[name] ?? UNSUPPORTED_CUES[name]}.`, {
    hint: "Use ch, slst, sc, hdc, dc, tr and dtr with increases, decreases, `blo` and `flo` instead.",
  });
}

function parsePart(p: Line, bad: Token | undefined): PartAst {
  rejectBad(bad);
  p.next();
  const id = p.id("a part name");
  const times = p.times();
  if (times && times.value < 1) fail("E_SYNTAX", times.span, "A part must be made at least once.", { hint: "For example: part ear x2 (rounds spiral):" });
  const modes = "`(rounds spiral)`, `(rounds joined)` or `(rows)`";
  p.expect("(", modes);
  const kind = p.next();
  let mode: Mode;
  if (kind?.text === "rows") mode = "rows";
  else if (kind?.text === "rounds") {
    const how = p.next();
    if (how?.text !== "spiral" && how?.text !== "joined") p.expected("`spiral` or `joined` after `rounds`", how);
    mode = how!.text === "spiral" ? "rounds-spiral" : "rounds-joined";
  } else p.expected(modes, kind);
  p.expect(")", "`)`"); p.expect(":", "`:` at the end of the part line"); p.end();
  return {
    id: id.text, copies: times?.value ?? 1, indexed: times !== undefined, mode: mode!, rows: [], notes: [], ending: "fasten-off", span: p.whole(), damaged: false,
  };
}

/** Always returns a row, so that a broken line does not upset the numbering of the ones after it. */
function parseRow(p: Line, bad: Token | undefined, part: string | undefined): { row: RowAst; error?: Diagnostic } {
  const row: RowAst = { from: Number(p.next()!.text.slice(1)), to: 0, items: [], span: p.whole(), broken: false };
  row.to = row.from;
  try {
    if (p.accept("-")) {
      const to = p.next();
      if (!to || !/^R\d+$/.test(to.text)) p.expected("a row such as `R11` after `-`", to);
      row.to = Number(to!.text.slice(1));
      if (row.to < row.from && !(to!.chosen && row.to === row.from - 1)) fail("E_ROW_NUMBER", joinSpans(p.whole(), to!.span), `The range R${row.from}-R${row.to} runs backwards.`, { hint: `Write R${row.to}-R${row.from}.` });
      if (row.to - row.from > MAX_INT) fail("E_LIMIT", p.whole(), "The row range is too long.", { hint: "Check the row numbers." });
    }
    rejectBad(bad);
    p.expect(":", "`:` after the row number");
    row.items = sequence(p, false);
    if (!row.items.length) fail("E_SYNTAX", p.whole(), `Row ${row.from} has no stitches in this size.`, { hint: "To leave out whole rows in a size, end the range before it begins: `R5-R4/6/8: sc 20`." });
    if (p.peek()?.text === "(") {
      const open = p.next()!;
      const n = p.int("a stitch count");
      const close = p.expect(")", "`)` after the stitch count");
      row.count = n.value; row.countSpan = joinSpans(open.span, close.span);
    }
    p.end();
    return { row };
  } catch (e) {
    if (!(e instanceof DiagnosticError)) throw e;
    const count = /\(\s*(\d+)\s*\)\s*(?:#.*)?$/.exec(p.text);
    if (count) row.count = Number(count[1]);
    row.broken = true; row.items = [];
    return { row, error: { ...e.diagnostic, part, row: row.from } };
  }
}

function sequence(p: Line, inGroup: boolean): Item[] {
  const items = [item(p, inGroup)];
  while (p.accept(",")) items.push(item(p, inGroup));
  // `[dec] x0/1/2` leaves the item out of the first size.
  const some = items.filter((i) => !(i.type === "repeat" ? i.times === 0 || !i.items.length : i.type === "group" ? !i.items.length : (i.type === "stitch" || i.type === "skip" || i.type === "tch") && i.n === 0));
  return some;
}

function item(p: Line, inGroup: boolean): Item {
  const t = p.peek();
  if (!t) p.expected("a stitch", t);
  const start = t!.span;
  const outside = (what: string) => {
    if (inGroup) fail("E_SYNTAX", start, `${what} cannot be used inside a group.`, { hint: "A group holds only stitches and chains, for example `(sc, ch 2, sc) in sp`." });
  };

  if (t!.text === "[") {
    p.next();
    const items = sequence(p, inGroup);
    p.expect("]", "`,` or `]`");
    const times = repeatCount(p);
    if (!times) p.expected("`x` and a number, or `around`, after `]`", p.peek());
    if (times!.value === "around") outside("`around`");
    return { type: "repeat", items, times: times!.value, timesSpan: times!.span, bracketed: true, span: joinSpans(start, p.last()) };
  }
  if (t!.text === "(") {
    outside("Another group");
    p.next();
    const items = sequence(p, true);
    p.expect(")", "`,` or `)`");
    if (p.peek()?.text !== "in") {
      const tail = p.peek();
      p.expected("`in` after the group, for example `(dc 5) in next`", tail, tail && /^x\d*$/.test(tail.text) ? "Repeats use square brackets: `[sc, inc] x6`. Round brackets put several stitches into one place." : undefined);
    }
    return shorthand(p, { type: "group", items, target: target(p)!, span: joinSpans(start, p.last()) }, inGroup);
  }
  if (t!.type !== "id") p.expected("a stitch, `[`, `(`, `skip`, `leave`, `tch`, `join` or `color`", t);

  const def = p.def(t!.text);
  if (def) {
    p.next();
    // Its stitches belong to the line that uses it.
    const inner = new Line(def.map((q) => ({ ...q, span: start })), p.text, ...p.names()), items = sequence(inner, inGroup), times = repeatCount(p);
    return { type: "repeat", items, times: times?.value ?? 1, timesSpan: times?.span ?? start, bracketed: true, name: t!.text, ...(!times && { once: true }), span: joinSpans(start, p.last()) };
  }
  switch (t!.text) {
    case "skip": {
      outside("`skip`"); p.next();
      const n = p.atNumber() ? p.int("a number").value : 1;
      return { type: "skip", n, span: joinSpans(start, p.last()) };
    }
    case "on": {
      outside("`on`"); p.next();
      const opposite = p.peek()?.text === "other" && p.peek(1)?.text === "side";
      if (!opposite && !(p.peek()?.text === "side" && p.peek(1)?.text === "of")) {
        const ref = parseRef(p);
        return { type: "on", ref, span: joinSpans(start, ref.span) };
      }
      if (opposite) p.next();
      p.next(); p.expect("of", "`of` and a part, for example `on side of body`");
      const side = opposite ? "other side" : "side", bare = parsePartRef(p);
      if (!p.accept(".")) return { type: "on", ref: bare, side, span: joinSpans(start, bare.span) };
      const row = () => {
        const r = p.id("a row such as `R4`");
        if (!/^R\d+$/.test(r.text)) fail("E_SYNTAX", r.span, `\`${r.text}\` is not a row.`, { hint: "Name rows, for example `on side of body.R1..R12`." });
        return Number(r.text.slice(1));
      };
      const from = row(), to = p.accept("..") ? row() : from, span = joinSpans(bare.span, p.last());
      return { type: "on", ref: { ...bare, row: Math.min(from, to), span }, side, toRow: Math.max(from, to), span: joinSpans(start, span) };
    }
    case "leave": outside("`leave`"); p.next(); return { type: "leave", span: start };
    case "join": outside("`join`"); p.next(); return { type: "join", span: start };
    case "color": {
      outside("`color`"); p.next();
      return { type: "color", yarn: p.id("a yarn name").text, span: joinSpans(start, p.last()) };
    }
    case "tch": {
      p.next();
      const n = p.int("a number of chains after `tch`");
      if (n.value < 1 && !n.given) fail("E_SYNTAX", n.span, "A turning chain needs at least one chain.", { hint: "Remove it, or write `tch 1`." });
      let as: Token | undefined;
      if (p.accept("as")) {
        as = p.id("a stitch after `as`");
        if (!STITCH_DEFS[as.text] || STITCH_DEFS[as.text].bases === 0) unknownStitch(as);
      }
      return { type: "tch", n: n.value, as: as?.text, asSpan: as?.span, span: joinSpans(start, p.last()) };
    }
  }
  return shorthand(p, stitch(p), inGroup);
}

/** `inc x6` is short for `[inc] x6`. */
function shorthand(p: Line, inner: Item, inGroup: boolean): Item {
  const times = repeatCount(p);
  if (!times) return inner;
  if (inGroup && times.value === "around") fail("E_SYNTAX", times.span, "`around` cannot be used inside a group.", { hint: "Give a number of repeats." });
  return { type: "repeat", items: [inner], times: times.value, timesSpan: times.span, bracketed: false, span: joinSpans(inner.span, times.span) };
}

function repeatCount(p: Line): { value: number | "around"; span: Span } | undefined {
  const t = p.peek();
  if (t?.text === "around") { p.next(); return { value: "around", span: t.span }; }
  const times = p.times();
  if (times && times.value < 1 && !times.given) fail("E_SYNTAX", times.span, "A repeat needs at least one time.", { hint: "Remove the repeat, or give a number from 1." });
  return times;
}

function stitch(p: Line): StitchItem | SpreadItem {
  let t = p.next()!;
  const start = t.span;
  let loop: string | undefined;
  if (LOOPS[t.text]) { loop = t.text; t = p.id(`a stitch after \`${loop}\``); }
  if (t.text !== "mr" && !resolveStitch(t.text)) unknownStitch(t, p.names()[1] && [...p.names()[1]!.keys()]);
  if (loop && resolveStitch(t.text)?.site) fail("E_SYNTAX", joinSpans(start, t.span), "A post stitch goes around the stitch below, so it has no loop to choose.", { hint: `Write \`${t.text}\` without \`${loop}\`.` });
  const s: StitchItem = { type: "stitch", name: t.text, nameSpan: t.span, loop, span: start };
  if (p.peek()?.text === "grid") {
    p.next();
    const id = p.id("the name of a chart after `grid`"), form = resolveStitch(t.text);
    s.grid = id.text; s.span = joinSpans(start, id.span);
    if (!form || form.make > 1 || form.over > 1 || STITCH_DEFS[form.kind].bases === 0) fail("E_SYNTAX", s.span, `\`${t.text}\` cannot follow a chart, which has one stitch for each place.`, { hint: `For example: \`sc grid ${id.text}\`.` });
    return s;
  }
  if (p.peek()?.text === "to") {
    const form = resolveStitch(t.text), plain = form && !form.site && !form.pop && form.make === 1 && form.over === 1 && STITCH_DEFS[form.kind].bases === "any";
    if (!plain) fail("E_SYNTAX", joinSpans(start, p.peek()!.span), `\`${t.text}\` cannot be widened or narrowed with \`to\`.`, { hint: "Use a plain stitch, for example `sc to 42` or `dc to 42`." });
    p.next();
    const n = p.int("how many stitches the row comes to, after `to`");
    if (n.value < 1) fail("E_SYNTAX", n.span, "A row comes to at least 1 stitch.", { hint: "For example: `dc to 42`." });
    const how = p.accept("scattered") ? "scattered" : (p.accept("evenly"), "evenly");
    return { type: "spread", name: t.text, loop, to: n.value, how, span: joinSpans(start, p.last()) };
  }
  if (p.atNumber()) {
    const n = p.int("a number");
    if (n.value < 1 && !n.given) fail("E_SYNTAX", n.span, "A stitch needs a number from 1.", { hint: "Remove the stitch, or give a number from 1." });
    s.n = n.value; s.nSpan = n.span;
  }
  if (p.peek()?.text === "in") s.target = target(p);
  const at = p.peek();
  if (at?.text === "@") {
    p.next();
    const label = p.id("a label after `@`");
    if (/^R\d+$/.test(label.text)) fail("E_SYNTAX", label.span, `\`${label.text}\` looks like a row and cannot be a label.`, { hint: "Use a word, such as `@tip`." });
    s.label = label.text; s.labelSpan = joinSpans(at.span, label.span);
  }
  s.span = joinSpans(start, p.last());
  return s;
}

function target(p: Line): Target {
  const start = p.next()!.span;
  const t = p.peek();
  if (t?.type === "id") {
    if (p.peek(1)?.text === "." || p.peek(1)?.text === "[") {
      const ref = parseRef(p);
      return { type: "ref", ref, span: joinSpans(start, ref.span) };
    }
    if (t.text === "next" || t.text === "sp" || t.text === "ring") {
      p.next();
      return { type: t.text, span: joinSpans(start, t.span) };
    }
    if (t.text === "ch") {
      p.next();
      const n = p.int("a number after `in ch`, counted from the hook");
      if (n.value < 1) fail("E_SYNTAX", n.span, "Chains are counted from 1, which is the one next to the hook.", { hint: "For example: `ch 3, hdc in ch 3`." });
      return { type: "chain", n: n.value, span: joinSpans(start, n.span) };
    }
    if (t.text === "skipped") {
      p.next();
      const lap = p.accept("behind") ? -1 : p.accept("front") ? 1 : undefined;
      return { type: "skipped", ...(lap && { lap }), span: joinSpans(start, p.last()) };
    }
    if (t.text === "below") {
      p.next();
      const n = p.atNumber() ? p.int("a number of rows") : { value: 1, span: t.span };
      if (n.value < 1) fail("E_SYNTAX", n.span, "`below` goes at least one row down.", { hint: "To work into the next stitch, use `in next`." });
      return { type: "below", rows: n.value, span: joinSpans(start, n.span) };
    }
    if (UNSUPPORTED[t.text]) unsupported(t.text, t.span);
  }
  return p.expected("`next`, `sp`, `ring`, `skipped`, `ch 3` or a reference such as `head.R2[3]` after `in`", t, t?.text === "same" || t?.text === "st" ? "To put several stitches into one, write `(sc 3) in next`." : undefined);
}

export interface StitchForm {
  kind: string; make: number; over: number;
  /** Where in its base, if not the top. */
  site?: string;
  /** Legs in one place that stand out of the fabric, and the name of such a stitch. */
  legs?: number; pop?: string;
}

export function resolveStitch(name: string): StitchForm | undefined {
  if (Object.hasOwn(SUGAR, name)) return SUGAR[name];
  if (Object.hasOwn(STITCH_DEFS, name)) return { kind: name, make: 1, over: 1 };
  if (Object.hasOwn(POPS, name)) return { ...POPS[name], make: 1, over: 1, pop: name };
  const pop = /^([a-z]+?)(\d+)([a-z]+)$/.exec(name);
  if (pop && Object.hasOwn(POPS, pop[3]) && Object.hasOwn(STITCH_DEFS, pop[1]) && STITCH_DEFS[pop[1]].bases === "any" && Number(pop[2]) >= 2 && Number(pop[2]) <= 20)
    return { kind: pop[1], make: 1, over: 1, legs: Number(pop[2]), pop: pop[3] };
  const tog = /^([a-z]+?)(\d+)tog$/.exec(name);
  if (tog && Object.hasOwn(STITCH_DEFS, tog[1]) && STITCH_DEFS[tog[1]].bases === "any") {
    const over = Number(tog[2]);
    if (over >= 2 && over <= 100) return { kind: tog[1], make: 1, over };
  }
  const site = Object.hasOwn(POSTS, name.slice(0, 2)) ? POSTS[name.slice(0, 2)] : undefined;
  if (site && !Object.hasOwn(SUGAR, name.slice(2))) {
    const plain = resolveStitch(name.slice(2));
    if (plain && !plain.site && !plain.pop && plain.kind !== "slst" && STITCH_DEFS[plain.kind].bases !== 0) return { ...plain, site };
  }
  return undefined;
}

function unknownStitch(t: Token, defs: string[] = []): never {
  const name = t.text;
  const extra: Partial<Diagnostic> = {};
  if (Object.hasOwn(UNSUPPORTED, name)) unsupported(name, t.span);
  if (Object.hasOwn(HABITS, name)) extra.hint = HABITS[name];
  else {
    // Terms of the other conventions, read from the stitch table.
    for (const [kind, def] of Object.entries(STITCH_DEFS))
      for (const [terms, term] of Object.entries(def.terms))
        if (!extra.hint && terms !== "us" && term === name) {
          extra.hint = `${terms.toUpperCase()} ${name} is \`${kind}\` in US terms.`;
          extra.fix = { span: t.span, replacement: kind };
        }
    const near = extra.hint ? undefined : closest(name, [...Object.keys(STITCH_DEFS), ...Object.keys(SUGAR), ...Object.keys(POPS), "skip", "leave", "join", "on", "tch", "color", "mr", ...defs]);
    if (near) { extra.hint = `Did you mean \`${near}\`?`; extra.fix = { span: t.span, replacement: near }; }
    extra.hint ??= `Known stitches are ${Object.keys(STITCH_DEFS).join(", ")}, plus inc, dec and forms such as sc2tog, fpdc and bobble. Stitches are named in US terms.`;
  }
  return fail("E_UNKNOWN_STITCH", t.span, `\`${name}\` is not a known stitch.`, extra);
}

export function parsePartRef(p: Line): PartRef {
  const id = p.id("a part name");
  let copy: number | undefined;
  if (p.accept("[")) { copy = p.int("a part number").value; p.expect("]", "`]`"); }
  return { part: id.text, copy, span: joinSpans(id.span, p.last()) };
}

export function parseRef(p: Line): Ref {
  const ref: Ref = parsePartRef(p);
  p.expect(".", "`.` and a row or label, for example `head.R4[2]`");
  const t = p.id("a row such as `R4` or a label");
  if (/^R\d+$/.test(t.text)) {
    ref.row = Number(t.text.slice(1));
    if (p.accept("[")) {
      ref.first = p.int("a stitch number").value;
      ref.last = p.accept("..") ? p.int("a stitch number").value : ref.first;
      p.expect("]", "`]`");
    }
  } else ref.label = t.text;
  ref.span = joinSpans(ref.span, p.last());
  return ref;
}

function parseCue(p: Line, word: string): CueAst {
  const head = p.next()!;
  const span = p.whole();
  const done = (cue: CueAst) => { p.end(); return cue; };
  switch (word) {
    case "stuff": {
      const part = parsePartRef(p);
      const level = p.next();
      if (level?.text !== "light" && level?.text !== "medium" && level?.text !== "firm") p.expected("`light`, `medium` or `firm`", level);
      return done({ type: "stuff", part, level: level!.text as StuffLevel, span });
    }
    case "sew": {
      const from = parseRef(p);
      const flat = p.accept("flat");
      p.expect("to", flat ? "`to`" : "`flat` or `to`");
      const to = parseRef(p);
      return done({ type: "sew", from, flat, to, turn: p.accept("turn") ? angle(p, "degrees around the joint", 360) : 0, span });
    }
    case "tie": {
      const from = parseRef(p);
      p.expect("to", "`to`");
      const to = parseRef(p);
      const lengthMm = p.atNumber() ? p.length() : 0;
      return done({ type: "tie", from, to, lengthMm, strength: strength(p), span });
    }
    case "pin": {
      const ref = parseRef(p);
      p.expect("at", "`at`");
      const atMm: [number, number, number] = [p.length(true), p.length(true), p.length(true)];
      return done({ type: "pin", ref, atMm, strength: strength(p), span });
    }
    case "stiff": {
      const part = parsePartRef(p);
      return done({ type: "stiff", part, value: p.number("a number, where 1 is the default").value, span });
    }
    case "slant": {
      const part = parsePartRef(p);
      return done({ type: "slant", part, value: p.number("how far each round moves sideways, in stitches, such as 0.2").value, span });
    }
    case "lay": return done({ type: "lay", part: parsePartRef(p), span });
    case "up": {
      const from = parseRef(p);
      p.expect("to", "`to`");
      return done({ type: "up", from, to: parseRef(p), span });
    }
    case "view": {
      return done({ type: "view", around: angle(p, "degrees around the model from the front", 360), above: angle(p, "degrees above the model", 90), span });
    }
    case "eye": {
      const sizeMm = size(p), googly = p.accept("googly"), color = p.peek()?.type === "color" ? longColor(p.next()!.text) : undefined;
      p.expect("on", googly || color ? "`on` and a stitch" : "`googly`, a colour, or `on` and a stitch");
      return done({ type: "eye", sizeMm, googly, color, ref: parseRef(p), span });
    }
    case "bead": {
      const sizeMm = size(p), color = colorOf(p);
      p.expect("on", "`on` and a stitch");
      return done({ type: "bead", sizeMm, color, ref: parseRef(p), span });
    }
    case "cut": {
      const name = p.id("a name for the shape"), color = colorOf(p);
      const thickMm = p.atNumber() ? size(p) : 2;
      p.expect(":", "`:` and the outline");
      const points: [number, number][] = [];
      const value = () => (p.accept("-") ? -1 : 1) * p.number("a point of the outline in mm, such as `4 -2.5`").value + 0;
      do points.push([value(), value()]); while (p.accept(","));
      if (points.length < 3 || points.length > 200) fail("E_SYNTAX", span, `The outline has ${points.length} points, but it needs 3 to 200.`, { hint: "List its corners in mm, for example `cut nose #333333: -4 0, 4 0, 0 6`." });
      return done({ type: "cut", name: name.text, nameSpan: name.span, color, thickMm, points, span });
    }
    case "glue": {
      const name = p.id("the name of a `cut` shape");
      p.expect("to", "`to` and a stitch");
      const cue = { type: "glue" as const, name: name.text, nameSpan: name.span, ref: parseRef(p), standing: false, mirrored: false, turn: 0, lean: 0, span };
      for (let t = p.peek(); t; t = p.peek()) {
        if (p.accept("standing")) cue.standing = true;
        else if (p.accept("mirrored")) cue.mirrored = true;
        else if (p.accept("turn")) cue.turn = angle(p, "degrees", 360);
        else if (p.accept("lean")) {
          cue.lean = angle(p, "degrees", 180);
          if (!cue.standing) fail("E_SYNTAX", t.span, "Only a standing shape can lean.", { hint: "Write `standing lean 20`." });
        } else p.expected("`standing`, `mirrored`, `turn 90` or `lean 20`", t);
      }
      return done(cue);
    }
    case "embroider": {
      const yarn = p.id("the name of a yarn"), refs = [parseRef(p)];
      do { p.expect("to", "`to` and the next stitch"); refs.push(parseRef(p)); } while (p.peek());
      return done({ type: "embroider", yarn: yarn.text, yarnSpan: yarn.span, refs, span });
    }
  }
  if (Object.hasOwn(UNSUPPORTED_CUES, word))
    fail("E_UNSUPPORTED", head.span, `\`${word}\` is not supported yet: ${UNSUPPORTED_CUES[word]}.`, { hint: `The shaping cues are ${CUES.join(", ")}.` });
  const near = closest(word, CUES);
  return fail("E_SYNTAX", head.span, `Expected a shaping cue, but found \`${head.text}\`.`, {
    hint: near ? `Did you mean \`${near}\`?` : `The shaping cues are ${CUES.join(", ")}.`,
  });
}

function angle(p: Line, what: string, most: number): number {
  const sign = p.accept("-") ? -1 : 1;
  const n = p.number(what);
  if (n.value > most) fail("E_SYNTAX", n.span, `This angle goes from -${most} to ${most} degrees.`, { hint: most === 90 ? "The first angle goes around the model from the front, and the second above it: `view 30 20`." : "Use a smaller number." });
  return sign * n.value + 0;
}

function size(p: Line): number {
  const start = p.peek()?.span, mm = p.length();
  if (!(mm > 0 && mm <= 1000)) fail("E_SYNTAX", joinSpans(start!, p.last()), "This size must be more than 0 and at most 1 m.", { hint: "For example: `eye 9mm on head.R9[4]`." });
  return mm;
}

function colorOf(p: Line): string {
  const t = p.next();
  if (t?.type !== "color") p.expected("a colour such as `#f0c419`", t);
  return longColor(t!.text);
}

function longColor(text: string): string {
  const hex = text.toLowerCase();
  return hex.length === 4 ? "#" + [...hex.slice(1)].map((c) => c + c).join("") : hex;
}

function strength(p: Line): number {
  if (!p.accept("strength")) return 1;
  const n = p.number("a number from 0 to 1");
  if (n.value > 1) fail("E_SYNTAX", n.span, "Strength goes from 0 to 1.", { hint: "1 is the default and the strongest." });
  return n.value;
}

/** A cursor over the tokens of one line. */
export class Line {
  private i = 0;
  constructor(private tokens: Token[], readonly text: string, private vars?: ReadonlyMap<string, number>, private defs?: ReadonlyMap<string, Token[]>, private lengths?: ReadonlySet<string>) {}

  names() { return [this.vars, this.defs, this.lengths] as const; }
  def(name: string): Token[] | undefined { return this.defs?.get(name); }
  /** What has not been read yet. */
  left(): Token[] { return this.tokens.slice(this.i); }

  all(): Token[] { return this.tokens; }
  /** A number, or the name of one. */
  atNumber(): boolean { const t = this.peek(); return t?.type === "num" || (t?.text === "-" && t.sum !== undefined) || (t?.type === "id" && !!this.vars?.has(t.text)); }

  peek(ahead = 0): Token | undefined { return this.tokens[this.i + ahead]; }
  next(): Token | undefined { return this.tokens[this.i++]; }
  last(): Span { return this.tokens[Math.min(this.i, this.tokens.length) - 1].span; }
  whole(): Span { return joinSpans(this.tokens[0].span, this.tokens[this.tokens.length - 1].span); }
  source(from: Span, to: Span): string { return this.text.slice(from.col - 1, to.endCol - 1); }

  rest(): string {
    if (!this.peek()) return "";
    const s = this.source(this.peek()!.span, this.tokens[this.tokens.length - 1].span);
    this.i = this.tokens.length;
    return s;
  }
  accept(text: string): boolean {
    if (this.peek()?.text !== text) return false;
    this.i++;
    return true;
  }
  expected(what: string, found: Token | undefined, hint?: string): never {
    const end = this.whole();
    const span = found?.span ?? { line: end.line, col: end.endCol, endLine: end.line, endCol: end.endCol + 1 };
    return fail("E_SYNTAX", span, `Expected ${what}, but ${found ? `found \`${found.text}\`` : "the line ends"}.`, {
      hint: hint ?? "Compare the line with the examples in the language reference.",
    });
  }
  expect(text: string, what: string): Token {
    const t = this.next();
    if (t?.text !== text) this.expected(what, t);
    return t!;
  }
  id(what: string): Token {
    const t = this.next();
    if (t?.type !== "id") this.expected(what, t);
    return t!;
  }
  /** `given` numbers come from a size or a variable, where 0 means to leave something out. */
  number(what: string, asLength = false): { value: number; span: Span; given?: boolean; sum?: string } {
    const t = this.next(), named = t?.type === "id" ? this.vars?.get(t.text) : undefined;
    if (t?.text === "-" && t.sum) fail("E_SYNTAX", t.span, `\`${t.sum}\` comes to less than 0.`, { hint: "Keep it at 0 or more, for example with `max(0, …)`." });
    if (!asLength && (t?.length || (named !== undefined && this.lengths?.has(t!.text)))) fail("E_SYNTAX", t!.span, `\`${t!.sum ?? t!.text}\` is a length, and this is a number of something.`, { hint: "`stitches(length)` and `rows(length)` turn a length into a number, for example `{round(stitches(chest))}`." });
    if (named !== undefined && Number.isNaN(named)) fail("E_UNKNOWN_REF", t!.span, SILENT);
    if (named !== undefined) return { value: named, span: t!.span, given: true, sum: t!.text };
    if (t?.type !== "num") this.expected(what, t);
    const value = Number(t!.text);
    if (value > MAX_INT) fail("E_LIMIT", t!.span, `${t!.text} is too large.`, { hint: `Numbers go up to ${MAX_INT}.` });
    return { value, span: t!.span, given: t!.chosen, sum: t!.sum };
  }
  int(what: string): { value: number; span: Span; given?: boolean } {
    const n = this.number(what);
    if (!Number.isInteger(n.value) && n.sum) fail("E_SYNTAX", n.span, `\`${n.sum}\` comes to ${n.value}, and ${what.replace(/^a number of /, "the number of ").replace(/^a number$/, "this")} is a whole number.`, { hint: "Round it: `round(…)` goes to the nearest whole number, `up(…)` and `down(…)` to the next and the one before." });
    if (!Number.isInteger(n.value)) fail("E_SYNTAX", n.span, `Expected ${what} without a decimal point.`, { hint: "Use a whole number." });
    return n;
  }
  /** `x6` or `x 6`. */
  times(): { value: number; span: Span; given?: boolean } | undefined {
    const t = this.peek();
    if (t?.type !== "id") return undefined;
    const m = /^x(\d+)$/.exec(t.text);
    if (m) {
      this.i++;
      if (Number(m[1]) > MAX_INT) fail("E_LIMIT", t.span, `${m[1]} repeats are too many.`, { hint: `Numbers go up to ${MAX_INT}.` });
      return { value: Number(m[1]), span: t.span, given: t.chosen };
    }
    if (t.text !== "x") return undefined;
    this.i++;
    const n = this.int("a number after `x`");
    return { ...n, span: joinSpans(t.span, n.span) };
  }
  /** A length in millimetres. */
  length(signed = false): number {
    const minus = signed && this.accept("-");
    const named = this.peek();
    if (named?.type === "id" && this.lengths?.has(named.text)) { this.next(); const mm = this.vars!.get(named.text)!; return minus ? -mm : mm; }
    const n = this.number("a length such as `6cm`", true).value;
    const unit = this.next();
    if (unit?.text !== "cm" && unit?.text !== "mm") this.expected("`cm` or `mm`", unit);
    const mm = unit!.text === "cm" ? Math.round(n * 1e6) / 1e5 : n;
    return minus ? -mm : mm;
  }
  end(): void {
    const t = this.peek();
    if (!t) return;
    this.expected("the end of the line", t, t.type === "id" || t.text === "[" || t.text === "(" ? "Separate items with commas, for example `sc 3, inc`." : undefined);
  }
}
