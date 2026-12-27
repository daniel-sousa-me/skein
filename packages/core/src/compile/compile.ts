import { KNOWN_SITES, STITCH_DEFS } from "../data/stitches.js";
import type { CueAst, OnItem, PatternAst, Ref } from "../parse/ast.js";
import { chooseInput, inputsOf, spoken, withoutChoices } from "../parse/inputs.js";
import { chooseSize } from "../parse/sizes.js";
import { parse } from "../parse/parser.js";
import type { Cue, Cut, Diagnostic, Part, Pattern, Span, Stitch, Strand, WorkContext } from "../types.js";
import { closest, diagnostic, DiagnosticError, fail, plural } from "../validate/diagnostics.js";
import { alongRow, alongSide, workedRows, type EdgePlace, type Reached } from "./edges.js";
import { baseName, resolveParts, resolveRef } from "./refs.js";
import { onText, PartWalker, refText, type Builder } from "./walk.js";

export interface CompileResult {
  ok: boolean;
  pattern?: Pattern;
  diagnostics: Diagnostic[];
  /** The syntax tree, which keeps the author's repeats for the written export. */
  ast?: PatternAst;
}

export function compile(source: string): CompileResult {
  const parsed = parse(source);
  const diagnostics = parsed.diagnostics.slice();
  const ast = parsed.ast;
  if (!ast) return { ok: false, diagnostics };
  const pattern = build(ast, diagnostics);
  for (const d of diagnostics) if (d.fix) d.fix = sizedFix(source, d.fix, ast);
  diagnostics.sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
  const ok = !diagnostics.some((d) => d.severity === "error");
  return { ok, pattern: ok ? pattern : undefined, diagnostics, ast };
}

/** A fix changes the number for the size in hand, and leaves those for the other sizes alone. */
function sizedFix(source: string, fix: NonNullable<Diagnostic["fix"]>, ast: PatternAst): Diagnostic["fix"] {
  const { span } = fix, n = /\d+/.exec(fix.replacement)?.[0];
  if (!ast.sizes || n === undefined || !/^(\(\d+\)|x?\d+)$/.test(fix.replacement) || span.line !== span.endLine) return fix;
  const text = source.split("\n")[span.line - 1].slice(span.col - 1, span.endCol - 1), m = /^(\(?\s*x?\s*)([^()\s]+)(\s*\)?)$/.exec(text);
  if (!m) return fix;
  const each = m[2].split(/\s*\/\s*/);
  // A variable may stand for a number of each size, which one number cannot replace.
  if (each.some((v) => !/^\d+$/.test(v))) return undefined;
  if (each.length !== ast.sizes.length) return fix;
  each[ast.sizes.indexOf(ast.size!)] = n;
  return { span, replacement: m[1] + each.join("/") + m[3] };
}

/** The most ways of making a pattern that are tried for problems. */
const MAX_WAYS = 160;
let tried: { source: string; found: { where: string; fixes: boolean; diagnostics: Diagnostic[] }[] } | undefined;

/**
 * Problems that only show with another size, or with other numbers for the inputs: each at its smallest and
 * largest, a few in between, and all of them at once at either end.
 */
