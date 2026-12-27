import type { CompileResult } from "../compile/compile.js";
import { gridLines, gridsIn, gridYarns } from "../compile/grids.js";
import { CONVENTIONS, FULL, type Convention, type PhraseKey } from "../data/conventions.js";
import { colorName } from "../data/colors.js";
import { STITCH_DEFS, SUGAR, VIRTUAL_KINDS } from "../data/stitches.js";
import type { Item, OnItem, PartAst, PartRef, Ref, RowAst, StitchItem, Target } from "../parse/ast.js";
import { spoken } from "../parse/inputs.js";
import { resolveStitch } from "../parse/parser.js";
import type { Pattern } from "../types.js";
import { yarnNeeds } from "./yarn.js";

export type Terms = "us" | "uk" | "pt";

/** `full` writes the names of the stitches out, in place of abbreviations. */
export interface WriteOptions { terms: Terms; full?: boolean }

/** One line of the written pattern. `source` is the line of the pattern file it comes from. */
export interface WrittenLine {
  /** For a row: its name, its count, and what to do. */
  row?: { label: string; count: string; phrases: Phrase[] };
  text: string; source?: number;
}

export function exportWritten(result: CompileResult, opts: WriteOptions): string {
  return writtenLines(result, opts).map((l) => l.text).join("\n") + "\n";
}

export function writtenLines(result: CompileResult, opts: WriteOptions): WrittenLine[] {
  if (!result.pattern || !result.ast) throw new Error("Only a compiled pattern can be exported.");
  const convention = CONVENTIONS[opts.terms];
  if (!convention) throw new Error(`Unknown terms "${opts.terms}". Use one of ${Object.keys(CONVENTIONS).join(", ")}.`);
  return new Writer(styled(convention, opts), result.pattern, opts.full).write(result.ast);
}

/** One instruction of a row, or a block of them, to any depth. Together they say what the text of the row says. */
export interface Phrase {
  /** The instruction. Of a block, the place it is worked in, or its name, or nothing. */
  text: string;
  /** Moves with this number belong to it, see `Move.path`. */
  item?: number;
  /** What makes no stitch goes with the first or the last move of the phrase that has the same number. */
  edge?: "first" | "last";
  /** What such an edge is, for those who draw it: stitches skipped, a yarn taken up, or the work turned. */
  skip?: number;
  yarn?: string;
  turn?: true;
  /** The instructions of a block. */
  phrases?: Phrase[];
  /** A block that is repeated, how often. */
  times?: number;
  /** A block that is worked in one place, which `text` names. */
  place?: true;
  /** What the rest of the row is about, such as that it joins the pieces. */
  lead?: true;
  /** A finished piece that the row lies on, and how many stitches of it the next row goes into. */
  on?: { /** Missing for the far side of the chain between the pieces. */ part?: string; name?: string; count?: number };
}

/** One thing to do at a time, for following the pattern with the hook in hand. */
export interface WorkStep {
  /** Stays the same when other rows change: `ear[2].R3`, `ear[2].end`, or the text of a finishing step. */
  id: string;
  /** The piece it belongs to, or the finishing. */
  heading: string;
  text: string;
  /** The text of a row, taken apart. */
  phrases?: Phrase[];
  source?: number;
  /** The stitches it makes. */
  stitches: number[];
  /** Stitches from this one on are not made yet. */
  madeTo: number;
  /** The part in hand and the pieces it stands on. Missing in the finishing, which needs them all. */
  parts?: string[];
  /** What to do stitch by stitch, for counting through the row. */
  moves: Move[];
}

/** One stitch to make. */
export interface Move {
  text: string;
  /** Always one, unless it is something that makes none. */
  stitches: number[];
  /** Its place among the stitches of an increase, or of a group that is worked into one place, and what all of them are. */
  within?: { at: number; of: number; text: string };
  /** The phrase it belongs to: its number at each depth, and which time of a repeat. */
  path: { item: number; at?: number; of?: number }[];
  /** Its place in a run of equal stitches, such as the third of `sc 5`. */
  run?: { at: number; of: number };
  /** Its place in a repeat. */
  repeat?: { at: number; of: number };
}

/** What to have ready besides yarn and hook. */
export function extras(result: CompileResult, opts: WriteOptions): string[] {
  return new Writer(styled(CONVENTIONS[opts.terms], opts), result.pattern!, opts.full).accessories().map((l) => l.text.slice(2));
}

/** `Finished size: about 9.7 x 9.2 x 9.6 cm (3.8 x 3.6 x 3.8 in)`. A flat piece has two sides. */
export function sizeText(cm: { x: number; y: number; z: number }, terms: Terms): string {
  const all = [cm.x, cm.y, cm.z], thick = all.filter((n) => n >= 0.5), flat = thick.length === 2, sides = flat ? thick : all;
  const say = (by: number) => sides.map((n) => (n / by).toFixed(1)).join(" × ");
  return CONVENTIONS[terms].phrases[flat ? "finishedFlat" : "finishedSize"].replace("{cm}", say(1)).replace("{in}", say(2.54));
}

/** Every row of every copy, in the order of work. */
export function workSteps(result: CompileResult, opts: WriteOptions): WorkStep[] {
  if (!result.pattern || !result.ast) throw new Error("Only a compiled pattern can be followed.");
  return new Writer(styled(CONVENTIONS[opts.terms], opts), result.pattern, opts.full).steps(result.ast);
}

