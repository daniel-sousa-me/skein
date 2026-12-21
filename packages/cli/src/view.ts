import { randomBytes, timingSafeEqual } from "node:crypto";
import { unwatchFile, watchFile } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { createRequire } from "node:module";
import { networkInterfaces } from "node:os";
import { basename, dirname, extname, join, normalize, sep } from "node:path";
import { WebSocket, WebSocketServer } from "ws";

export interface ViewOptions { file?: string; source: string; port: number; host: string }
export interface ViewServer { urls: string[]; closed: Promise<void>; close(): void }

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".png": "image/png",
};

/**
 * Serves the viewer and keeps it in step with a file, both ways.
 *
 * The page can write to the file, so it needs the random key in the printed address. Without
 * that, any web page open in the same browser could connect and overwrite the pattern.
 */
export async function serve(opts: ViewOptions): Promise<ViewServer> {
  const root = join(dirname(createRequire(import.meta.url).resolve("@skein/viewer/package.json")), "dist");
  try { await readFile(join(root, "index.html")); }
  catch { throw new Error("The viewer has not been built. Run `pnpm build` first."); }
  const key = randomBytes(12).toString("base64url");
  let current = opts.source;

  const http = createServer((req, res) => {
    const deny = (status: number, text: string) => { res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(text); };
    if (req.method !== "GET" && req.method !== "HEAD") return deny(405, "Method not allowed");
    let path: string;
    try { path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)); } catch { return deny(400, "Bad request"); }
    const file = join(root, path === sep ? "index.html" : path);
    if (!file.startsWith(root + sep)) return deny(404, "Not found");
    readFile(file).then((body) => {
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-cache", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" });
      res.end(req.method === "HEAD" ? undefined : body);
    }, () => deny(404, "Not found"));
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4 << 20 });
  const state = (extra: object = {}) => JSON.stringify({ type: "source", name: opts.file ? basename(opts.file) : "stdin", source: current, ...extra });
  const broadcast = (except?: WebSocket) => { for (const c of sockets.clients) if (c !== except && c.readyState === WebSocket.OPEN) c.send(state()); };

  http.on("upgrade", (req, socket, head) => {
    if (!allowed(req, key)) { socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); return; }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      ws.on("error", () => ws.terminate());
      ws.on("message", (raw) => void save(ws, String(raw)));
      ws.send(state());
    });
  });

  let queue: Promise<void> = Promise.resolve();
  function save(ws: WebSocket, raw: string): Promise<void> {
    return (queue = queue.then(async () => {
      let m: { type?: unknown; source?: unknown; base?: unknown };
      try { m = JSON.parse(raw); } catch { return; }
      if (m.type !== "save" || typeof m.source !== "string") return;
      await refresh();
      // The file changed while this edit was on its way. The file wins, and the viewer keeps the edit in its undo history.
      if (m.base !== current && m.source !== current) { ws.send(state({ conflict: true })); return; }
      try {
        if (opts.file && m.source !== current) await writeFile(opts.file, m.source);
        current = m.source;
        ws.send(JSON.stringify({ type: "saved", source: current }));
        broadcast(ws);
      } catch (e) { ws.send(JSON.stringify({ type: "error", message: `Could not save: ${(e as Error).message}` })); }
    }));
  }

  /** Picks up what is on disk. A missing file, as in the middle of a replace, is ignored. */
  async function refresh(): Promise<void> {
    if (!opts.file) return;
    let text: string;
    try { text = await readFile(opts.file, "utf8"); } catch { return; }
    if (text !== current) { current = text; broadcast(); }
  }
  // Polling also works on network drives, and with editors that replace the file.
  if (opts.file) watchFile(opts.file, { interval: 200 }, () => void (queue = queue.then(refresh)));

  await listen(http, opts.port, opts.host);
  const address = http.address();
  const port = typeof address === "object" && address ? address.port : opts.port;
  const closed = new Promise<void>((done) => http.once("close", done));
  const close = () => {
    if (opts.file) unwatchFile(opts.file);
    for (const c of sockets.clients) c.terminate();
    http.close(); http.closeAllConnections();
  };
  process.once("SIGINT", close); process.once("SIGTERM", close);
  return { urls: hosts(opts.host).map((h) => `http://${h}:${port}/?key=${key}`), closed, close };
}

function allowed(req: IncomingMessage, key: string): boolean {
  try {
    const url = new URL(req.url ?? "", "http://x");
    if (url.pathname !== "/sync") return false;
    const origin = req.headers.origin;
    if (origin !== undefined && new URL(origin).host !== req.headers.host) return false;
    const given = Buffer.from(url.searchParams.get("key") ?? ""), wanted = Buffer.from(key);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  } catch { return false; }
}

function listen(http: ReturnType<typeof createServer>, port: number, host: string): Promise<void> {
  return new Promise((done, failed) => {
    http.once("error", (e: NodeJS.ErrnoException) => failed(new Error(e.code === "EADDRINUSE" ? `Port ${port} is in use. Choose another with --port, or 0 for any free one.` : e.message)));
    http.listen(port, host, done);
  });
}

function hosts(host: string): string[] {
  if (host !== "0.0.0.0" && host !== "::") return [host.includes(":") ? `[${host}]` : host];
  const lan = Object.values(networkInterfaces()).flatMap((list) => list ?? []).filter((i) => i.family === "IPv4" && !i.internal).map((i) => i.address);
  return ["127.0.0.1", ...lan];
}
