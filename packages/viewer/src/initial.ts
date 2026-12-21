import { EXAMPLES } from "@skein/core";
import { readShared } from "./share.js";

const DRAFT = "skein.draft";
export interface Start { source: string; syncKey?: string; notice?: string }

/** A shared link comes first, then the draft from last time, then an example. */
export async function openInitial(): Promise<Start> {
  const syncKey = new URLSearchParams(location.search).get("key") ?? undefined;
  if (syncKey) return { source: "", syncKey };
  let notice: string | undefined;
  if (location.hash.startsWith("#p=")) {
    try {
      const source = await readShared(location.hash);
      // Afterwards the address would no longer match what is on screen.
      history.replaceState(null, "", location.pathname + location.search);
      if (source !== undefined) return { source };
    } catch { /* told below */ }
    notice = "The shared link is damaged, so the pattern in it could not be opened.";
  }
  return { source: readDraft() ?? EXAMPLES.bear, notice };
}

export function readDraft(): string | undefined {
  try { return localStorage.getItem(DRAFT) || undefined; } catch { return undefined; }
}
export function writeDraft(source: string): void {
  try { localStorage.setItem(DRAFT, source); } catch { /* private browsing, or full */ }
}
