import { KNOWN_SITES, STITCH_DEFS } from "../data/stitches.js";
import type { CueAst, PatternAst, Ref } from "../parse/ast.js";
import { parse } from "../parse/parser.js";
import type { Cue, Diagnostic, Part, Pattern, Span, Stitch, Strand, WorkContext } from "../types.js";
import { closest, diagnostic, DiagnosticError, fail, plural } from "../validate/diagnostics.js";
import { baseName, resolveParts, resolveRef } from "./refs.js";
import { PartWalker, refText, type Builder } from "./walk.js";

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
  diagnostics.sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
  const ok = !diagnostics.some((d) => d.severity === "error");
  return { ok, pattern: ok ? pattern : undefined, diagnostics, ast };
}

function build(ast: PatternAst, diagnostics: Diagnostic[]): Pattern {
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
            fail("E_UNSUPPORTED", ref.span, "Working into another part is not supported yet.", { hint: "Make the parts separately and join them with a `sew` cue." });
          }
          return resolveRef({ ...ref, copy: undefined }, [{ ...within, id: ref.part }], stitches, (_, row) => isUnknown(within.id, row));
        },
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
  const sewn = new Set<string>();
  // Beyond the size limit rows are missing, so cues and seams cannot be judged.
  for (const c of tooLarge ? [] : ast.cues) {
    if (c.type === "sew") for (const r of [c.from, c.to]) for (const p of parts) if (p.id === r.part || p.id === `${r.part}[${r.copy}]`) sewn.add(p.id);
    try { cues.push(resolveCue(c, parts, stitches, isUnknown)); }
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
    format: 1, name: ast.name, meta: ast.meta, yarns: Object.fromEntries(ast.yarns.map((y) => [y.id, y.yarn])),
    contexts, stitchDefs: STITCH_DEFS, stitches, strands, parts, cues,
  };
}

function resolveCue(c: CueAst, parts: Part[], stitches: Stitch[], isUnknown: (part: string, row: number) => boolean): Cue {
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
    case "lay": return { type: "lay", line, parts: resolveParts(c.part, parts).map((p) => p.id) };
    case "up": return { type: "up", line, from: many(c.from), to: many(c.to) };
    case "view": return { type: "view", line, around: c.around, above: c.above };
    case "sew": return { type: "sew", line, from: refText(c.from), to: refText(c.to), edge: many(c.from), target: many(c.to), flat: c.flat };
    case "tie": return { type: "tie", line, from: refText(c.from), to: refText(c.to), a: one(c.from), b: one(c.to), lengthMm: c.lengthMm, strength: c.strength };
    case "pin": return { type: "pin", line, ref: refText(c.ref), stitch: one(c.ref), atMm: c.atMm, strength: c.strength };
  }
}
