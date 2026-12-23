import { useSyncExternalStore } from "react";

/** What a browser hands over when the app can be installed. Not every browser does: some only have it in their own menu. */
interface Offer extends Event { prompt(): Promise<unknown> }
let offer: Offer | undefined;
const listeners = new Set<() => void>(), tell = () => { for (const l of listeners) l(); };
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e as Offer; tell(); });
addEventListener("appinstalled", () => { offer = undefined; tell(); });

/** Asks the browser to install the app, where it offered that. */
export function useInstall(): (() => void) | undefined {
  const o = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => offer);
  return o && (() => { void o.prompt().finally(() => { offer = undefined; tell(); }); });
}

/** Keeps the files of the app, so that it opens without a connection. Not while a file on a computer is being followed. */
export function keepOffline(): void {
  if (import.meta.env.PROD && "serviceWorker" in navigator && !new URLSearchParams(location.search).has("key")) void navigator.serviceWorker.register("./sw.js").catch(() => {});
}

/** A pattern file that was opened with the installed app. */
export function onFile(open: (text: string) => void): void {
  const queue = (window as { launchQueue?: { setConsumer(run: (p: { files: { getFile(): Promise<File> }[] }) => void): void } }).launchQueue;
  queue?.setConsumer((p) => { void p.files[0]?.getFile().then((f) => f.text()).then((t) => open(t.replace(/\r\n?/g, "\n")), () => {}); });
}
