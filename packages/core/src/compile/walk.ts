import { LOOPS, STITCH_DEFS } from "../data/stitches.js";
import type { GridAst, Item, OnItem, PartAst, RepeatItem, Ref, RowAst, SpreadItem, StitchItem, Target } from "../parse/ast.js";
import { gridLines, gridYarns, type GridLines } from "./grids.js";
import type { EdgePlace, Reached } from "./edges.js";
import { resolveStitch } from "../parse/parser.js";
import type { Anchor, Diagnostic, Part, Span, Stitch } from "../types.js";
import { diagnostic, DiagnosticError, fail, plural } from "../validate/diagnostics.js";

export const MAX_STITCHES = 200_000;

/** What the part walker needs from the pattern around it. */
export interface Builder {
  stitches: Stitch[];
  contextOf(yarn: string | undefined, span: Span): number;
  resolve(ref: Ref, within: Part): number[];
  grid(id: string, span: Span): GridAst;
  /**
   * Free places of a finished piece in the order they are worked. There are none if an error hides them.
   * On a piece worked in rows, `reached` says where that leaves the work, for the next item to go on from.
   */
  pick(item: OnItem, within: Part, before: Reached | undefined): { places?: EdgePlace[]; reached?: Reached; flat: boolean };
  /** Gives chains that bridge two pieces a strand of their own. */
  bridge(chains: number[], within: Part): void;
}

interface Slot { id: number; kind: string; /** Where in the stitch, if not its top. */ site?: string }

interface Usage { uses: number; makes: number }

/** Statically known usage, or undefined when it depends on the previous row. */
export function measure(items: Item[]): Usage | undefined {
  let uses = 0, makes = 0;
  for (const it of items) {
    const u = measureItem(it);
    if (!u) return undefined;
    uses += u.uses; makes += u.makes;
  }
  return { uses, makes };
}

function measureItem(it: Item): Usage | undefined {
  switch (it.type) {
    case "skip": return { uses: it.n, makes: 0 };
    case "tch": return it.as ? { uses: 1, makes: 1 } : { uses: 0, makes: 0 };
    case "leave": case "join": case "color": case "on": return { uses: 0, makes: 0 };
    case "spread": return undefined;
    case "group": {
      const inner = measure(it.items);
      return inner && it.target.type !== "sp" ? { uses: it.target.type === "next" || it.target.type === "below" ? 1 : 0, makes: inner.makes } : undefined;
    }
    case "repeat": {
      const inner = measure(it.items);
      return inner && it.times !== "around" ? { uses: inner.uses * it.times, makes: inner.makes * it.times } : undefined;
    }
    case "stitch": {
      const n = it.n ?? 1;
      if (it.name === "mr") return { uses: 0, makes: n };
      if (it.grid !== undefined) return undefined;
      const s = resolveStitch(it.name)!;
      if (STITCH_DEFS[s.kind].bases === 0) return { uses: 0, makes: n };
      if (it.target?.type === "sp") return undefined;
      const uses = it.target?.type === "skipped" ? 0 : it.target?.type === "below" ? n * s.over : it.target ? (it.target.type === "next" ? 1 : 0) : n * s.over;
      return { uses, makes: n * s.make };
    }
  }
}

export class PartWalker {
  private readonly rounds: boolean;
  private queue: Slot[] = [];
  private pos = 0;
  /** The previous row is damaged, so nothing about its stitches can be checked. */
  private unknown = false;
  private previous: number | undefined;
  private ring: number | undefined;
  private chainRing: number[] | undefined;
  /** This row works into the chain ring as a whole. */
  private intoRing = false;
  /** What a round that joins pieces gives the next one to work into. */
  private offer: Slot[] | undefined;
  /** The side that the first row on another piece shows. */
  private lead: 1 | -1 | undefined;
  private context = 0;
  /** What each `skip` of this row passed over and nothing has gone back to, the latest last. */
  private skipped: Slot[][] = [];
  /** The skipped stitch that a chain lies over, and what the chains being made now may turn out to lie over. */
  private readonly over = new Map<number, number>();
  private loose: { chains: number[]; skips: number[] } = { chains: [], skips: [] };
  private readonly lines: GridLines;
  private current: number[] = [];
  private counted = 0;
  private row = 0;
  private steps = 0;
  /** The pattern has reached the size limit, and nothing after this row is looked at. */
  full = false;
  /** Rows whose real size is not known because of an error in them. */
  readonly unknownRows = new Set<number>();

  constructor(
    private readonly ast: PartAst, private readonly part: Part, private readonly strand: number[],
    private readonly b: Builder, private readonly report: (d: Diagnostic) => void,
  ) {
    this.rounds = ast.mode !== "rows";
    this.context = b.contextOf(undefined, ast.span);
    this.lines = gridLines(ast);
  }

  walk(): void {
    let index = 0;
    let numbersTrusted = !this.ast.damaged;
    for (const row of this.ast.rows) {
      const wanted = this.previous === undefined ? undefined : this.previous + 1;
      if (numbersTrusted && (wanted === undefined ? row.from > 1 : row.from !== wanted)) {
        this.report(diagnostic("E_ROW_NUMBER", row.span,
          wanted === undefined ? `The part starts at row ${row.from}, but the first row must be R0 or R1.` : `Row ${row.from} follows row ${this.previous}, but the next row must be ${wanted}.`,
          { part: this.part.id, row: row.from, expected: wanted ?? 1, actual: row.from, hint: `Renumber this row to R${wanted ?? 1}${row.to > row.from ? `-R${(wanted ?? 1) + row.to - row.from}` : ""}, and the rows after it to match.` }));
      }
      numbersTrusted = !this.ast.damaged;
      let reported = false;
      for (let n = row.from; n <= row.to; n++) {
        this.oneRow(row, n, index++, (d) => { if (!reported) this.report(d); reported = true; });
        this.previous = n;
        if (this.full) return;
      }
    }
    if (this.ast.ending === "close") this.close();
    // Rows of one line that came out alike are one range again.
    const rows = this.ast.rows;
    for (let i = rows.length - 1; i > 0; i--) {
      const a = rows[i - 1], b = rows[i];
      if (a.span.line !== b.span.line || a.to + 1 !== b.from || a.broken || b.broken || a.echo !== undefined || b.echo !== undefined || a.count !== b.count || JSON.stringify(a.items) !== JSON.stringify(b.items)) continue;
      a.to = b.to; rows.splice(i, 1);
    }
  }

