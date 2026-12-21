export interface SyncEvents {
  /** The file on disk has changed, or an edit lost against a change on disk. */
  onSource(source: string, name: string, conflict: boolean): void;
  onStatus(status: SyncStatus): void;
}
export type SyncStatus = "connecting" | "saved" | "saving" | "offline" | { error: string };

/** The connection to `skein view`. The file on disk is the source, and changes go both ways. */
export class Sync {
  private ws: WebSocket | undefined;
  private base = "";
  private pending: string | undefined;
  /** The text being saved, until the server confirms it. */
  private inFlight: string | undefined;
  private timer = 0;
  private closed = false;

  constructor(private readonly key: string, private readonly events: SyncEvents) { this.connect(); }

  private connect(): void {
    this.events.onStatus("connecting");
    const ws = (this.ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/sync?key=${encodeURIComponent(this.key)}`));
    let greeted = false;
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as { type: string; source: string; name: string; conflict?: boolean; message?: string };
      if (m.type === "error") { this.inFlight = undefined; this.events.onStatus({ error: m.message ?? "Could not save." }); return; }
      if (m.type === "saved") {
        this.base = m.source; this.inFlight = undefined;
        this.events.onStatus("saved"); this.flush();
        return;
      }
      this.inFlight = undefined;
      const unsaved = this.pending;
      const keep = !greeted && unsaved !== undefined && m.source === this.base;   // reconnected, and nothing changed meanwhile
      greeted = true;
      this.base = m.source;
      if (keep) { this.flush(); return; }
      this.pending = undefined;
      this.events.onSource(m.source.replace(/\r\n/g, "\n"), m.name, m.conflict === true || unsaved !== undefined);
      this.events.onStatus("saved");
    };
    ws.onclose = () => {
      this.pending ??= this.inFlight; this.inFlight = undefined;
      if (this.closed) return;
      this.events.onStatus("offline");
      setTimeout(() => { if (!this.closed) this.connect(); }, 1500);
    };
  }

  /** Saves after a short pause in typing. */
  edit(source: string): void {
    // A file with Windows line ends keeps them.
    const text = this.base.includes("\r\n") ? source.replace(/\n/g, "\r\n") : source;
    this.pending = text;
    if (this.ws?.readyState === WebSocket.OPEN) this.events.onStatus("saving");
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), 350);
  }

  private flush(): void {
    if (this.pending === undefined || this.inFlight !== undefined || this.ws?.readyState !== WebSocket.OPEN) return;
    if (this.pending === this.base) { this.pending = undefined; this.events.onStatus("saved"); return; }
    this.ws.send(JSON.stringify({ type: "save", source: this.pending, base: this.base }));
    this.inFlight = this.pending; this.pending = undefined;
  }

  dispose(): void { this.closed = true; clearTimeout(this.timer); this.ws?.close(); }
}
