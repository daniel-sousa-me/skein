import { EXTENSION } from "@skein/core";
import { nameOf } from "./store.js";

/** The source travels in the fragment, which browsers never send to the server. */
export async function shareUrl(source: string): Promise<string> {
  const url = new URL(location.href);
  url.search = "";
  url.hash = `p=${toBase64(await pipe(new TextEncoder().encode(source), new CompressionStream("deflate-raw")))}`;
  return url.href;
}

export async function readShared(hash: string): Promise<string | undefined> {
  const m = /^#p=([\w-]+)$/.exec(hash);
  if (!m) return undefined;
  const bytes = Uint8Array.from(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(await pipe(bytes, new DecompressionStream("deflate-raw"), 1 << 20));
}

/** `limit` guards against a short link that unpacks into something enormous. */
async function pipe(data: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const reader = (new Blob([data]).stream().pipeThrough(through) as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new Error("The shared pattern is too large."); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Hands the pattern over as a file. */
export function saveFile(source: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([source], { type: "text/plain" }));
  a.download = `${nameOf(source).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "pattern"}${EXTENSION}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