  /**
   * `dc to 42` as plain stitches, with the increases or decreases that bring the row to that many. They are
   * spread evenly, each in the middle of its stretch. `scattered` moves them along from row to row, so that
   * they do not line up.
   */
  private spread(it: SpreadItem, after: Item[], row: RowAst): Item[] {
    const rest = measure(after);
    if (!rest) fail("E_MODE", it.span, `What follows \`${it.name} to ${it.to}\` in the row has to use a fixed number of stitches.`, { hint: "Put repeats with `around` and stitches into chain spaces before it, or give them a number." });
    const need = it.to - this.counted - rest!.makes, left = this.queue.length - this.pos - rest!.uses;
    const span = it.span, plain = (n: number): Item => ({ type: "stitch", name: it.name, nameSpan: span, loop: it.loop, ...(n > 1 && { n, nSpan: span }), span });
    if (need < 1) fail("E_COUNT_MISMATCH", span, `Row ${this.row} has ${plural(this.counted + rest!.makes, "stitch")} without \`${it.name} to ${it.to}\`, so nothing is left for it to make.`, { expected: it.to, actual: this.counted + rest!.makes, hint: `Give a number above ${this.counted + rest!.makes} after \`to\`.` });
    if (this.unknown) return [plain(need)];
    if (left < 1) fail("E_ROW_OVERRUN", span, this.previous === undefined ? `Row ${this.row} is the first row, so there is nothing to work into yet.` : `No stitches of row ${this.previous} are left for \`${it.name} to ${it.to}\`.`, { hint: "Work into fewer stitches before and after it." });
    const wider = need >= left, units = wider ? left : need, base = Math.floor(wider ? need / left : left / need), special = (wider ? need : left) - base * units;
    if (!wider && base + (special ? 1 : 0) > 100) fail("E_ROW_OVERRUN", span, `Row ${this.row} would have to work ${left} stitches into ${need}.`, { hint: "Narrow over more rows." });
    const phase = it.how === "evenly" ? 0.5 : this.row * 0.6180339887 + 0.25, shift = phase - Math.floor(phase);
    const sizes = Array.from({ length: units }, () => base);
    for (let k = 0; k < special; k++) sizes[Math.floor(((k + shift) * units) / special)]++;
    const sc = it.name === "sc" && !it.loop;
    const one = (size: number): Item => (size === 1 ? plain(1)
      : wider ? (sc && size === 2 ? { type: "stitch", name: "inc", nameSpan: span, span } : { type: "group", items: [plain(size)], target: { type: "next", span }, span })
      : { type: "stitch", name: sc && size === 2 ? "dec" : `${it.name}${size}tog`, nameSpan: span, loop: it.loop, span });
    const list = (some: number[]): Item[] => {
      const out: Item[] = [];
      for (let i = 0; i < some.length; i++) {
        let n = 1;
        while (some[i] === 1 && some[i + n] === 1) n++;
        out.push(some[i] === 1 ? plain(n) : one(some[i]));
        i += n - 1;
      }
      return out;
    };
    // A stretch that comes back again and again is written once, with how often.
    for (let period = 1; period <= units / 2; period++) {
      if (units % period || sizes.some((size, i) => size !== sizes[i % period])) continue;
      const items = list(sizes.slice(0, period));
      if (period === 1 && sizes[0] === 1) break;
      return [{ type: "repeat", items, times: units / period, timesSpan: span, bracketed: items.length > 1, span }];
    }
    return list(sizes);
  }

  private oneRow(row: RowAst, n: number, index: number, report: (d: Diagnostic) => void): void {
    const start = this.b.stitches.length;
    this.row = n; this.current = []; this.counted = 0; this.pos = 0; this.skipped = []; this.intoRing = false; this.offer = undefined;
    this.loose = { chains: [], skips: [] };
    const crab = !row.broken && isCrab(row.items);
    if (crab && this.rounds) this.queue.reverse();
    let error: Diagnostic | undefined;
    if (!row.broken) {
      try {
        this.checkShape(row, index);
        if (index === 1 && this.chainRing && usesRing(row.items)) { this.intoRing = true; this.queue = []; }
        if (row.items.some((i) => i.type === "on")) this.joinPieces(row);
        else for (let i = 0; i < row.items.length; i++) {
          const it = row.items[i];
          if (it.type !== "spread") { this.item(it, row); continue; }
          // From here on the row says where every increase and decrease goes.
          row.items.splice(i, 1, ...this.spread(it, row.items.slice(i + 1), row));
          i--;
        }
        this.finish(row);
      } catch (e) {
        if (!(e instanceof DiagnosticError)) throw e;
        error = { ...e.diagnostic, part: this.part.id, row: n };
        report(error);
        if (error.code === "E_LIMIT") this.full = true;
      }
    }
    if (row.broken || error) this.recover(row, start);
    const turned = this.lead === undefined ? index % 2 === 1 : (index % 2 === 0) === (this.lead === 1);
    const direction = this.rounds ? (crab ? -1 : 1) : turned ? -1 : 1;
    const offer = this.offer as Slot[] | undefined;
    this.part.rows.push({ number: n, stitches: this.current, direction, ...(offer && { offers: offer.length }) });
    if (offer) { this.queue = offer; return; }
    this.settle();
    this.strand.push(...this.current);
    const next = this.current.filter((id) => this.b.stitches[id].counted).map((id) => ({ id, kind: this.b.stitches[id].kind }));
    this.queue = this.rounds ? next : next.reverse();
  }

  /** Replaces a failed row with stand-ins, so that the next row is judged as if this one were right. */
  private recover(row: RowAst, start: number): void {
    const expected = row.count ?? (this.unknown || row.broken || row.items.some((i) => i.type === "on") ? undefined : measure(row.items)?.makes);
    for (const [label, id] of Object.entries(this.part.labels)) if (id >= start) delete this.part.labels[label];
    this.b.stitches.length = start;
    this.current = []; this.counted = 0; this.offer = undefined;
    const room = MAX_STITCHES - start;
    if ((expected ?? 1) >= room) this.full = true;
    for (let i = 0; i < (this.full ? Math.min(1, room) : expected ?? 1); i++) this.emit("?", [], row.span);
    for (const label of labelsIn(row.items)) this.part.labels[label] ??= start;
    if (this.rounds && row.items.some((i) => i.type === "join") && !this.part.rows.length) this.chainRing = this.current.slice();
    this.unknown = expected === undefined;
    if (this.unknown) this.unknownRows.add(this.row);
  }

