import { autocompletion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from "@codemirror/commands";
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { EditorState, StateEffect, StateField, type Range } from "@codemirror/state";
import { Decoration, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, WidgetType, type DecorationSet } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { CONVENTIONS, STITCH_DEFS, type Diagnostic } from "@skein/core";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

const KEYWORDS = new Set(["skein", "pattern", "yarn", "hook", "gauge", "part", "rounds", "rows", "spiral", "joined", "shape", "close", "fasten", "off", "note", "grid", "sizes", "make", "def", "let", "input"]);
const VERBS = new Set(["from", "by", "evenly", "scattered", "row", "in", "next", "sp", "ring", "skipped", "front", "behind", "around", "skip", "leave", "on", "side", "of", "other", "tch", "as", "join", "color", "blo", "flo", "stuff", "sew", "flat", "to", "tie", "pin", "at", "stiff", "slant", "lay", "up", "view", "turn", "eye", "googly", "bead", "cut", "glue", "standing", "mirrored", "lean", "embroider", "strength", "light", "medium", "firm"]);
const STITCH = new RegExp(`^(?:${Object.keys(STITCH_DEFS).join("|")}|inc|dec|mr|[a-z]+\\d+tog)$`);

const language = StreamLanguage.define({
  name: "skein",
  startState: () => ({ yarn: false }),
  token(stream, state) {
    if (stream.sol()) state.yarn = /^\s*(?:yarn|bead|cut|eye)\b/.test(stream.string);
    if (stream.eatSpace()) return null;
    if (state.yarn && stream.match(/^#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i)) { state.yarn = false; return "atom"; }
    if (stream.eat("#")) { stream.skipToEnd(); return "comment"; }
    if (stream.match(/^"[^"]*"?/)) return "string";
    if (stream.match(/^@[\p{L}_][\p{L}\p{N}_]*/u)) return "labelName";
    if (stream.match(/^R(?:\d+|(?=\{))(?=\s*[:\-[{]|$|\s)/)) return "heading";
    if (stream.match(/^-?\d+(\.\d+)?/)) return "number";
    const word = stream.match(/^[\p{L}_][\p{L}\p{N}_]*/u) as RegExpMatchArray | null;
    if (word) return KEYWORDS.has(word[0]) ? "keyword" : STITCH.test(word[0]) ? "typeName" : VERBS.has(word[0]) ? "modifier" : "variableName";
    stream.next();
    return "punctuation";
  },
});

const colors = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--syntax-key)", fontWeight: "600" }, { tag: tags.typeName, color: "var(--syntax-stitch)" },
  { tag: tags.modifier, color: "var(--syntax-key)" }, { tag: tags.heading, color: "var(--ink)", fontWeight: "600" },
  { tag: tags.number, color: "var(--syntax-number)" }, { tag: [tags.string, tags.atom], color: "var(--syntax-string)" },
  { tag: tags.labelName, color: "var(--syntax-label)" }, { tag: tags.comment, color: "var(--ink-3)", fontStyle: "italic" },
  { tag: tags.punctuation, color: "var(--ink-3)" },
]);

/** A problem, its hint and its fix, shown under the line so that touch screens see them too. */
class Note extends WidgetType {
  constructor(readonly d: Diagnostic) { super(); }
  override eq(other: Note): boolean { return JSON.stringify(other.d) === JSON.stringify(this.d); }
  override toDOM(view: EditorView): HTMLElement {
    const { d } = this;
    const outer = document.createElement("div"), box = document.createElement("div");
    // The space around it is part of the outer box, or line numbers would be off below it.
    outer.className = "note-space"; outer.append(box);
    box.className = `note ${d.severity}`;
    box.setAttribute("role", "note");
    const add = (tag: string, className: string, text: string) => { const e = document.createElement(tag); e.className = className; e.textContent = text; box.append(e); return e; };
    add("p", "note-message", d.message);
    if (d.hint) add("p", "note-hint", d.hint.replace(/`/g, ""));
    if (d.fix) {
      const { span, replacement } = d.fix;
      const button = add("button", "note-fix", `Change to ${replacement}`) as HTMLButtonElement;
      button.type = "button";
      button.onclick = () => view.dispatch({ changes: { ...range(view.state, span), insert: replacement }, userEvent: "input.fix" });
    }
    return outer;
  }
  override ignoreEvent(): boolean { return true; }
}

function range(state: EditorState, span: Diagnostic["span"]): { from: number; to: number } {
  const line = state.doc.line(Math.min(Math.max(span.line, 1), state.doc.lines));
  const from = Math.min(line.from + span.col - 1, line.to);
  return { from, to: Math.max(from, span.endLine > span.line ? line.to : Math.min(line.from + span.endCol - 1, line.to)) };
}

const setMarks = StateEffect.define<{ diagnostics: Diagnostic[]; line?: number }>();
const marks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMarks)) {
      const out: Range<Decoration>[] = [];
      const { doc } = tr.state;
      if (e.value.line !== undefined && e.value.line >= 1 && e.value.line <= doc.lines) out.push(Decoration.line({ class: "linked" }).range(doc.line(e.value.line).from));
      for (const d of e.value.diagnostics) {
        const { from, to } = range(tr.state, d.span);
        if (to > from) out.push(Decoration.mark({ class: `squiggle ${d.severity}` }).range(from, to));
        const at = doc.lineAt(from);
        out.push(Decoration.widget({ widget: new Note(d), block: true, side: at.number < doc.lines ? -1 : 1 }).range(at.number < doc.lines ? at.to + 1 : at.to));
      }
      set = Decoration.set(out, true);
    }
    return set;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const CUES = ([["stuff", "fill a part"], ["sew", "sew a part to another"], ["tie", "hold two stitches a distance apart"], ["pin", "pull a stitch to a place"], ["stiff", "bend less or more"], ["slant", "let rounds drift sideways"], ["lay", "keep a part flat"], ["up", "which way is up"], ["view", "the angle of pictures"], ["eye", "a safety eye"], ["bead", "a nose or button"], ["cut", "a shape of felt"], ["glue", "put a cut shape on"], ["embroider", "a line of yarn"]] as const).map(([label, detail]) => ({ label, detail, type: "keyword" }));

/** Offers the names that fit: yarns, parts, their rows and labels, named groups and stitches. */
export function complete(c: CompletionContext): CompletionResult | null {
  const word = c.matchBefore(/[\w.@]+/), line = c.state.doc.lineAt(c.pos), before = line.text.slice(0, c.pos - line.from), doc = c.state.doc.toString();
  if ((!word && !c.explicit) || before.includes("#") || (before.split('"').length - 1) % 2) return null;
  const from = word?.from ?? c.pos, typed = word?.text ?? "", lead = before.slice(0, before.length - typed.length);
  const names = (re: RegExp, type: string, detail: string) => [...doc.matchAll(re)].map((m) => ({ label: m[1], type, detail }));
  const yarns = names(/^\s*yarn\s+(\w+)/gm, "variable", "yarn"), parts = names(/^\s*part\s+(\w+)/gm, "class", "part");
  if (/^\s*(?:yarn|part|let|input|def|pattern|hook|gauge|sizes|note)\b/.test(before) && !/=/.test(before)) return null;
  if (/\bcolor\s+$/.test(lead)) return { from, options: yarns };
  const dot = /^(\w+)\.(\w*)$/.exec(typed);
  if (dot) {
    const at = new RegExp(`^\\s*part\\s+${dot[1]}\\b`, "m").exec(doc);
    if (!at) return null;
    const rest = doc.slice(at.index + at[0].length), body = rest.slice(0, /^\s*(?:part\s|shape:)/m.exec(rest)?.index);
    const rows = [...body.matchAll(/^\s*R(\d+)(?:-R(\d+))?/gm)].flatMap((m) => (m[2] ? [m[1], m[2]] : [m[1]])), labels = [...body.matchAll(/@(\w+)/g)].map((m) => m[1]);
    return { from: from + dot[1].length + 1, options: [...[...new Set(labels)].map((l) => ({ label: l, type: "property", detail: "label", boost: 1 })), ...[...new Set(rows)].map((n) => ({ label: `R${n}`, type: "property", detail: "row" }))] };
  }
  if (typed.includes(".") || typed.includes("@")) return null;
  const inRow = /^\s*R\d[^:]*:/.test(before) || /^\s*def\b/.test(before), after = doc.slice(0, line.from).search(/^\s*shape:/m) >= 0;
  if (inRow) return { from, options: [...names(/^\s*def\s+(\w+)/gm, "function", "group"), ...Object.keys(STITCH_DEFS).filter((k) => k !== "ring" && k !== "cinch").map((k) => ({ label: k, type: "keyword", detail: CONVENTIONS.us.names[k] ?? "" })), ...(/\b(?:on|in)\s+$/.test(lead) ? parts : [])] };
  if (!after) return null;
  // A line of the shape begins with what to do.
  return { from, options: lead.trim() ? [...parts, ...yarns] : CUES };
}

export interface EditorHandle {
  replaceAll(source: string): void;
  edit(change: { from: number; to: number; insert: string }): void;
  reveal(line: number): void;
  undo(): void;
  redo(): void;
  find(): void;
}

interface Props {
  ref: Ref<EditorHandle>;
  initial: string;
  diagnostics: Diagnostic[];
  line: number | undefined;
  onChange(source: string, byHand: boolean): void;
  onLine(line: number): void;
}

export function Editor({ ref, initial, diagnostics, line, onChange, onLine }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(undefined);
  const events = useRef({ onChange, onLine });
  events.current = { onChange, onLine };

  useEffect(() => {
    const v = (view.current = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), history(), search({ top: true }), keymap.of([...searchKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          autocompletion({ override: [complete], icons: false, selectOnOpen: false }), language, syntaxHighlighting(colors), marks, EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": "Pattern source", autocapitalize: "off", autocorrect: "off", spellcheck: "false" }),
          EditorView.updateListener.of((u) => {
            const quiet = u.transactions.some((t) => t.isUserEvent("sync"));
            if (u.docChanged) events.current.onChange(u.state.doc.toString(), !quiet);
            if (u.selectionSet && !quiet && !u.transactions.some((t) => t.isUserEvent("select.link"))) events.current.onLine(u.state.doc.lineAt(u.state.selection.main.head).number);
          }),
        ],
      }),
    }));
    // Lets the automated tests read the whole text.
    (window as unknown as { skeinText?: unknown }).skeinText = () => v.state.doc.toString();
    return () => v.destroy();
    // The editor owns its text after this. Later changes come through the handle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { view.current?.dispatch({ effects: setMarks.of({ diagnostics, line }) }); }, [diagnostics, line]);

  useImperativeHandle(ref, () => ({
    replaceAll(source) {
      const v = view.current!;
      const old = v.state.doc.toString();
      if (old === source) return;
      // Only the part that differs is replaced, which keeps the cursor and the scroll position in place.
      let from = 0, a = old.length, b = source.length;
      while (from < a && from < b && old[from] === source[from]) from++;
      while (a > from && b > from && old[a - 1] === source[b - 1]) { a--; b--; }
      v.dispatch({ changes: { from, to: a, insert: source.slice(from, b) }, userEvent: "sync" });
    },
    edit(change) {
      const v = view.current!;
      v.dispatch({ changes: change, userEvent: "input.pin" });
      v.dispatch({ effects: EditorView.scrollIntoView(Math.min(change.from + change.insert.length, v.state.doc.length)) });
    },
    reveal(n) {
      const v = view.current!;
      if (n < 1 || n > v.state.doc.lines) return;
      const at = v.state.doc.line(n);
      v.dispatch({ selection: { anchor: at.from + /^\s*/.exec(at.text)![0].length }, effects: EditorView.scrollIntoView(at.from, { y: "center" }), userEvent: "select.link" });
    },
    undo() { undo(view.current!); view.current!.focus(); },
    redo() { redo(view.current!); view.current!.focus(); },
    find() { openSearchPanel(view.current!); },
  }), []);

  return <div className="editor" ref={host} />;
}