export function otherChoices(source: string, result: CompileResult): Diagnostic[] {
  const { sizes, inputs } = result.ast ?? {};
  if (!sizes && !inputs?.length) return [];
  let plain: string;
  try { plain = withoutChoices(source); } catch { return []; }
  // A header that is itself wrong says so where it stands, and has no other ways to try.
  if (tried?.source !== plain) {
    try { tried = { source: plain, found: ways(plain, sizes ?? [undefined], result.ast?.size).map(({ source: way, ...rest }) => ({ ...rest, diagnostics: compile(way).diagnostics })) }; }
    catch { tried = { source: plain, found: [] }; }
  }
  const seen = new Set(result.diagnostics.map((d) => `${d.code} ${d.span.line}`)), out: Diagnostic[] = [], lines = source.split("\n");
  for (const { where, fixes, diagnostics } of tried.found) for (const d of diagnostics) {
    const key = `${d.code} ${d.span.line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const span = { ...d.span };
    if (span.line === span.endLine) span.endCol = Math.min(span.endCol, (lines[span.line - 1] ?? "").length + 1);
    // A fix is for the numbers of one size. With other inputs, the sum itself may be what is wrong.
    out.push({ ...d, span, ...(!fixes && { fix: undefined }), message: `${where}: ${d.message}` });
  }
  return out;
}

/** The pattern in each size, and with its inputs moved through their ranges. */
function ways(plain: string, sizes: (string | undefined)[], inHand: string | undefined): { where: string; fixes: boolean; source: string }[] {
  const out: { where: string; fixes: boolean; source: string }[] = [];
  const each = sizes.length * (3 + inputsOf(plain).length * 11) > MAX_WAYS ? [inHand] : sizes;
  for (const size of sizes) {
    const sized = size === undefined ? plain : chooseSize(plain, size), inputs = inputsOf(sized), said = size === undefined ? "" : `In size ${size}`;
    const add = (values: Map<string, number>) => {
      const chosen = inputs.filter((i) => values.has(i.id) && values.get(i.id) !== i.initial);
      if (!chosen.length && (size === inHand || size === undefined) && !inputs.length) return;
      const where = [said, chosen.length ? `${said ? "w" : "W"}ith ${chosen.map((i) => `${i.id} at ${spoken(values.get(i.id)!, i.unit)}`).join(" and ")}` : ""].filter(Boolean).join(", ");
      out.push({ where: where || "With the numbers it begins with", fixes: !chosen.length, source: chosen.reduce((text, i) => chooseInput(text, i.id, values.get(i.id)), sized) });
    };
    add(new Map());
    if (!each.includes(size) || !inputs.length) continue;
    if (inputs.length > 1) for (const end of ["min", "max"] as const) add(new Map(inputs.map((i) => [i.id, i[end]])));
    for (const i of inputs) {
      const steps = Math.round((i.max - i.min) / i.step), some = Math.min(steps, 10);
      if (!(steps >= 1)) continue;
      for (let k = 0; k <= some; k++) add(new Map([[i.id, k === some ? i.max : Math.round((i.min + Math.round((k * steps) / some) * i.step) * 1e6) / 1e6]]));
    }
  }
  return out;
}

export function build(ast: PatternAst, diagnostics: Diagnostic[]): Pattern {
  const stitches: Stitch[] = [], strands: Strand[] = [], parts: Part[] = [], contexts: WorkContext[] = [];
  const unknown = new Set<string>();
  const isUnknown = (part: string, row: number) => unknown.has(`${part} ${row}`);

  const contextOf = (yarn: string | undefined, span: Span): number => {
    const id = yarn ?? ast.yarns[0]?.id ?? "main";
    if (yarn !== undefined && !ast.yarns.some((y) => y.id === yarn)) {
      const near = closest(yarn, ast.yarns.map((y) => y.id));
      fail("E_UNKNOWN_REF", span, `There is no yarn called "${yarn}".`, { hint: near ? `Did you mean \`${near}\`?` : `The yarns are ${ast.yarns.map((y) => y.id).join(", ")}. Add a line such as: yarn ${yarn}: worsted #d9c7a3` });
    }
    const found = contexts.findIndex((c) => c.yarns[0] === id);
    if (found >= 0) return found;
    const g = ast.gauge;
    contexts.push({ yarns: [id], hookMm: ast.hookMm, stitchMm: (g.cm * 10) / (g.stitches || 1), rowMm: (g.cm * 10) / (g.rows || 1), tension: 1 });
    return contexts.length - 1;
  };

  const seen = new Set<string>();
  /** Stitches that a part already stands on, and the parts joined that way. */
  const taken = new Set<string>(), joined = new Set<string>();
  let tooLarge = false;
  for (const p of ast.parts) {
    if (seen.has(p.id)) {
      diagnostics.push(diagnostic("E_DUPLICATE", p.span, `Part "${p.id}" is defined twice.`, { part: p.id, hint: "Give each part its own name, or use `x2` to make the same part twice." }));
      continue;
    }
    seen.add(p.id);
    for (let copy = 1; copy <= p.copies && !tooLarge; copy++) {
      const part: Part = { id: p.indexed ? `${p.id}[${copy}]` : p.id, mode: p.mode, strands: [strands.length], rows: [], labels: {}, ending: p.ending };
      const strand: Strand = { part: part.id, stitches: [] };
      const builder: Builder = {
        stitches, contextOf,
        resolve(ref: Ref, within: Part) {
          if (ref.part !== baseName(within.id) || (ref.copy !== undefined && `${ref.part}[${ref.copy}]` !== within.id && within.id !== ref.part)) {
            resolveParts(ref, [...parts, within]);
            fail("E_UNSUPPORTED", ref.span, "Working into another part is not supported yet.", { hint: "Start a part on free stitches with `on`, such as `R0: on body.R4[1..6]`, or join the parts with a `sew` cue." });
          }
          return resolveRef({ ...ref, copy: undefined }, [{ ...within, id: ref.part }], stitches, (_, row) => isUnknown(within.id, row));
        },
        grid(id, span) {
          const found = ast.grids.find((g) => g.id === id), near = closest(id, ast.grids.map((g) => g.id));
          if (!found) fail("E_UNKNOWN_REF", span, `There is no chart called "${id}".`, { hint: near ? `Did you mean \`${near}\`?` : `Add it above the parts: grid ${id}: "." ${ast.yarns[0]?.id ?? "main"}, and below that its lines in double quotes.` });
          return found!;
        },
        pick({ ref, side, toRow, ...item }: OnItem, within: Part, before: Reached | undefined) {
          const others = parts.filter((q) => q !== within);
          if (!others.some((q) => baseName(q.id) === ref.part) && ast.parts.some((q) => q.id === ref.part))
            fail("E_UNKNOWN_REF", ref.span, `Part "${ref.part}" is not finished yet at this point.`, { hint: `Move it above part "${p.id}".` });
          if (side) {
            const found = resolveParts(ref, others), piece = found[0];
            if (found.length > 1) fail("E_UNKNOWN_REF", ref.span, `Part "${ref.part}" is made ${found.length} times, so the reference must say which one.`, { hint: `Write \`on ${side} of ${ref.part}[1]\`.` });
            if (piece.mode !== "rows") fail("E_MODE", ref.span, `Part "${piece.id}" is worked in rounds, so it has no sides.`, { hint: "Name a round, for example `on body.R4`." });
            for (const n of ref.row === undefined ? [] : [ref.row, toRow!]) resolveRef({ ...ref, row: n }, others, stitches);
            const all = workedRows(piece, stitches), rows = all.filter((r) => ref.row === undefined || (r.number >= ref.row && r.number <= toRow!));
            if (!rows.length || (ref.row !== undefined && ref.row < all[0].number)) fail("E_NO_TARGET", ref.span, all.length ? `Row ${ref.row} of "${piece.id}" is not a row of stitches, so it has no ends.` : `Part "${piece.id}" has no rows of stitches, so it has no sides.`, { hint: all.length ? `Begin at R${all[0].number}.` : "Work a row on it first." });
            joined.add(piece.id); joined.add(within.id);
            const { places, reached } = alongSide(piece, rows, stitches, side === "other side", before);
            if (rows.some((r) => isUnknown(piece.id, r.number))) return { reached, flat: true };
            const busy = places.filter((q) => taken.has(key(q)));
            if (busy.length) fail("E_NO_TARGET", ref.span, `${plural(busy.length, "row end")} of \`${onText({ ref, side, toRow, ...item })}\` ${busy.length === 1 ? "has" : "have"} already been worked into.`, { hint: "Name the other side, or other rows." });
            for (const q of places) taken.add(key(q));
            return { places, reached, flat: true };
          }
          const whole = resolveRef({ ...ref, first: undefined, last: undefined }, others, stitches);
          const piece = resolveParts(ref, others)[0], row = piece.rows.find((r) => r.number === ref.row), last = piece.rows[piece.rows.length - 1];
          const named = (n: number) => refText({ ...ref, label: undefined, row: n, first: undefined, last: undefined });
          if (ref.label !== undefined || !row) return fail("E_UNKNOWN_REF", ref.span, "`on` takes a row and not a label.", { hint: `Write \`on ${named(last.number)}\`.` });
          if (piece.ending === "close" && row === last) fail("E_NO_TARGET", ref.span, `Part "${piece.id}" is closed, so its last round has no free stitches.`, { hint: `End part "${ref.part}" with \`fasten off\`.` });
          joined.add(piece.id); joined.add(within.id);
          const flat = piece.mode === "rows";
          if (isUnknown(piece.id, row.number)) return { flat, ...(flat && { reached: alongRow(piece, row, [], false, before).reached }) };
          let ids = whole;
          if (ref.first !== undefined) {
            const some = resolveRef(ref, others, stitches);
            // One stitch says where a round begins, and a range says which stitches to work.
            ids = ref.first === ref.last && within.mode !== "rows" ? [...whole.slice(ref.first - 1), ...whole.slice(0, ref.first - 1)] : some;
          }
          const used = new Set(taken);
          for (const s of stitches) if (s.counted) for (const a of s.anchors) used.add(key({ id: a.stitch, site: a.site === "underside" || a.site === "row-start" || a.site === "row-end" ? a.site : "top" }));
          // Once a foundation chain has a row on it, its other side is free.
          const under = flat && row === piece.rows[0] && whole.every((id) => !stitches[id].anchors.length) && whole.some((id) => used.has(key({ id, site: "top" })));
          const site = under ? "underside" : "top";
          if (under) {
            // The chains that turned up into the first row are part of its side.
            const held = (id: number) => used.has(key({ id, site: "top" })), from = whole.findIndex(held), to = whole.length - whole.slice().reverse().findIndex(held);
            const kept = new Set(whole.slice(from, to));
            ids = ids.filter((id) => kept.has(id));
          }
          const busy = ids.filter((id) => used.has(key({ id, site })));
          if (busy.length) {
            const free = whole.filter((id) => !used.has(key({ id, site }))).map((id) => stitches[id].indexInRow);
            fail("E_NO_TARGET", ref.span, `${plural(busy.length, "stitch")} of \`${refText(ref)}\` ${busy.length === 1 ? "has" : "have"} already been worked into.`, {
              hint: free.length ? `Stitches ${rangesText(free)} of that row are free.` : row === last ? "Name another copy or other stitches." : `Nothing in that row is free. The last one is \`${named(last.number)}\`.` });
          }
          for (const id of ids) taken.add(key({ id, site }));
          return flat ? { ...alongRow(piece, row, ids, under, before), flat } : { places: ids.map((id): EdgePlace => ({ id, site: "top" })), flat };
        },
        bridge(chains: number[], within: Part) { within.strands.push(strands.length); strands.push({ part: within.id, stitches: chains }); },
      };
      // Copies are identical, so only the first one reports.
      const walker = new PartWalker(p, part, strand.stitches, builder, (d) => {
        if (copy === 1) diagnostics.push(d.part === undefined || d.part === part.id ? { ...d, part: p.id } : d);
        else if (d.code === "E_LIMIT") diagnostics.push(d);
      });
      parts.push(part); strands.push(strand);
      walker.walk();
      tooLarge ||= walker.full;
      for (const row of walker.unknownRows) unknown.add(`${part.id} ${row}`);
    }
  }

  const cues: Cue[] = [];
  const sewn = new Set<string>(joined);
  // Beyond the size limit rows are missing, so cues and seams cannot be judged.
  const cuts = new Map<string, Cut>();
  for (const c of ast.cues) {
    if (c.type !== "cut") continue;
    if (cuts.has(c.name)) diagnostics.push(diagnostic("E_DUPLICATE", c.nameSpan, `The shape "${c.name}" is cut twice.`, { hint: "Give each shape its own name. One shape can be glued on several times." }));
    else cuts.set(c.name, { name: c.name, color: c.color, thickMm: c.thickMm, points: c.points });
  }
  for (const c of tooLarge ? [] : ast.cues) {
    if (c.type === "cut") continue;
    if (c.type === "sew") for (const r of [c.from, c.to]) for (const p of parts) if (p.id === r.part || p.id === `${r.part}[${r.copy}]`) sewn.add(p.id);
    try { cues.push(resolveCue(c, parts, stitches, isUnknown, cuts, ast.yarns.map((y) => y.id))); }
    catch (e) {
      if (!(e instanceof DiagnosticError)) throw e;
      // Cues only shape the model. A stale one is dropped and reported, and the stitches stay valid.
      diagnostics.push({ ...e.diagnostic, severity: "warning" });
    }
  }
  if (parts.length > 1 && !tooLarge)
    for (const p of ast.parts) {
      const loose = parts.filter((q) => baseName(q.id) === p.id && !sewn.has(q.id));
      if (loose.length === 0) continue;
      diagnostics.push(diagnostic("W_UNSEWN_PART", p.span, `${loose.map((q) => `"${q.id}"`).join(" and ")} ${loose.length > 1 ? "are" : "is"} not sewn to anything.`, {
        part: p.id, hint: `Add a cue to the shape block, for example: sew ${loose[0].id}.R${loose[0].rows[loose[0].rows.length - 1]?.number ?? 1} to ${parts.find((q) => q.id !== loose[0].id)!.id}.R1`,
      }));
    }
  const sites = new Set<string>();
  for (const s of stitches) for (const a of s.anchors)
    if (!KNOWN_SITES.includes(a.site) && !sites.has(a.site)) {
      sites.add(a.site);
      diagnostics.push(diagnostic("W_UNKNOWN_SITE", { ...s.span, endLine: s.span.line }, `The simulator does not know the site "${a.site}" and treats it as the top of the stitch.`, { hint: "The written pattern is not affected." }));
    }

  return {
    format: 1, name: ast.name, ...(ast.size !== undefined && { size: ast.size }), meta: ast.meta, yarns: Object.fromEntries(ast.yarns.map((y) => [y.id, y.yarn])),
    contexts, stitchDefs: STITCH_DEFS, stitches, strands, parts, cues,
  };
}

