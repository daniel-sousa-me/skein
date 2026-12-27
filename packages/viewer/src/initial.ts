import { EXAMPLES } from "@skein/core";
import { readShared } from "./share.js";
import { keep, library, newId, openLibrary, type Saved } from "./store.js";

/** A pattern to open. `id` is where the browser keeps it, if it does. */
export interface Opened { id: string; source: string; from?: string; /** The pattern before any change. */ original?: string | undefined; mine?: boolean | undefined; kept: boolean; tab: Tab; /** It was added just now, so what it leaves open is asked first. */ fresh?: boolean }
export function openSaved(s: Saved, tab: Tab = "overview"): Opened { return { id: s.id, source: s.source, from: s.from, original: s.original ?? (s.from === undefined ? undefined : EXAMPLES[s.from]), mine: s.mine, kept: true, tab }; }
export type Tab = "overview" | "make" | "read" | "edit";
export interface Start { opened?: Opened; syncKey?: string; notice?: string }

/** What the browser's history keeps for each page, to come back to it. */
export interface Page { id: string; from?: string; tab: Tab }

export function openPage(page: Page | null | undefined): Opened | undefined {
  if (!page?.id) return undefined;
  const saved = library().find((s) => s.id === page.id);
  if (saved) return openSaved(saved, page.tab);
  return page.from !== undefined && EXAMPLES[page.from] ? { id: page.id, source: EXAMPLES[page.from], from: page.from, original: EXAMPLES[page.from], kept: false, tab: page.tab } : undefined;
}
/** An example, or what somebody has made of it. */
export function openExample(key: string): Opened {
  const saved = library().find((s) => s.from === key);
  return saved ? openSaved(saved) : { id: newId(EXAMPLES[key]), source: EXAMPLES[key], from: key, original: EXAMPLES[key], kept: false, tab: "overview", fresh: true };
}
/** The same pattern once more, from its first stitch, with its own progress, notes and photo. */
export function openAnother(s: Saved): Opened {
  const id = newId(s.source);
  keep(id, { source: s.source, from: s.from, original: s.original, mine: s.mine, picture: s.picture, of: s.of ?? s.id, opened: Date.now() });
  return { ...openSaved(library().find((o) => o.id === id)!), fresh: true };
}
/** A newer file takes the place of a pattern. Progress, notes and photos stay, as they are kept by step. */
export function replaceWith(ids: string[], source: string): void { for (const id of ids) keep(id, { source, original: source }); }
export function openText(source: string, tab: Tab = "overview"): Opened {
  const same = library().find((s) => s.source.trim() === source.trim()), id = same?.id ?? newId(source);
  keep(id, { source, opened: Date.now(), ...(same ? {} : { original: source }) });
  return { id, source, original: same?.original ?? source, kept: true, tab, fresh: !same };
}

/** A shared link comes first, then the page that was open, and then the list of patterns. */
export async function openInitial(): Promise<Start> {
  const syncKey = new URLSearchParams(location.search).get("key") ?? undefined;
  if (syncKey) return { syncKey };
  await openLibrary();
  if (location.hash.startsWith("#p=")) {
    try {
      const source = await readShared(location.hash);
      // Afterwards the address would no longer match what is on screen.
      history.replaceState(null, "", location.pathname + location.search);
      if (source !== undefined) return { opened: openText(source) };
    } catch { /* told below */ }
    return { notice: "The shared link is damaged, so the pattern in it could not be opened." };
  }
  return { opened: openPage(history.state as Page | null) };
}
