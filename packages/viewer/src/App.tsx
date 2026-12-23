import { EXTENSION, TITLE } from "@skein/core";
import { Component, useCallback, useEffect, useState, type ReactNode } from "react";
import { GuideSheet } from "./Guide.js";
import { Home } from "./Home.js";
import { openExample, openPage, openSaved, openText, type Opened, type Page, type Start } from "./initial.js";
import { onFile } from "./install.js";
import { useSettings } from "./store.js";
import { saveFile } from "./share.js";
import { Workspace } from "./Workspace.js";

export function App({ opened: first, syncKey, notice: said }: Start) {
  const [opened, setOpened] = useState(first), [guided, setGuided] = useState<{ id: string; also?: string[] }>(), [notice, setNotice] = useState(said), { terms } = useSettings();
  const open = useCallback((o: Opened) => {
    history.pushState({ id: o.id, from: o.from, tab: o.tab } satisfies Page, "");
    setOpened(o);
  }, []);
  const onGuide = useCallback((id: string, also?: string[]) => setGuided({ id, also }), []);
  const home = useCallback(() => { history.pushState(null, ""); setOpened(undefined); }, []);
  useEffect(() => {
    // A shared link opens on top of the list, so that the way back leads there.
    if (first && !history.state) history.pushState({ id: first.id, tab: first.tab } satisfies Page, "");
    const back = () => { setGuided(undefined); setOpened(openPage(history.state as Page | null)); };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [first]);
  useEffect(() => { if (!syncKey) onFile((text) => { if (/^\s*part\s+\S/m.test(text)) open(openText(text)); else setNotice(`That file is not in the format that ${TITLE} reads.`); }); }, [open, syncKey]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(undefined), 6000); return () => clearTimeout(t); }, [notice]);
  useEffect(() => { if (!opened && !syncKey) document.title = TITLE; }, [opened, syncKey]);
  return (
    <>
      {opened || syncKey ? (
        <Guard key={opened?.id ?? "file"} source={opened?.source} onHome={syncKey ? undefined : home}>
          <Workspace opened={opened} syncKey={syncKey} onHome={home} onGuide={onGuide} onOpen={open} />
        </Guard>
      ) : <Home onSaved={(s) => open(openSaved(s))} onOpen={open} onExample={(k) => open(openExample(k))} onText={(t, edit) => open(openText(t, edit ? "edit" : "overview"))} onGuide={onGuide} />}
      {guided !== undefined && <GuideSheet key={guided.id} id={guided.id} also={guided.also} terms={terms} onOpen={onGuide} onClose={() => setGuided(undefined)} />}
      {notice && <div className="toast" role="alert">{notice}</div>}
    </>
  );
}

/** A mistake in this program must not lock anybody out of their patterns. */
class Guard extends Component<{ source: string | undefined; onHome: (() => void) | undefined; children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  override render() {
    if (!this.state.broken) return this.props.children;
    const { source, onHome } = this.props;
    return (
      <div className="broken">
        <h1>This pattern could not be shown</h1>
        <p>Something in Skein went wrong, and not in what you did. Your patterns are safe.</p>
        <p>{onHome && <button type="button" className="primary" onClick={onHome}>Back to your patterns</button>} {source !== undefined && <button type="button" onClick={() => saveFile(source)}>Save this one as a file ({EXTENSION})</button>}</p>
      </div>
    );
  }
}