  /**
   * Sets up a row or round over finished pieces, such as two legs. With one run of chains between
   * two pieces, a round goes along one side of it and comes back along the other.
   */
  private joinPieces(row: RowAst): void {
    const offer: Slot[] = [], runs: number[][] = [];
    let pieces = 0, open: number[] | undefined, hidden = false, reached: Reached | undefined, rows: { item: OnItem; last: number } | undefined;
    const sides = new Set<string>();
    // A round can go across the rows that several flat pieces end with, such as the front and the back of a jumper.
    const across = this.rounds && acrossPieces(row.items);
    for (const it of row.items) {
      if (it.type === "on") {
        const found = this.b.pick(it, this.part, reached);
        reached = found.reached;
        // It shows the right side of all of them, whichever way each one was turned last.
        if (across && found.flat && reached!.face === -1) found.places?.reverse();
        this.lead ??= reached?.face ?? 1;
        if (found.flat) rows ??= { item: it, last: reached!.piece.rows[reached!.piece.rows.length - 1].number };
        if (it.side && reached) sides.add(`${reached.piece.id} ${reached.side}`);
        if (!found.places) hidden = true;
        else offer.push(...found.places.map(({ id, site }) => (site === "top" ? { id, kind: this.b.stitches[id].kind } : { id, site, kind: site === "underside" ? "ch" : "side" })));
        pieces++; open = undefined;
        continue;
      }
      const from = this.current.length;
      this.item(it, row);
      const made = this.current.slice(from);
      if (!made.length) continue;
      if (!open) runs.push((open = []));
      open.push(...made);
      offer.push(...made.map((id) => ({ id, kind: "ch" })));
    }
    const one = !runs.length && new Set(row.items.flatMap((i) => (i.type === "on" ? [`${i.ref.part} ${i.ref.copy}`] : []))).size === 1;
    // A round goes around the whole piece, or along one edge of a band that closes into a ring.
    const edge = pieces === 1 && rows?.item.ref.first === undefined && rows?.item.toRow === undefined;
    if (this.rounds && rows && !across && !(one && (sides.size === 2 || edge))) {
      const { ref } = rows.item, name = `${ref.part}${ref.copy === undefined ? "" : `[${ref.copy}]`}`;
      fail("E_UNSUPPORTED", rows.item.span, `Part "${name}" is worked in rows, and a round goes along one whole edge of it or all the way around.`, { hint: `Write \`on side of ${name}\` for a band that closes into a ring, or \`on ${name}.R${rows.last}, on side of ${name}, on ${name}.R0, on side of ${name}\`, or go across the last rows of two or more pieces, or make this part \`(rows)\`.` });
    }
    if (this.rounds && runs.length && !open) {
      if (pieces !== 2) fail("E_MODE", row.span, "With more than two pieces, the round must say how it gets back to the first one.", { hint: "End with chains, for example `on a.R4, ch 2, on b.R4, ch 2, on c.R4, ch 2`, or join the pieces without chains." });
      offer.push(...runs[0].slice().reverse().map((id) => ({ id, kind: "ch", site: "underside" })));
    }
    for (const run of runs) this.b.bridge(run, this.part);
    this.offer = offer;
    if (hidden) this.unknown = true;
  }

  private finish(row: RowAst): void {
    if (this.offer) {
      const have = this.offer.length;
      if (this.unknown) { this.unknownRows.add(this.row); return; }
      if (row.count !== undefined && row.count !== have)
        fail("E_COUNT_MISMATCH", row.countSpan ?? row.span, `Row ${this.row} gives the next ${this.rounds ? "round" : "row"} ${plural(have, "stitch")} to work into, but the count says ${row.count}.`,
          { expected: row.count, actual: have, hint: `Write (${have}).${this.rounds ? " Chains between two pieces count twice, because both of their sides are worked." : ""}`, fix: row.countSpan ? { span: row.countSpan, replacement: `(${have})` } : undefined });
      return;
    }
    const left = this.queue.length - this.pos;
    const leaves = row.items.some((i) => i.type === "leave");
    const wasUnknown = this.unknown;
    if (!wasUnknown && left > 0 && !leaves) {
      const usage = measure(row.items);
      const have = this.queue.length;
      fail("E_ROW_UNDERRUN", row.span,
        `Row ${this.row} works into ${plural(this.pos, "stitch")}, but row ${this.previous} has ${have}. ${plural(left, "stitch")} ${left === 1 ? "is" : "are"} left unworked.`,
        { expected: have, actual: this.pos, ...this.suggest(row, usage, "Work into the remaining stitches, use `skip`, or end the row with `leave` to leave them on purpose.") });
    }
    if (row.count !== undefined && row.count !== this.counted && !(wasUnknown && row.items.some(isAround))) {
      const used = this.previous !== undefined && !wasUnknown && this.queue.length > 0;
      // The next row tells which of the two is the mistake.
      const after = this.row < row.to ? undefined : this.ast.rows.find((r) => r.from === this.row + 1), next = after && !after.broken && !leaves && !after.items.some((i) => i.type === "leave") ? measure(after.items)?.uses : undefined;
      const wanted = next === row.count && next !== this.counted, off = Math.abs(row.count - this.counted);
      fail("E_COUNT_MISMATCH", row.countSpan ?? row.span,
        `Row ${this.row} makes ${plural(this.counted, "stitch")}${used ? ` out of the ${this.pos} it works into` : ""}, but the count says ${row.count}.`,
        {
          expected: row.count, actual: this.counted,
          hint: wanted
            ? `Row ${this.row + 1} works into ${next}, so (${row.count}) is probably right, and this row is ${plural(off, "stitch")} ${this.counted < row.count ? "short" : "over"}.`
            : used && !leaves
            ? `The row uses all ${this.queue.length} stitches of row ${this.previous}, so the count is the likely mistake: write (${this.counted}).`
            : `Write (${this.counted}), or change the stitches to make ${row.count}.`,
          fix: used && !leaves && !wanted && row.countSpan ? { span: row.countSpan, replacement: `(${this.counted})` } : undefined,
        });
    }
    if (wasUnknown && row.items.some(isAround) && row.count !== undefined && row.count !== this.counted) {
      this.recover(row, this.current[0] ?? this.b.stitches.length);
      return;
    }
    this.unknown = wasUnknown && row.count === undefined && row.items.some(isAround);
    if (this.unknown) this.unknownRows.add(this.row);
  }