function resolveCue(c: Exclude<CueAst, { type: "cut" }>, parts: Part[], stitches: Stitch[], isUnknown: (part: string, row: number) => boolean, cuts: Map<string, Cut>, yarns: string[]): Cue {
  const line = c.span.line;
  const many = (r: Ref) => resolveRef(r, parts, stitches, isUnknown);
  const one = (r: Ref) => {
    const ids = many(r);
    if (ids.length !== 1) fail("E_UNKNOWN_REF", r.span, `\`${refText(r)}\` names ${plural(ids.length, "stitch")}, but \`${c.type}\` needs exactly one.`, { hint: `Add a stitch number, for example \`${r.part}${r.copy ? `[${r.copy}]` : ""}.R${r.row}[1]\`.` });
    return ids[0];
  };
  switch (c.type) {
    case "stuff": return { type: "stuff", line, parts: resolveParts(c.part, parts).map((p) => p.id), level: c.level };
    case "stiff": return { type: "stiff", line, parts: resolveParts(c.part, parts).map((p) => p.id), value: c.value };
    case "slant": return { type: "slant", line, parts: resolveParts(c.part, parts).map((p) => p.id), value: Math.min(1, c.value) };
    case "lay": return { type: "lay", line, parts: resolveParts(c.part, parts).map((p) => p.id) };
    case "up": return { type: "up", line, from: many(c.from), to: many(c.to) };
    case "view": return { type: "view", line, around: c.around, above: c.above };
    case "sew": return { type: "sew", line, from: refText(c.from), to: refText(c.to), edge: many(c.from), target: many(c.to), flat: c.flat, turn: c.turn };
    case "eye": return { type: "eye", line, ref: refText(c.ref), stitch: one(c.ref), sizeMm: c.sizeMm, googly: c.googly, ...(c.color && { color: c.color }) };
    case "bead": return { type: "bead", line, ref: refText(c.ref), stitch: one(c.ref), sizeMm: c.sizeMm, color: c.color };
    case "glue": {
      const cut = cuts.get(c.name), near = closest(c.name, [...cuts.keys()]);
      if (!cut) fail("E_UNKNOWN_REF", c.nameSpan, `No shape called "${c.name}" is cut.`, { hint: near ? `Did you mean \`${near}\`?` : `Add a line such as: cut ${c.name} #f0c419: -4 0, 4 0, 0 10` });
      return { type: "glue", line, ref: refText(c.ref), stitch: one(c.ref), cut: cut!, standing: c.standing, mirrored: c.mirrored, turn: c.turn, lean: c.lean };
    }
    case "embroider": {
      const near = closest(c.yarn, yarns);
      if (!yarns.includes(c.yarn)) fail("E_UNKNOWN_REF", c.yarnSpan, `There is no yarn called "${c.yarn}".`, { hint: near ? `Did you mean \`${near}\`?` : `The yarns are ${yarns.join(", ")}.` });
      return { type: "embroider", line, yarn: c.yarn, stitches: c.refs.map(one) };
    }
    case "tie": return { type: "tie", line, from: refText(c.from), to: refText(c.to), a: one(c.from), b: one(c.to), lengthMm: c.lengthMm, strength: c.strength };
    case "pin": return { type: "pin", line, ref: refText(c.ref), stitch: one(c.ref), atMm: c.atMm, strength: c.strength };
  }
}

/** Names one place of a stitch that can be worked into. */
function key(p: EdgePlace): string { return `${p.id} ${p.site}`; }

/** Numbers as text, such as `1..14, 20`. */
function rangesText(numbers: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < numbers.length; i++) {
    const from = numbers[i];
    while (numbers[i + 1] === numbers[i] + 1) i++;
    out.push(from === numbers[i] ? `${from}` : `${from}..${numbers[i]}`);
  }
  return out.join(", ");
}