/**
 * The sets of stitches that begin with move `i`, as the move after the last of each, from the smallest
 * to the largest: the stitches of an increase or a group, a run such as `sc 5`, one time around a repeat,
 * and all of its times. Empty if the move is in the middle of everything it belongs to.
 */
export function setsFrom(moves: readonly Move[], i: number): number[] {
  const m = moves[i], ends = new Set<number>();
  if (!m) return [];
  const span = (same: (o: Move) => boolean) => {
    if (i > 0 && same(moves[i - 1])) return;
    let end = i + 1;
    while (end < moves.length && same(moves[end])) end++;
    if (end > i + 1) ends.add(end);
  };
  if (m.within?.at === 1) ends.add(Math.min(moves.length, i + m.within.of));
  for (let depth = m.path.length; depth > 0; depth--) {
    const last = m.path[depth - 1], above = (o: Move) => o.path.length >= depth && m.path.slice(0, depth - 1).every((p, k) => o.path[k].item === p.item && o.path[k].at === p.at);
    span((o) => above(o) && o.path[depth - 1].item === last.item && o.path[depth - 1].at === last.at);
    if (last.of) span((o) => above(o) && o.path[depth - 1].item === last.item);
  }
  return [...ends].sort((a, b) => a - b);
}

function styled(c: Convention, opts: WriteOptions): Convention { return opts.full ? { ...c, phrases: { ...c.phrases, ...FULL[c.id] } } : c; }

type Ast = NonNullable<CompileResult["ast"]>;

type Coloured = Exclude<Item, StitchItem> | (StitchItem & { yarn?: string });

class Writer {
  /** Abbreviations met while writing, in order of the stitch table and then of appearance. */
  private readonly key = new Map<string, string>();
  /** The colours that charts give the row being written, by the name of the chart. */
  private colours = new Map<string, string[]>();
  /** The yarn in hand, which rows with a chart name for every stitch. */
  private inHand = "";
  constructor(private readonly c: Convention, private readonly pattern: Pattern, private readonly full = false) {}

  /** Looks up what the charts say for one row, before it is written. */
  private lookUp(p: PartAst, row: number, ast: Ast): void {
    const changes = (items: Item[]): string[] => items.flatMap((i) => (i.type === "repeat" ? changes(i.items) : i.type === "color" ? [i.yarn] : []));
    this.inHand = p.rows.filter((r) => r.from < row).flatMap((r) => changes(r.items)).pop() ?? ast.yarns[0].id;
    this.colours = new Map([...(gridLines(p).get(row) ?? [])].map(([id, at]) => [id, gridYarns(ast.grids.find((g) => g.id === id)!, at)]));
  }