  /** The arithmetic that would make the row fit, and a fix when only one answer is possible. */
  private suggest(row: RowAst, usage: Usage | undefined, fallback: string): Partial<Diagnostic> {
    const have = this.queue.length;
    const adjustable = row.items.filter((i): i is RepeatItem | StitchItem => (i.type === "repeat" && i.times !== "around" && !i.once) || (i.type === "stitch" && !i.target && i.grid === undefined && i.name !== "mr"));
    const repeats = adjustable.filter((i) => i.type === "repeat");
    const it = repeats.length === 1 ? repeats[0] : repeats.length === 0 && adjustable.length === 1 ? adjustable[0] : undefined;
    if (!usage || !it) return { hint: fallback };
    const total = measureItem(it)!;
    const times = it.type === "repeat" ? (it.times as number) : it.n ?? 1;
    const each = { uses: total.uses / times, makes: total.makes / times };
    const room = have - (usage.uses - total.uses);
    if (each.uses === 0) return { hint: fallback };
    const text = it.type === "repeat" ? itemsText(it) : it.name;
    const fits = room > 0 && room % each.uses === 0;
    const k = room / each.uses;
    const makes = usage.makes - total.makes + k * each.makes;
    const matches = fits && (row.count === undefined || row.count === makes);
    if (it.type === "stitch") {
      if (!fits) return { hint: fallback };
      return {
        hint: `\`${text} ${k}\` would use all ${have} and make ${makes}.`,
        fix: matches && row.count !== undefined && it.nSpan ? { span: it.nSpan, replacement: String(k) } : undefined,
      };
    }
    const lead = `each repeat of ${text} uses ${plural(each.uses, "stitch")} and makes ${each.makes}.`;
    if (!fits) {
      const low = Math.floor(room / each.uses);
      return { hint: `${lead} ${low > 0 ? `${plural(low, "repeat")} would leave ${room - low * each.uses} of ${have} unworked, so the repeat itself needs to change` : "That is more than the row before offers"}.` };
    }
    return {
      hint: `${lead} ${plural(k, "repeat")} would use all ${have} and make ${makes}.`,
      fix: matches && row.count !== undefined ? { span: it.timesSpan, replacement: `x${k}` } : undefined,
    };
  }

  private item(it: Item, row: RowAst): void {
    if (++this.steps > MAX_STITCHES * 4) tooLarge(it.span);
    switch (it.type) {
      case "skip": { const run = this.take(it.n, it.span, row); this.skipped.push(run); this.loose.skips.push(...run.map((s) => s.id)); return; }
      case "leave": case "on": return;
      case "spread": fail("E_MODE", it.span, `\`${it.name} to ${it.to}\` takes up the rest of a row, so it cannot stand in a repeat or a group.`, { hint: "Write it straight in the row, for example `R5: tch 2, dc to 42`." });
      case "color": this.context = this.b.contextOf(it.yarn, it.span); return;
      case "join": {
        const first = this.current.find((id) => this.b.stitches[id].counted);
        if (first === undefined) fail("E_MODE", it.span, "There is no stitch in this round to join to.", { hint: "Make stitches before `join`." });
        this.emit("slst", [{ stitch: first!, site: "top" }], it.span, { counted: false });
        if (this.previous === undefined && this.ring === undefined) this.chainRing = this.current.slice(0, -1);
        return;
      }
      case "tch": {
        if (!it.as) { for (let i = 0; i < it.n; i++) this.emit("ch", [], it.span, { counted: false }); return; }
        const base = this.intoRing ? this.ringAnchor(it.span) : this.top(this.take(1, it.span, row)[0]);
        this.emit(it.as, [base], it.span, { chains: it.n });
        return;
      }
      case "repeat": this.repeat(it, row); return;
      case "group": this.group(it.items, it.target, it.span, row); return;
      case "stitch": this.stitch(it, row); return;
    }
  }

  private stitch(it: StitchItem, row: RowAst): void {
    const n = it.n ?? 1;
    if (it.name === "mr") {
      this.ring = this.virtual("ring", [], it.span);
      for (let i = 0; i < n; i++) this.emit("sc", [{ stitch: this.ring, site: "ring" }], it.span, { label: it.label, labelSpan: it.labelSpan });
      return;
    }
    const s = resolveStitch(it.name)!;
    if (it.label !== undefined && n * s.make > 1)
      fail("E_SYNTAX", it.labelSpan!, `The label @${it.label} would name ${n * s.make} stitches at once.`, { hint: `Give the labelled stitch its own item, for example \`sc ${Math.max(1, n - 1)}, sc @${it.label}\`.` });
    if (STITCH_DEFS[s.kind].bases === 0) {
      if (it.target || it.loop) fail("E_SYNTAX", it.span, "A chain is not worked into anything.", { hint: "Write it on its own, for example `ch 2`." });
      for (let i = 0; i < n; i++) this.emit(s.kind, [], it.span, { label: it.label, labelSpan: it.labelSpan });
      return;
    }
    if (it.grid !== undefined) { this.chart(it, s, row); return; }
    const back = it.target?.type === "skipped" ? it.target : undefined, below = it.target?.type === "below" ? it.target : undefined;
    if (it.target && !back && !below) {
      this.group([it], it.target, it.span, row);
      return;
    }
    const site = it.loop ? LOOPS[it.loop] : s.site;
    for (let i = 0; i < n; i++) {
      const bases = (back ? this.goBack(s.over, it.span) : this.take(s.over, it.span, row)).map((b) => (below ? this.under(b, below, site) : { stitch: b.id, site: b.site ?? site ?? "top" }));
      const over = below && !this.unknown ? this.queue.slice(this.pos - s.over, this.pos).map((b) => b.id) : undefined;
      if (s.site) for (const b of bases) this.hasPost(b, it);
      for (let k = 0; k < s.make; k++) this.emit(s.kind, bases.map((a) => ({ ...a })), it.span, { label: it.label, labelSpan: it.labelSpan, legs: s.legs, pops: this.popsOf(s.pop), popcorn: s.pop === "popcorn", lap: back && this.lapOf(back, s.site), below: over });
    }
  }

  /** The stitch some rows under one of the row before. Under a chain lies the stitch that it skips. */
  private under(slot: Slot, t: { rows: number; span: Span }, site: string | undefined): Anchor {
    if (this.unknown) return { stitch: 0, site: "top" };
    let at = slot.id, ring = false;
    for (let k = 0; k < t.rows; k++) {
      const down = this.b.stitches[at].below?.[0] ?? this.b.stitches[at].anchors[0]?.stitch ?? this.over.get(at);
      if (down === undefined || ring || this.b.stitches[down].part !== this.part.id) fail("E_NO_TARGET", t.span, `There is no stitch ${plural(t.rows, "row")} under stitch ${this.b.stitches[slot.id].indexInRow} of row ${this.previous}.`, { hint: "`in below 1` goes into the stitch that the next one is worked into, and `in below 2` one row further down." });
      at = down!; ring = this.b.stitches[at].kind === "ring";
    }
    return { stitch: at, site: ring ? "ring" : site ?? "top" };
  }

  /** Chains made in place of skipped stitches lie over them, one after the other. */
  private settle(): void {
    const { chains, skips } = this.loose;
    if (skips.length) chains.forEach((id, i) => this.over.set(id, skips[Math.floor((i * skips.length) / chains.length)]));
    this.loose = { chains: [], skips: [] };
  }

  /** One line of a colour chart. The stitches after it are in the colour from before it again. */
  private chart(it: StitchItem, s: { kind: string; site?: string; legs?: number; pop?: string }, row: RowAst): void {
    const grid = this.b.grid(it.grid!, it.span), before = this.context;
    for (const yarn of gridYarns(grid, this.lines.get(this.row)!.get(it.grid!)!)) {
      const base = this.take(1, it.span, row)[0], a = { stitch: base.id, site: base.site ?? (it.loop ? LOOPS[it.loop] : s.site) ?? "top" };
      if (s.site) this.hasPost(a, it);
      this.context = this.b.contextOf(yarn, it.span);
      this.emit(s.kind, [a], it.span, { legs: s.legs, pops: this.popsOf(s.pop), popcorn: s.pop === "popcorn" });
    }
    this.context = before;
  }

  /** Around the back of a post, it is easiest to pass behind. */
  private lapOf(t: { lap?: 1 | -1 }, site: string | undefined): 1 | -1 { return t.lap ?? (site === "back-post" ? -1 : 1); }

  /** Goes back to stitches that the row has skipped: the latest ones first, and each run in its order. */
  private goBack(n: number, span: Span): Slot[] {
    if (this.unknown) return Array.from({ length: Math.min(n, 1000) }, () => ({ id: 0, kind: "?" }));
    const out: Slot[] = [];
    while (out.length < n) {
      while (this.skipped.length && !this.skipped[this.skipped.length - 1].length) this.skipped.pop();
      const run = this.skipped[this.skipped.length - 1];
      if (!run) fail("E_NO_TARGET", span, `Row ${this.row} has no skipped stitch left to go back to here.`, { hint: "Skip as many as you go back to, for example `skip 2, fpdc 2, fpdc 2 in skipped`." });
      out.push(run.shift()!);
    }
    return out;
  }

  /**
   * Which way a stitch stands out. Bobbles are made on the wrong side of a piece in rows and pushed
   * out in rounds, popcorns are folded toward the maker, and puffs are thick on both sides.
   */
  private popsOf(pop: string | undefined): 1 | -1 | 0 | undefined {
    return pop === undefined ? undefined : pop === "puff" ? 0 : pop === "bobble" && !this.rounds ? -1 : 1;
  }

  /** A chain has no post to work around. */
  private hasPost(base: Anchor, it: { span: Span; name: string }): void {
    if (!this.unknown && (this.b.stitches[base.stitch].kind === "ch" || base.site.startsWith("row-"))) fail("E_NO_TARGET", it.span, `\`${it.name}\` goes around the post of a stitch, but the next one is ${base.site.startsWith("row-") ? "the end of a row" : "a chain"}.`, { hint: "Skip it, or work a plain stitch into it." });
  }

  private group(items: Item[], target: Target, span: Span, row: RowAst): void {
    const flat = this.flatten(items);
    const worked = flat.filter((f) => STITCH_DEFS[f.kind].bases !== 0).length;
    if (worked === 0) fail("E_SYNTAX", span, "The group has no stitch that is worked into anything.", { hint: "Add a stitch, or write the chains without a group." });
    let bases: Anchor[], over: number[] | undefined;
    switch (target.type) {
      case "below": {
        const slot = this.take(1, span, row)[0];
        bases = [this.under(slot, target, undefined)];
        if (!this.unknown) over = [slot.id];
        break;
      }
      case "next": bases = [this.top(this.take(1, span, row)[0])]; break;
      case "skipped": bases = [this.top(this.goBack(1, span)[0])]; break;
      case "ring": bases = [this.ringAnchor(target.span)]; break;
      case "sp": bases = this.space(target.span); break;
      case "chain": {
        const id = this.current[this.current.length - target.n];
        if (id === undefined || this.b.stitches[id].kind !== "ch")
          fail("E_NO_TARGET", target.span, `Stitch ${target.n} from the hook is ${id === undefined ? "not in this row" : `not a chain, but ${this.b.stitches[id].kind}`}.`, { hint: "Make the chains just before it, for example `ch 3, hdc in ch 3`." });
        bases = [{ stitch: id, site: "top" }];
        break;
      }
      case "ref": {
        const ids = this.b.resolve(target.ref, this.part);
        if (ids.length !== 1) fail("E_UNKNOWN_REF", target.span, `The reference names ${plural(ids.length, "stitch")}, but a stitch is worked into one.`, { hint: "Add a stitch number, for example `head.R2[3]`." });
        bases = [{ stitch: ids[0], site: "top" }];
      }
    }
    let k = 0;
    for (const f of flat) {
      if (STITCH_DEFS[f.kind].bases === 0) { this.emit(f.kind, [], f.span, f); continue; }
      // Stitches in a chain space spread evenly over its chains, in work order.
      const base = bases[Math.floor((k++ * bases.length) / worked)];
      if (f.site) this.hasPost(base, f);
      this.emit(f.kind, [{ stitch: base.stitch, site: base.site !== "top" ? base.site : f.loop ? LOOPS[f.loop] : f.site ?? "top" }], f.span, target.type === "skipped" ? { ...f, lap: this.lapOf(target, f.site) } : { ...f, below: over });
    }
  }