  write(ast: Ast): WrittenLine[] {
    const parts: WrittenLine[] = [];
    for (const p of ast.parts) parts.push(...this.part(p, ast));
    const finishing = this.finishing(ast);
    const gauge = ast.gauge;
    const sc = this.term("sc");

    const out: WrittenLine[] = [{ text: `# ${ast.name}` }, { text: "" }, ...(ast.size === undefined ? [] : [{ text: this.say("size", { name: ast.size }) }, { text: "" }])];
    const meta = Object.entries(ast.meta);
    const made = ast.inputs.map((i) => ({ text: `- ${capital(i.label ?? display(i.id))}: ${spoken(i.value, i.unit)}`, source: i.span.line }));
    if (meta.length || made.length) out.push(...meta.map(([k, v]) => ({ text: `- ${capital(k)}: ${v}` })), ...made, { text: "" });
    out.push({ text: `## ${this.say("materials")}` }, { text: "" });
    const needs = new Map(yarnNeeds(this.pattern).map((n) => [n.yarn, n]));
    for (const y of ast.yarns) {
      const n = needs.get(y.id), balls = n?.grams === undefined ? "" : this.say("yarnBalls", { g: n.grams, ball: y.yarn.ball!.g, n: n.balls! });
      const much = n === undefined ? this.pattern.cues.some((c) => c.type === "embroider" && c.yarn === y.id) ? this.say("yarnLittle") : "" : this.say("yarnNeed", { m: n.metres, yd: Math.round(n.metres * 1.0936) }) + balls;
      const color = this.colorOf(y.yarn.color), plain = (t: string) => t.replace("gray", "grey"), line = this.say("yarn", { name: display(y.id), weight: y.yarn.weight, color });
      // A yarn that is called by its colour does not need it twice.
      out.push({ text: `- ${plain(display(y.id)) === plain(color) ? line.replace(`, ${color}`, "") : line}${much}`, source: y.span.line });
    }
    out.push({ text: `- ${this.say("hook", { mm: ast.hookMm })}` });
    out.push(...this.accessories());
    out.push({ text: `- ${this.say("gauge", { n: gauge.stitches, st: this.full ? plural(sc, this.c.id) : sc, rows: gauge.rows, cm: gauge.cm })}` }, { text: "" });
    const order = Object.keys(STITCH_DEFS).map((k) => this.termOf(k));
    const rank = (t: string) => (order.includes(t) ? order.indexOf(t) : order.length);
    const entries = [...this.key].filter(([k, name]) => !this.full || k.toLowerCase() !== name.replace(/ \(.*|,.*/, "")).map((e, i) => ({ e, i })).sort((a, b) => rank(a.e[0]) - rank(b.e[0]) || a.i - b.i);
    if (entries.length) out.push({ text: `## ${this.say("abbreviations")}` }, { text: "" });
    out.push(...entries.map(({ e }) => ({ text: `- ${e[0]}: ${e[1]}` })), ...(entries.length ? [{ text: "" }] : []));
    out.push(...parts);
    if (finishing.length) out.push({ text: `## ${this.say("finishing")}` }, { text: "" }, ...finishing, { text: "" });
    out.pop();
    return out;
  }

  steps(ast: Ast): WorkStep[] {
    const { stitches, parts } = this.pattern, out: WorkStep[] = [];
    let madeTo = 0;
    const bare = (l: WrittenLine) => ({ text: l.text.replace(/^- /, ""), source: l.source });
    for (const p of ast.parts) for (let copy = 1; copy <= p.copies; copy++) {
      const graph = parts.find((q) => q.id === (p.copies > 1 ? `${p.id}[${copy}]` : p.id))!;
      const name = capital(display(p.id)), heading = p.copies > 1 ? this.say("copyOf", { part: name, i: copy, n: p.copies }) : name;
      const inHand = this.standsOn(graph.id, ast);
      const notes = (after: number) => p.notes.filter((n) => n.after === after).forEach((n, i) => out.push({
        id: `${graph.id}.${after === Infinity ? "end" : after < 0 ? "start" : `R${after}`}.note${i + 1}`, heading, text: n.text, source: n.span.line, stitches: [], madeTo, parts: inHand, moves: [],
      }));
      notes(-1);
      p.rows.forEach((row, index) => {
        for (let n = row.from; n <= row.to; n++) {
          const made = graph.rows.find((r) => r.number === n)!.stitches;
          this.lookUp(p, n, ast);
          for (const id of made) madeTo = Math.max(madeTo, id + 1);
          const text = this.row({ ...row, from: n, to: n }, index, p.mode !== "rows", graph.rows), hand = this.inHand, moves = this.moves(row, made, p.mode !== "rows"), after = this.inHand;
          this.inHand = hand;
          const phrases = this.phrases(row, index, p.mode !== "rows", graph.rows, moves);
          out.push({ id: `${graph.id}.R${n}`, heading, text, phrases, source: row.span.line, stitches: made, madeTo, parts: inHand, moves });
          this.inHand = after;
        }
        notes(row.to);
      });
      for (const l of this.beforeClosing(p, ast).map(bare)) out.push({ id: `${graph.id} ${l.text}`, heading, ...l, stitches: [], madeTo, parts: inHand, moves: [] });
      for (const s of stitches) if (s.part === graph.id) madeTo = Math.max(madeTo, s.id + 1);
      out.push({ id: `${graph.id}.end`, heading, text: this.say(p.ending === "close" ? "close" : "fastenOff"), source: p.endingSpan?.line, stitches: [], madeTo, parts: inHand, moves: [] });
      notes(Infinity);
    }
    for (const l of this.finishing(ast).map(bare)) out.push({ id: l.text, heading: this.say("finishing"), ...l, stitches: [], madeTo: stitches.length, moves: [] });
    return out;
  }

  /** A part and the pieces under it, also those that no stitch is worked into yet. */
  private standsOn(id: string, ast: Ast): string[] {
    const { stitches, parts } = this.pattern, found = new Set([id]);
    for (const part of found) {
      for (const s of stitches) if (s.part === part) for (const a of s.anchors) found.add(stitches[a.stitch].part);
      for (const row of ast.parts.find((p) => p.id === part.replace(/\[\d+\]$/, ""))!.rows) for (const it of row.items) if (it.type === "on") found.add(this.pieceOf(it.ref).id);
    }
    return parts.filter((p) => p.id === id || found.has(p.id)).sort((a, b) => Number(b.id === id) - Number(a.id === id)).map((p) => p.id);
  }

  private pieceOf(ref: PartRef): Pattern["parts"][number] { return this.pattern.parts.find((p) => p.id === ref.part || p.id === `${ref.part}[${ref.copy}]`)!; }

  /** Takes a row apart into moves, and hands each the stitches it made. */
  private moves(source: RowAst, made: number[], rounds: boolean): Move[] {
    const inHand = this.inHand, row = { ...source, items: this.coloured(source.items) };
    this.inHand = inHand;
    const real = made.filter((id) => !VIRTUAL_KINDS.includes(this.pattern.stitches[id].kind));
    type Plan = Omit<Move, "stitches"> & { makes: number };
    /** What a list of items makes. `around` is worked out from what the rest of the row leaves for it. */
    const plan = (items: Item[], around: number): Plan[] => {
      const out: Plan[] = [];
      let before = "";
      const add = (text: string, makes: number, more: Partial<Plan> = {}) => { out.push({ text: before + text, makes, path: [{ item: at }], ...more }); before = ""; };
      let at = -1;
      for (const it of items) { at++; switch (it.type) {
        case "tch": {
          if (it.as) { add(this.item(it, rounds), 1); break; }
          for (let i = 1; i <= it.n; i++) add(this.term("ch"), 1, it.n > 1 ? { run: { at: i, of: it.n } } : {});
          break;
        }
        case "join": add(this.item(it, rounds), 1); break;
        case "skip": case "color": before += `${this.item(it, rounds)}, `; break;
        case "group": {
          const inner = plan(it.items, 0), all = this.item(it, rounds), block = isBlock(it), lead = all.startsWith(this.say("toSpace", { st: this.term("slst") })) ? `${this.say("toSpace", { st: this.term("slst") })}, ` : "";
          inner.forEach((m, i) => {
            const chain = m.text === this.term("ch"), { text, makes, repeat: _, ...more } = m;
            add((i ? "" : lead) + (chain ? text : this.into(text, it.target, rounds)), makes, { ...more, path: [{ item: at }, ...(block ? m.path : [])], ...(inner.length > 1 && { within: { at: i + 1, of: inner.length, text: all } }) });
          });
          break;
        }
        case "repeat": {
          const times = it.times === "around" ? around : it.times;
          for (let i = 1; i <= times; i++) for (const m of plan(it.items, 0)) {
            const { text, makes, ...more } = m;
            add(text, makes, { ...more, path: [{ item: at, ...(times > 1 && { at: i, of: times }) }, ...more.path!], ...(times > 1 && { repeat: { at: i, of: times } }) });
          }
          break;
        }
        case "stitch": {
          const n = it.n ?? 1, each = it.name === "mr" ? 1 : SUGAR[it.name]?.make ?? 1;
          const text = it.name === "mr" ? this.say("inMagicRing", { items: this.term("sc") }) : this.item({ ...it, n: undefined }, rounds);
          // Stitches that share a place belong together, and so do the two of an increase.
          if (n * each > 1 && it.target && it.target.type !== "ring" && it.target.type !== "skipped" && it.target.type !== "below") {
            for (let i = 1; i <= n * each; i++) add(text, 1, { run: { at: Math.floor((i + each - 1) / each), of: n }, within: { at: i, of: n * each, text: this.item(it, rounds) } });
            break;
          }
          for (let i = 1; i <= n; i++) for (let k = 1; k <= each; k++) add(text, 1, { ...(n > 1 && { run: { at: i, of: n } }), ...(each > 1 && { within: { at: k, of: each, text } }) });
        }
      } }
      return out;
    };
    const total = (moves: Plan[]) => moves.reduce((n, m) => n + m.makes, 0);
    const once = row.items.find((i) => i.type === "repeat" && i.times === "around");
    const each = once?.type === "repeat" ? total(plan(once.items, 0)) : 0;
    const planned = plan(row.items, each ? (real.length - total(plan(row.items, 0))) / each : 0);
    // Whatever else happens, no stitch is left out.
    if (total(planned) !== real.length) return real.map((id) => ({ text: this.term(this.pattern.stitches[id].kind), stitches: [id], path: [{ item: 0 }] }));
    let from = 0;
    return planned.map(({ makes, ...m }) => ({ ...m, stitches: real.slice(from, (from += makes)) }));
  }

  /** The part whose closing shuts this one, if any: itself, or one that is worked onto it. */
  private shutBy(id: string, ast: Ast): string | undefined {
    const p = ast.parts.find((q) => q.id === id);
    if (p?.ending === "close") return id;
    const next = ast.parts.find((q) => q.id !== id && q.rows.some((r) => r.items.some((i) => i.type === "on" && i.ref.part === id)));
    return next && this.shutBy(next.id, ast);
  }

  /** Eyes are fastened from the inside, and stuffing goes in, while there is still a way in. */
  private beforeClosing(p: PartAst, ast: Ast): WrittenLine[] {
    const mine = (c: Ast["cues"][number]) => (c.type === "stuff" ? c.part.part : inside(c) ? c.ref.part : undefined);
    const cues = ast.cues.filter((c) => { const part = mine(c); return part !== undefined && this.shutBy(part, ast) === p.id; });
    return this.cueLines([...cues.filter((c) => c.type !== "stuff"), ...cues.filter((c) => c.type === "stuff")]);
  }

  private part(p: PartAst, ast: Ast): WrittenLine[] {
    const name = capital(display(p.id));
    const out: WrittenLine[] = [
      { text: `## ${p.copies > 1 ? this.say("make", { part: name, n: p.copies }) : name}`, source: p.span.line }, { text: "" },
    ];
    const rounds = p.mode !== "rows";
    if (rounds) this.note("roundKey", "roundName");
    const graph = this.pattern.parts.find((q) => q.id === p.id || q.id === `${p.id}[1]`)!;
    const notes = (after: number) => p.notes.filter((n) => n.after === after).map((n) => ({ text: `- ${n.text}`, source: n.span.line }));
    out.push(...notes(-1));
    /** What a row says after its name, to see whether a later row says the same. */
    const said = (n: number): string => {
      const index = p.rows.findIndex((r) => r.from <= n && r.to >= n), hand = this.inHand, colours = this.colours;
      this.lookUp(p, n, ast);
      const text = this.row({ ...p.rows[index], from: n, to: n }, index, rounds, graph.rows).replace(/^[^:]*: /, "");
      this.inHand = hand; this.colours = colours;
      return text;
    };
    let echoed = -1;
    p.rows.forEach((row, index) => {
      if (index <= echoed) return;
      // Rows that repeat earlier ones word for word are said in one line.
      if (row.echo !== undefined) {
        let end = index;
        while (p.rows[end + 1]?.echo !== undefined && p.rows[end + 1].span.line === row.span.line && !p.notes.some((n) => n.after === p.rows[end].to)) end++;
        const run = p.rows.slice(index, end + 1), of = run.map((r) => r.echo!), a = Math.min(...of), b = Math.max(...of);
        if (end > index && run.every((r) => said(r.from) === said(r.echo!))) {
          const name = (from: number, to: number) => (to > from ? this.say(rounds ? "rounds" : "rows", { a: from, b: to }) : this.say(rounds ? "round" : "row", { n: from }));
          const counts = new Set(run.map((r) => /\(([^()]*)\)$/.exec(said(r.from))?.[1]));
          out.push({ text: `- ${this.say("asRows", { label: name(row.from, run[run.length - 1].to), rows: name(a, b).replace(/^./, (c) => c.toLowerCase()) })}${counts.size === 1 ? ` (${[...counts][0]})` : ""}`, source: row.span.line });
          out.push(...notes(run[run.length - 1].to));
          echoed = end;
          return;
        }
      }
      // With a chart, every row has colours of its own.
      const each = gridsIn(row.items).size ? Array.from({ length: row.to - row.from + 1 }, (_, i) => ({ ...row, from: row.from + i, to: row.from + i })) : [row];
      each.forEach((one, i) => { this.lookUp(p, one.from, ast); const hand = this.inHand; const text = this.row(one, index + i, rounds, graph.rows), after = this.inHand, [, label, count] = /^([^:]*): .* \(([^()]*)\)$/s.exec(text) ?? [];
        this.inHand = hand;
        const phrases = label === undefined ? undefined : this.phrases(one, index + i, rounds, graph.rows, this.moves(one, graph.rows.find((q) => q.number === one.from)!.stitches, rounds));
        this.inHand = after;
        out.push({ text: `- ${text}`, source: row.span.line, ...(phrases && { row: { label, count, phrases } }) }); });
      out.push(...notes(row.to));
    });
    out.push(...this.beforeClosing(p, ast));
    out.push({ text: "" }, { text: this.say(p.ending === "close" ? "close" : "fastenOff"), source: p.endingSpan?.line }, { text: "" });
    const last = notes(Infinity);
    if (last.length) out.push(...last, { text: "" });
    return out;
  }

  /** The text of a row, one instruction at a time. Must say what `row` says. */
  private phrases(row: RowAst, index: number, rounds: boolean, graph: Pattern["parts"][number]["rows"], moves: Move[]): Phrase[] {
    if (row.items.some((i) => i.type === "on")) return this.joining(row, rounds);
    const first = index === 0 && this.pattern.contexts.length > 1, [head] = row.items;
    const how = graph.some((g) => g.number >= row.from && g.number <= row.to && g.stitches.some((id) => this.pattern.stitches[id].kind === "rsc")) ? "noTurn" : "turn";
    let turn = !rounds && index > 0;
    const list = (items: Item[], path: number[]): Phrase[] => {
      const out: Phrase[] = [], top = !path.length;
      let before: Phrase[] = [];
      const add = (p: Phrase) => { out.push(...before.map((b): Phrase => ({ ...b, item: p.item, edge: "first" })), p); before = []; };
      items.forEach((it, item) => {
        if (top && first && it === head && it.type === "color") return;
        if (top && turn && it.type !== "tch" && it.type !== "color") { if (index > 1) before.push({ text: this.say(how), ...(how === "turn" && { turn: true as const }) }); turn = false; }
        if (it.type === "skip" || it.type === "color") { before.push({ text: this.item(it, rounds), ...(it.type === "skip" ? { skip: it.n } : { yarn: it.yarn }) }); return; }
        const here = [...path, item];
        if (it.type === "repeat") {
          const of = moves.filter((m) => here.every((n, k) => m.path[k]?.item === n)).map((m) => m.path[path.length].of ?? 1);
          const times = it.once ? undefined : it.times === "around" ? Math.max(1, ...of) : it.times;
          add({ text: it.name === undefined ? "" : display(it.name), item, ...(times !== undefined && { times }), phrases: list(it.items, here) });
          return;
        }
        if (it.type === "group" && isBlock(it)) {
          if (rounds && it.items[0].type === "tch" && it.target.type === "sp") before.push({ text: this.say("toSpace", { st: this.term("slst") }) });
          add({ text: this.into("", it.target, rounds).replace(/^[\s,]+/, ""), item, place: true, phrases: list(it.items, here) });
          return;
        }
        add({ text: `${this.item(it, rounds)}${top && turn && it.type === "tch" ? `, ${this.say(how)}` : ""}`, item, ...(top && turn && how === "turn" && it.type === "tch" && { turn: true as const }) });
        if (top && it.type === "tch") turn = false;
      });
      const last = out[out.length - 1]?.item;
      out.push(...before.map((b): Phrase => ({ ...b, ...(last !== undefined && { item: last, edge: "last" as const }) })));
      return out;
    };
    const items = this.coloured(row.items), all = list(items, []);
    if (first) { const yarn = head?.type === "color" ? head.yarn : Object.keys(this.pattern.yarns)[0]; all.unshift({ text: this.say("startColor", { yarn: this.yarnName(yarn) }), yarn }); }
    return all;
  }

  private row(row: RowAst, index: number, rounds: boolean, graph: Pattern["parts"][number]["rows"]): string {
    const counts: number[] = [];
    for (let n = row.from; n <= row.to; n++)
      counts.push(graph.find((r) => r.number === n)!.stitches.filter((id) => this.pattern.stitches[id].counted).length);
    const same = counts.every((c) => c === counts[0]);
    const label = row.to > row.from ? this.say(rounds ? "rounds" : "rows", { a: row.from, b: row.to }) : this.full && row.from === 0 ? this.say("start") : this.say(rounds ? "round" : "row", { n: row.from });
    if (row.items.some((i) => i.type === "on")) return this.onto(row, label, graph, rounds);
    const items: string[] = [];
    // The turn at the end of a row is written at the start of the next one, after its chain.
    // After a foundation chain it goes without saying.
    // Crab stitch goes back along the row before, with the same side in front.
    let turn = !rounds && index > 0;
    const how = graph.some((g) => g.number >= row.from && g.number <= row.to && g.stitches.some((id) => this.pattern.stitches[id].kind === "rsc")) ? "noTurn" : "turn";
    // With several yarns, every part says which one it begins with.
    const [head] = row.items;
    if (index === 0 && this.pattern.contexts.length > 1) {
      const yarn = head?.type === "color" ? head.yarn : Object.keys(this.pattern.yarns)[0];
      items.push(this.say("startColor", { yarn: this.yarnName(yarn) }));
    }
    for (const it of this.coloured(row.items)) {
      if (index === 0 && it === head && it.type === "color") continue;
      if (turn && it.type !== "tch" && it.type !== "color") { if (index > 1) items.push(this.say(how)); turn = false; }
      items.push(this.item(it, rounds));
      if (turn && it.type === "tch") { items.push(this.say(how)); turn = false; }
    }
    return `${label}: ${items.join(", ")} (${same ? counts[0] : counts.join(", ")})`;
  }

  /** The row or round that lies on finished pieces. */
  private onto(row: RowAst, label: string, graph: Pattern["parts"][number]["rows"], rounds: boolean): string {
    const items = this.joining(row, rounds).filter((p) => !p.lead).map((p) => p.text);
    return this.say(ontoKey(row, rounds), { label, items: items.join(", "), count: graph.find((r) => r.number === row.from)!.offers! });
  }

  /** The same, one thing at a time: what the row is for, each piece, and the chains between them. */
  private joining(row: RowAst, rounds: boolean): Phrase[] {
    const out = row.items.map((it, item): Phrase => {
      if (it.type !== "on") return { text: this.item(it, true), item };
      const { first, last } = it.ref, start = !it.side && rounds && first !== undefined && first === last;
      const text = start ? this.say("ontoStart", { part: refName(it.ref), word: this.say("roundWord"), n: it.ref.row!, i: first }) : this.onPlace(it);
      const whole = this.pieceOf(it.ref).rows.find((r) => r.number === it.ref.row)?.stitches.filter((id) => this.pattern.stitches[id].counted).length;
      const count = it.side ? undefined : first === undefined || start ? whole : last! - first + 1;
      return { text, on: { part: this.pieceOf(it.ref).id, name: refName(it.ref), ...(count !== undefined && { count }) } };
    });
    const chains = row.items.reduce((n, i) => n + (i.type === "stitch" ? i.n ?? 1 : 0), 0);
    // Around a chain, a round goes along both of its sides.
    if (rounds && row.items[row.items.length - 1].type === "on" && chains) out.push({ text: this.say("ontoBack", { ch: this.term("ch") }), on: { count: chains } });
    const lead = this.c.phrases[ontoKey(row, rounds)].replace(/^\{label\}: /, "").replace(/:? *\{items\}.*$/, "");
    return [{ text: lead, lead: true }, ...out];
  }

  private item(it: Item, rounds: boolean): string {
    switch (it.type) {
      case "on": return this.onPlace(it);
      case "skip": return this.say("skip", { n: it.n });
      case "leave": this.note("stKey", "stName"); return this.say("leave");
      case "join": this.note("stKey", "stName"); return this.say("join", { st: this.term("slst") });
      case "color": return this.say("color", { yarn: this.yarnName(it.yarn) });
      // Only a row with a mistake still has one of these: the compiler puts the stitches in its place.
      case "spread": return `${this.term(it.name)} (${it.to})`;
      case "tch": {
        const chains = this.many(this.term("ch"), it.n);
        return it.as ? this.say("countsAs", { chains, st: this.term(it.as) }) : chains;
      }
      case "repeat": {
        const inner = it.items.map((i) => this.item(i, rounds)).join(", ");
        if (it.name !== undefined) {
          const name = display(it.name);
          this.note(name, inner, true);
          return it.once ? name : it.times === "around" ? this.say(rounds ? "aroundRound" : "aroundRow", { items: name }) : this.say("repeat", { items: name, n: it.times });
        }
        const items = it.bracketed || inner.includes(" ") ? `[${inner}]` : inner;
        return it.times === "around" ? this.say(rounds ? "aroundRound" : "aroundRow", { items }) : this.say("repeat", { items, n: it.times });
      }
      case "group": {
        const inner = it.items.map((i) => this.item(i, rounds)).join(", ");
        const text = this.into(it.items.length > 1 ? `(${inner})` : inner, it.target, rounds);
        // The join leaves the hook at the first stitch, and the space may be further on.
        return rounds && it.items[0].type === "tch" && it.target.type === "sp" ? `${this.say("toSpace", { st: this.term("slst") })}, ${text}` : text;
      }
      case "stitch": return this.stitch(it, rounds);
    }
  }

  /** In a row with a chart, its line becomes runs of one colour, and the plain stitches around it join in. */
  private coloured(items: Item[]): Coloured[] {
    if (!this.colours.size) return items;
    const out: Coloured[] = [];
    const add = (it: StitchItem, yarn: string, n: number) => {
      const last = out[out.length - 1];
      if (last?.type === "stitch" && last.yarn === yarn && last.name === it.name && last.loop === it.loop && !last.label && !it.label) last.n! += n;
      else out.push({ ...it, grid: undefined, yarn, n });
    };
    for (const it of items) {
      if (it.type === "repeat") out.push({ ...it, items: this.coloured(it.items) });
      else if (it.type === "color") this.inHand = it.yarn;
      else if (it.type !== "stitch" || it.target || it.name === "mr") out.push(it);
      else if (it.grid === undefined) add(it, this.inHand, it.n ?? 1);
      else for (const yarn of this.colours.get(it.grid)!) add(it, yarn, 1);
    }
    return out;
  }

  private stitch(it: StitchItem & { yarn?: string }, rounds: boolean): string {
    if (it.yarn !== undefined) return this.say("inYarn", { items: this.stitch({ ...it, yarn: undefined }, rounds), yarn: display(it.yarn) });
    if (it.name === "mr") return this.say("inMagicRing", { items: this.many(this.term("sc"), it.n ?? 1) });
    let text: string;
    if (Object.hasOwn(SUGAR, it.name)) {
      const sugar = SUGAR[it.name];
      const st = this.termOf(sugar.kind);
      const short = this.say(it.name as PhraseKey);
      this.term(sugar.kind);
      this.note(short, this.say(`${it.name}Name` as PhraseKey, { st }), true);
      text = it.n === undefined ? short : this.say("times", { st: short, n: it.n });
    } else {
      const s = resolveStitch(it.name)!;
      if (s.pop) {
        const values = { st: this.term(s.kind), n: s.legs! }, short = this.say(s.pop as PhraseKey, values);
        this.note(short, this.say(`${s.pop}Name` as PhraseKey, values), true);
        text = it.n === undefined ? short : this.say("togMany", { tog: short, n: it.n });
      } else if (s.over > 1) {
        const st = this.termAt(s.kind, s.site);
        const tog = this.say("tog", { st: this.full ? plural(st, this.c.id) : st, n: s.over });
        this.note(tog, this.say("togName", { st, n: s.over }), true);
        text = it.n === undefined ? tog : this.say("togMany", { tog, n: it.n });
      } else text = it.n === undefined ? this.termAt(s.kind, s.site) : this.many(this.termAt(s.kind, s.site), it.n);
    }
    if (it.loop) {
      const back = it.loop === "blo";
      this.note(back ? "loopKeyBack" : "loopKeyFront", back ? "loopNameBack" : "loopNameFront");
      text = this.say(back ? "backLoop" : "frontLoop", { item: text });
    }
    return it.target ? this.into(text, it.target, rounds) : text;
  }

  private into(items: string, t: Target, rounds: boolean): string {
    switch (t.type) {
      case "next": this.note("stKey", "stName"); return this.say("inNext", { items });
      case "sp": this.note("spaceKey", "spaceName"); return this.say("inSpace", { items });
      case "ring": return this.say("inRing", { items });
      case "skipped": this.note("stKey", "stName"); return this.say(t.lap === undefined ? "inSkipped" : t.lap > 0 ? "inSkippedFront" : "inSkippedBehind", { items });
      case "below": this.note("stKey", "stName"); return this.say(t.rows === 1 ? "inBelowOne" : "inBelow", { items, n: t.rows });
      case "chain": return this.say("inChain", { items, n: t.n });
      case "ref":
        this.note("stKey", "stName");
        if (t.ref.label !== undefined) return this.say("inLabel", { items, label: t.ref.label });
        return this.say("inStitch", { items, i: t.ref.first ?? 1, row: this.say(rounds ? "round" : "row", { n: t.ref.row! }) });
    }
  }

  /** What to have ready besides yarn, with equal things counted together. */
  accessories(): WrittenLine[] {
    const found = new Map<string, { n: number; text: (n: number) => string }>();
    const count = (key: PhraseKey, mm: number, color: string | undefined, name = "") => {
      const id = `${key} ${mm} ${color} ${name}`, seen = found.get(id);
      if (seen) seen.n++;
      else found.set(id, { n: 1, text: (n) => this.say(key, { n, mm, color: color ? `, ${this.colorOf(color)}` : "", name: display(name) }) });
    };
    for (const c of this.pattern.cues) {
      if (c.type === "eye") count(c.googly ? "googlyEyes" : "eyes", c.sizeMm, c.color);
      if (c.type === "bead") count("beads", c.sizeMm, c.color);
      if (c.type === "glue") count("cuts", c.cut.thickMm, c.cut.color, c.cut.name);
    }
    const more: PhraseKey[] = [...(this.pattern.cues.some((c) => c.type === "stuff") ? ["stuffing" as const] : []), "needle", ...(this.pattern.parts.some((p) => p.mode === "rounds-spiral") ? ["marker" as const] : [])];
    return [...[...found.values()].map((f) => f.text(f.n)), ...more.map((m) => this.say(m))].map((text) => ({ text: `- ${text}` }));
  }

  private finishing(ast: Ast): WrittenLine[] {
    return this.cueLines(ast.cues.filter((c) => !(c.type === "stuff" || inside(c)) || !this.shutBy(c.type === "stuff" ? c.part.part : c.ref.part, ast)));
  }

  private cueLines(cues: Ast["cues"]): WrittenLine[] {
    const kept = new Set(this.pattern.cues.map((c) => c.line));
    const out: WrittenLine[] = [];
    for (const cue of cues) {
      if (!kept.has(cue.span.line)) continue;
      if (cue.type === "stuff")
        out.push({ text: `- ${this.say(`stuff${capital(cue.level)}` as PhraseKey, { part: capital(refName(cue.part)) })}`, source: cue.span.line });
      const source = cue.span.line;
      if (cue.type === "eye" || cue.type === "bead") out.push({ text: `- ${this.say(cue.type === "eye" ? "fixEye" : "fixBead", { mm: cue.sizeMm, place: this.place(cue.ref) })}`, source });
      if (cue.type === "glue") out.push({ text: `- ${this.say("glue", { name: display(cue.name), place: this.place(cue.ref) })}`, source });
      if (cue.type === "embroider") out.push({ text: `- ${this.say("embroider", { yarn: display(cue.yarn), place: cue.refs.map((r) => this.place(r)).join(" → ") })}`, source });
      if (cue.type === "sew")
        out.push({ text: `- ${this.say(!cue.flat ? "sew" : Math.abs(Math.abs(cue.turn) % 180 - 90) < 45 ? "sewUpright" : "sewFlat", { part: refName(cue.from), place: this.place(cue.to) })}`, source: cue.span.line });
    }
    return out;
  }

  /** Where a row on a finished piece goes: a row of it, the ends of its rows, or the far side of its chain. */
  private onPlace(it: OnItem): string {
    const part = refName(it.ref);
    if (it.side) {
      const place = this.say(it.side === "side" ? "placeSide" : "placeOtherSide", { part });
      return it.ref.row === undefined ? place : this.say("placeEnds", { place, a: it.ref.row, b: it.toRow! });
    }
    const piece = this.pieceOf(it.ref);
    const chain = piece.mode === "rows" && it.ref.first === undefined && piece.rows[0].number === it.ref.row && piece.rows.length > 1 && piece.rows[0].stitches.every((id) => this.pattern.stitches[id].kind === "ch");
    return chain ? this.say("placeUnder", { part, ch: this.term("ch") }) : this.place(it.ref);
  }

  private place(r: Ref): string {
    const part = refName(r);
    if (r.label !== undefined) return this.say("placeLabel", { part, label: r.label });
    const rounds = this.pattern.parts.find((p) => p.id === r.part || p.id.startsWith(`${r.part}[`))!.mode !== "rows";
    const word = this.say(rounds ? "roundWord" : "rowWord");
    if (r.first === undefined) return this.say("placeRow", { word, n: r.row!, part });
    return this.say(r.first === r.last ? "placeStitch" : "placeRange", { word, n: r.row!, part, i: r.first, j: r.last! });
  }

  /** In words, a yarn without a name of its own goes by its colour. */
  private yarnName(id: string): string { const y = this.pattern.yarns[id]; return this.full && id === "main" && y ? colorName(y.color, this.c.id as Terms) : display(id); }
  private colorOf(hex: string): string { const name = colorName(hex, this.c.id as Terms); return this.full ? name : `${name} (${hex})`; }
  private termOf(kind: string): string {
    if (this.full && this.c.names[kind]) return this.c.names[kind].replace(/ \(.*|,.*/, "");
    return this.pattern.stitchDefs[kind]?.terms[this.c.id] ?? kind;
  }
  /** The abbreviation of a kind, which also enters it in the key. */
  private term(kind: string): string {
    const t = this.termOf(kind);
    this.key.set(t, this.c.names[kind] ?? kind);
    return t;
  }
  /** The abbreviation of a kind, worked around a post if `site` says so. */
  private termAt(kind: string, site: string | undefined): string {
    if (site === undefined) return this.term(kind);
    const st = this.say(site === "front-post" ? "frontPost" : "backPost", { st: this.termOf(kind) });
    this.note(st, this.say(site === "front-post" ? "frontPostName" : "backPostName", { name: this.c.names[kind] ?? kind }), true);
    return st;
  }
  private note(key: string, name: string, literal = false): void {
    const k = literal ? key : this.say(key as PhraseKey);
    if (!this.key.has(k)) this.key.set(k, literal ? name : this.say(name as PhraseKey));
  }
  private many(st: string, n: number): string { return this.say("stitch", { st: this.full && n !== 1 ? plural(st, this.c.id) : st, n }); }
  private say(key: PhraseKey, values: Record<string, string | number> = {}): string {
    return this.c.phrases[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
  }
}

const ontoKey = (row: RowAst, rounds: boolean): PhraseKey => (!rounds ? "ontoRow" : row.items.some((i) => i.type === "on" && i.side) ? "ontoOne" : "onto");
/** Whether a group is written as a block of its own. */
const isBlock = (it: Extract<Item, { type: "group" }>): boolean => it.items.length > 1 || it.items[0].type === "repeat";

/** A safety eye has a washer on the inside. Googly eyes are glued on. */
function inside<C extends { type: string }>(c: C): c is Extract<C, { type: "eye" }> { return c.type === "eye" && !("googly" in c && c.googly); }

/** `single crochets`, and `pontos baixos`. */
function plural(st: string, terms: string): string {
  return terms === "pt" ? st.replace(/\b(ponto|meio|corrente|alto|baixo|duplo|triplo|estendido|baixíssimo)(?![\p{L}])/gu, "$1s") : st.endsWith("stitch") ? `${st}es` : `${st}s`;
}
function display(id: string): string { return id.replace(/_/g, " "); }
function capital(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }
function refName(r: PartRef): string { return display(r.part) + (r.copy === undefined ? "" : ` ${r.copy}`); }