  private flatten(items: Item[]): { kind: string; name: string; counted?: boolean; site?: string; legs?: number; pops?: 1 | -1 | 0; popcorn?: boolean; chains?: number; loop?: string; label?: string; labelSpan?: Span; span: Span }[] {
    const out: ReturnType<PartWalker["flatten"]> = [];
    for (const it of items) {
      if (it.type === "repeat") {
        for (let i = 0; i < (it.times as number); i++) { out.push(...this.flatten(it.items)); if (out.length > MAX_STITCHES) tooLarge(it.span); }
      } else if (it.type === "tch") {
        if (it.as) out.push({ kind: it.as, name: it.as, chains: it.n, span: it.span });
        else for (let i = 0; i < it.n; i++) out.push({ kind: "ch", name: "ch", counted: false, span: it.span });
      } else if (it.type === "stitch") {
        const s = it.name === "mr" ? undefined : resolveStitch(it.name)!;
        if (!s || (it.target && items.length > 1)) fail("E_SYNTAX", it.span, `\`${it.name}${it.target ? " in" : ""}\` cannot be used inside a group.`, { hint: "A group holds plain stitches and chains, for example `(sc, ch 2, sc) in sp`." });
        if (it.grid !== undefined) fail("E_SYNTAX", it.span, "A chart covers many stitches, so it cannot go into one place.", { hint: `Write \`${it.name} grid ${it.grid}\` without a group.` });
        const n = (it.n ?? 1) * s!.make;
        if (it.label !== undefined && n > 1) fail("E_SYNTAX", it.labelSpan!, `The label @${it.label} would name ${n} stitches at once.`, { hint: "Label a single stitch, for example `(sc 2, sc @tip) in next`." });
        for (let i = 0; i < n; i++) out.push({ kind: s!.kind, name: it.name, site: s!.site, legs: s!.legs ?? (s!.over > 1 ? s!.over : undefined), pops: this.popsOf(s!.pop), popcorn: s!.pop === "popcorn", loop: it.loop, label: it.label, labelSpan: it.labelSpan, span: it.span });
        if (out.length > MAX_STITCHES) tooLarge(it.span);
      }
    }
    return out;
  }

  private repeat(it: RepeatItem, row: RowAst): void {
    if (it.times !== "around") {
      for (let i = 0; i < it.times; i++) for (const inner of it.items) this.item(inner, row);
      return;
    }
    if (this.unknown) { for (const inner of it.items) this.item(inner, row); return; }
    const each = measure(it.items);
    const left = this.queue.length - this.pos;
    const text = itemsText(it);
    if (each?.uses === 0) fail("E_REPEAT_INDIVISIBLE", it.span, `${text} uses no stitches of the previous row, so \`around\` would never end.`, { hint: "Give a number of repeats, for example `x6`." });
    if (left === 0) fail("E_REPEAT_INDIVISIBLE", it.span, `No stitches are left for ${text} around.`, { expected: each?.uses, actual: 0, hint: "Remove the repeat, or work into fewer stitches before it." });
    if (each) {
      const times = Math.floor(left / each.uses), over = left % each.uses;
      if (over) fail("E_REPEAT_INDIVISIBLE", it.span,
        `Each repeat of ${text} uses ${plural(each.uses, "stitch")}, but ${left} are left in row ${this.previous}. ${plural(times, "repeat")} would use ${times * each.uses} and leave ${over}.`,
        { expected: times * each.uses, actual: left, hint: `Change the repeat so that it uses a divisor of ${left}, or work the ${plural(over, "extra stitch")} before it.` });
      for (let i = 0; i < times; i++) for (const inner of it.items) this.item(inner, row);
      return;
    }
    while (this.pos < this.queue.length && !this.unknown) {
      const before = this.pos;
      try { for (const inner of it.items) this.item(inner, row); }
      catch (e) {
        if (!(e instanceof DiagnosticError) || !["E_ROW_OVERRUN", "E_NO_TARGET"].includes(e.diagnostic.code)) throw e;
        fail("E_REPEAT_INDIVISIBLE", it.span, `The last repeat of ${text} does not fit: only ${plural(this.queue.length - before, "stitch")} of row ${this.previous} ${this.queue.length - before === 1 ? "is" : "are"} left for it.`,
          { actual: this.queue.length - before, hint: "Give a number of repeats, and work the remaining stitches after it." });
      }
      if (this.pos === before) fail("E_REPEAT_INDIVISIBLE", it.span, `${text} uses no stitches of the previous row, so \`around\` would never end.`, { hint: "Give a number of repeats, for example `x6`." });
    }
  }

  private take(n: number, span: Span, row: RowAst): Slot[] {
    if (this.unknown) return Array.from({ length: Math.min(n, 1000) }, () => ({ id: 0, kind: "?" }));
    if (this.pos + n > this.queue.length) {
      if (this.previous === undefined)
        fail("E_NO_TARGET", span, `Row ${this.row} is the first row, so there is nothing to work into yet.`, {
          hint: this.rounds ? "Start with a magic ring such as `mr 6`, or a chain ring `R0: ch 4, join`." : "Start with a foundation chain such as `R0: ch 21 (21)`.",
        });
      if (this.intoRing) fail("E_ROW_OVERRUN", span, `Row ${this.row} works into the ring, so there are no other stitches to work into.`, { hint: "Put these stitches into the ring as well, for example `(dc 3) in ring`." });
      const usage = measure(row.items);
      const have = this.queue.length;
      const need = usage && usage.uses > have ? usage.uses : undefined;
      fail("E_ROW_OVERRUN", need ? row.span : span,
        need ? `Row ${this.row} needs ${plural(need, "stitch")} to work into, but row ${this.previous} has ${have}. That is ${need - have} too many.`
          : `Row ${this.row} runs out of stitches here: row ${this.previous} has ${have}, and ${have - this.pos} of them are left where ${n} ${n === 1 ? "is" : "are"} needed.`,
        { expected: have, actual: need ?? this.pos + n, ...this.suggest(row, usage, "Work into fewer stitches, or check the count of the row before.") });
    }
    const out = this.queue.slice(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }

  private space(span: Span): Anchor[] {
    if (this.unknown) return [{ stitch: 0, site: "space" }];
    let i = this.pos;
    while (i < this.queue.length && this.queue[i].kind !== "ch" && this.queue[i].kind !== "?") i++;
    if (this.queue[i]?.kind === "?") { this.unknown = true; return [{ stitch: 0, site: "space" }]; }
    if (i >= this.queue.length)
      fail("E_NO_TARGET", span, this.previous === undefined ? `Row ${this.row} is the first row, so there is no chain space yet.` : `There is no chain space left in row ${this.previous} after its stitch ${this.rounds ? this.pos : this.queue.length - this.pos}.`, {
        hint: "`in sp` needs chains such as `ch 2` in the row before. To work into the next stitch, use `in next`.",
      });
    const run: Anchor[] = [];
    for (; i < this.queue.length && this.queue[i].kind === "ch"; i++) run.push({ stitch: this.queue[i].id, site: "space" });
    this.pos = i;
    return run;
  }

  private ringAnchor(span: Span): Anchor {
    if (this.ring === undefined) {
      if (!this.chainRing) fail("E_NO_TARGET", span, `Part "${this.part.id}" has no ring to work into.`, { hint: "Start with a magic ring such as `mr 6`, or a chain ring `R0: ch 4, join`." });
      this.ring = this.virtual("ring", this.chainRing!.map((stitch) => ({ stitch, site: "top" })), span);
    }
    return { stitch: this.ring!, site: "ring" };
  }

  private top(slot: Slot): Anchor { return { stitch: slot.id, site: slot.site ?? "top" }; }

  private emit(kind: string, anchors: Anchor[], span: Span, opts: { counted?: boolean; legs?: number; pops?: 1 | -1 | 0; popcorn?: boolean; chains?: number; lap?: 1 | -1; below?: number[]; label?: string; labelSpan?: Span } = {}): number {
    const counted = opts.counted ?? true;
    const id = this.push(kind, anchors, span, counted, counted ? ++this.counted : 0);
    this.current.push(id);
    if (counted && !anchors.length) this.loose.chains.push(id); else if (counted) { this.settle(); }
    if (opts.legs) this.b.stitches[id].legs = opts.legs;
    if (opts.pops !== undefined) this.b.stitches[id].pops = opts.pops;
    if (opts.popcorn) this.b.stitches[id].popcorn = true;
    if (opts.chains) this.b.stitches[id].chains = opts.chains;
    if (opts.below) this.b.stitches[id].below = opts.below;
    if (opts.lap !== undefined) this.b.stitches[id].lap = opts.lap;
    if (opts.label !== undefined) {
      if (Object.hasOwn(this.part.labels, opts.label))
        fail("E_DUPLICATE", opts.labelSpan ?? span, `The label @${opts.label} is already used in part "${this.part.id}".`, { hint: "Labels are unique within a part, and cannot sit inside a repeat or a row range." });
      this.part.labels[opts.label] = id;
    }
    return id;
  }

  private virtual(kind: string, anchors: Anchor[], span: Span): number { return this.push(kind, anchors, span, false, 0); }

  private push(kind: string, anchors: Anchor[], span: Span, counted: boolean, indexInRow: number): number {
    const id = this.b.stitches.length;
    if (id >= MAX_STITCHES) tooLarge(span);
    this.b.stitches.push({
      id, kind, anchors, context: this.context, part: this.part.id, row: this.row, indexInRow, counted,
      span: { line: span.line, col: span.col, endCol: span.endCol },
    });
    return id;
  }

  private close(): void {
    const span = this.ast.endingSpan!;
    if (!this.rounds) {
      this.report(diagnostic("E_MODE", span, "`close` gathers the last round, so it only works in rounds.", { part: this.part.id, hint: "Use `fasten off` for a part worked in rows." }));
      return;
    }
    if (this.queue.length) this.virtual("cinch", this.queue.map((s) => ({ stitch: s.id, site: "top" })), span);
  }

  /** Checks the order of items and whether they fit the mode, before any counting. */
  private checkShape(row: RowAst, index: number): void {
    const items = row.items;
    const first = index === 0;
    const { mode } = this.ast;
    const last = items[items.length - 1];
    let worked = false;
    const crab = items.find((i) => isCrab([i]));
    if (crab) {
      const plain = items.find((i) => !isCrab([i]) && i.type !== "tch" && i.type !== "join" && i.type !== "color" && i.type !== "skip" && i.type !== "leave");
      if (plain) fail("E_MODE", plain.span, "Crab stitch goes backwards along the whole edge, so no other stitch fits into its row.", { hint: "Give `rsc` a row of its own." });
      if (first) fail("E_MODE", crab.span, "Crab stitch is worked along the edge of finished rows.", { hint: "Work a row before it." });
      if (row !== this.ast.rows[this.ast.rows.length - 1] || row.from !== row.to) fail("E_MODE", crab.span, "Crab stitch finishes an edge, so it comes in the last row of a part.", { hint: "Move it to the end. To go on from there, start another part." });
    }
    const on = items.find((i) => i.type === "on");
    if (on) {
      if (!first) fail("E_MODE", on.span, "`on` can only come in the first row or round of a part.", { hint: "Start a new part with it: `R0: on leg[1].R4, on leg[2].R4`." });
      if (this.ast.copies > 1) fail("E_UNSUPPORTED", on.span, "A part made several times cannot stand on other parts yet.", { hint: "Write one part for each copy." });
      const odd = items.find((i) => i.type !== "on" && i.type !== "color" && !(i.type === "stitch" && i.name === "ch"));
      if (odd) fail("E_MODE", odd.span, "A row with `on` only says what the next one is worked into, so it holds nothing but `on`, `ch` and `color`.", { hint: "Work the stitches in the next row: `R0: on leg[1].R4, ch 3, on leg[2].R4`, then `R1: sc around`." });
      if (items.find((i) => i.type !== "color")!.type !== "on") fail("E_MODE", items[0].span, "A row on other pieces starts on one of them.", { hint: "Begin with `on`, and put the chains after it." });
      return;
    }
    items.forEach((it, i) => {
      if (it.type === "repeat") rejectInRepeat(it.items);
      if (it.type === "group") {
        const inner = it.items.find((q, k) => k > 0 && q.type === "tch") ?? it.items.find((q) => q.type === "repeat" && q.items.some((r) => r.type === "tch"));
        if (inner) fail("E_MODE", inner.span, "A turning chain comes at the start of a row.", { hint: "Put it first in the group, or use `ch`." });
      }
      if (it.type === "tch" || (it.type === "group" && it.items[0].type === "tch")) {
        if (worked) fail("E_MODE", it.span, "A turning chain comes at the start of a row.", { hint: "Move `tch` to the start, or use `ch` for chains in the middle." });
        if (first) fail("E_MODE", it.span, "The first row has nothing to turn from.", { hint: "Use `ch` for a foundation chain." });
        if (mode === "rounds-spiral" && !(index === 1 && this.chainRing)) fail("E_MODE", it.span, "Spiral rounds have no turning chain, because they are never joined.", { hint: "Remove `tch`, or make the part `(rounds joined)` and end each round with `join`." });
      }
      if (it.type === "leave" && items.slice(i + 1).some((x) => x.type !== "join"))
        fail("E_MODE", it.span, "`leave` ends the row, so nothing can follow it.", { hint: "To pass over stitches in the middle of a row, use `skip`." });
      if (it.type === "join" && it !== last) fail("E_MODE", it.span, "`join` closes the round, so nothing can follow it.", { hint: "Move `join` to the end of the round." });
      if (it.type === "join" && mode === "rows") fail("E_MODE", it.span, "Rows are not joined.", { hint: "Remove `join`, or make the part `(rounds joined)`." });
      if (it.type === "join" && mode === "rounds-spiral" && !first) fail("E_MODE", it.span, "Spiral rounds are not joined.", { hint: "Remove `join`, or make the part `(rounds joined)`." });
      if (it.type === "stitch" && it.name === "mr") {
        if (mode === "rows") fail("E_MODE", it.span, "A magic ring needs a part worked in rounds.", { hint: "Make the part `(rounds spiral)`, or start with a foundation chain such as `ch 21`." });
        if (!first || items.slice(0, i).some((x) => x.type !== "color")) fail("E_MODE", it.span, "A magic ring can only come first in a part.", { hint: "Move `mr` to the start of the first round. Only `color` may stand before it." });
        if (it.target || it.loop) fail("E_SYNTAX", it.span, "`mr` takes only a number, for example `mr 6`.", { hint: "Write `mr 6`." });
      }
      if (it.type !== "color") worked = true;
    });
    if (this.rounds && last?.type !== "join") {
      if (mode === "rounds-joined") {
        const at = row.countSpan ? { ...row.countSpan, endCol: row.countSpan.col } : undefined;
        fail("E_MODE", row.span, `Row ${this.row} does not end with \`join\`, which joined rounds need.`, { hint: "Add `, join` at the end of the round, or make the part `(rounds spiral)`.", fix: at && { span: { ...at, col: last.span.endCol, endCol: last.span.endCol }, replacement: ", join" } });
      }
      if (first && items.every((i) => i.type === "stitch" && i.name === "ch")) fail("E_MODE", row.span, "A chain that starts a part in rounds must be joined into a ring.", { hint: "Write `ch 4, join`." });
    }
  }
}

/** Whether crab stitch, which goes backwards, is among these. */
function isCrab(items: Item[]): boolean {
  return items.some((i) => (i.type === "repeat" || i.type === "group" ? isCrab(i.items) : i.type === "stitch" && resolveStitch(i.name)?.kind === "rsc"));
}

function rejectInRepeat(items: Item[]): void {
  for (const it of items) {
    if (it.type === "tch" || it.type === "join" || it.type === "leave" || it.type === "on" || (it.type === "stitch" && it.name === "mr"))
      fail("E_MODE", it.span, `\`${it.type === "stitch" ? "mr" : it.type}\` cannot be repeated.`, { hint: "Move it out of the square brackets." });
    if (it.type === "repeat") rejectInRepeat(it.items);
    if (it.type === "group") rejectInRepeat(it.items);
  }
}

function tooLarge(span: Span): never {
  return fail("E_LIMIT", span, `The pattern has more than ${MAX_STITCHES} stitches.`, { hint: "Check the numbers in this row." });
}

function isAround(it: Item): boolean { return it.type === "repeat" && (it.times === "around" || it.items.some(isAround)); }

function usesRing(items: Item[]): boolean {
  return items.some((i) => (i.type === "repeat" && usesRing(i.items)) || ((i.type === "group" || i.type === "stitch") && i.target?.type === "ring"));
}

function labelsIn(items: Item[]): string[] {
  return items.flatMap((i) => (i.type === "repeat" || i.type === "group" ? labelsIn(i.items) : i.type === "stitch" && i.label !== undefined ? [i.label] : []));
}

/** The source form of a repeat's content, for messages. */
function itemsText(it: RepeatItem): string {
  if (it.name !== undefined) return it.name;
  const inner = it.items.map(sourceText).join(", ");
  return it.bracketed ? `[${inner}]` : inner;
}

export function sourceText(it: Item): string {
  switch (it.type) {
    case "skip": return `skip ${it.n}`;
    case "on": return onText(it);
    case "tch": return `tch ${it.n}${it.as ? ` as ${it.as}` : ""}`;
    case "color": return `color ${it.yarn}`;
    case "spread": return [it.loop, it.name, "to", it.to, it.how === "scattered" ? it.how : undefined].filter((x) => x !== undefined).join(" ");
    case "repeat": return it.once ? it.name! : `${itemsText(it)} ${it.times === "around" ? "around" : `x${it.times}`}`;
    case "group": return `(${it.items.map(sourceText).join(", ")}) in ${targetText(it.target)}`;
    case "stitch": return [it.loop, it.name, it.n, it.grid && `grid ${it.grid}`, it.target && `in ${targetText(it.target)}`, it.label && `@${it.label}`].filter((x) => x !== undefined).join(" ");
    default: return it.type;
  }
}

function targetText(t: Target): string {
  return t.type === "ref" ? refText(t.ref) : t.type === "below" ? `below ${t.rows}` : t.type === "chain" ? `ch ${t.n}` : t.type === "skipped" && t.lap ? `skipped ${t.lap > 0 ? "front" : "behind"}` : t.type;
}

export function onText(it: OnItem): string {
  if (!it.side) return `on ${refText(it.ref)}`;
  const { part, copy, row } = it.ref;
  return `on ${it.side} of ${part}${copy === undefined ? "" : `[${copy}]`}${row === undefined ? "" : `.R${row}${it.toRow === row ? "" : `..R${it.toRow}`}`}`;
}

export function refText(r: Ref): string {
  const row = r.row === undefined ? r.label : `R${r.row}${r.first === undefined ? "" : `[${r.first}${r.last === r.first ? "" : `..${r.last}`}]`}`;
  return `${r.part}${r.copy === undefined ? "" : `[${r.copy}]`}.${row}`;
}

/** Whether a round takes one row from each of several pieces, and no sides. */
function acrossPieces(items: Item[]): boolean {
  const ons = items.filter((i): i is OnItem => i.type === "on");
  return ons.length > 1 && ons.every((i) => !i.side && i.ref.row !== 0) && new Set(ons.map((i) => `${i.ref.part} ${i.ref.copy}`)).size === ons.length;
}
