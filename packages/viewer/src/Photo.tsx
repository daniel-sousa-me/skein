import { useCallback, useEffect, useState } from "react";

/** A photo of the original, kept in this browser under the key of the pattern. It is never sent anywhere. */
export function usePhoto(name: string | undefined, onError: (text: string) => void): { url?: string; choose(file: File): Promise<void>; remove(): void } {
  const [photo, setPhoto] = useState<{ name: string; url: string }>();
  const show = useCallback((of: string, blob: Blob | undefined) => setPhoto(blob && { name: of, url: URL.createObjectURL(blob) }), []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  useEffect(() => {
    if (name === undefined) return;
    let gone = false;
    withStore("readonly", (s) => s.get(name)).then((blob) => { if (!gone) show(name, blob instanceof Blob ? blob : undefined); }, () => { if (!gone) show(name, undefined); });
    return () => { gone = true; };
  }, [name, show]);
  return {
    url: photo && photo.name === name ? photo.url : undefined,
    async choose(file) {
      if (name === undefined) return;
      try { (await createImageBitmap(file)).close(); } catch { onError("That file is not a picture this browser can show."); return; }
      show(name, file);
      // Without storage, as in private browsing, the photo stays until the page is closed.
      await withStore("readwrite", (s) => s.put(file, name)).catch(() => {});
    },
    remove() {
      setPhoto(undefined);
      if (name !== undefined) void withStore("readwrite", (s) => s.delete(name)).catch(() => {});
    },
  };
}

function withStore(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  return new Promise((done, failed) => {
    const open = indexedDB.open("skein", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("photos");
    open.onerror = () => failed(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction("photos", mode), request = run(tx.objectStore("photos"));
      tx.oncomplete = () => { db.close(); done(request.result); };
      tx.onabort = tx.onerror = () => { db.close(); failed(tx.error); };
    };
  });
}

/** The photo beside the model. A tap makes it larger. */
export function Photo({ url, onRemove }: { url: string; onRemove(): void }) {
  const [large, setLarge] = useState(false);
  return (
    <figure className="photo" data-large={large || undefined}>
      <button type="button" className="photo-size" aria-expanded={large} aria-label={large ? "Make the photo smaller" : "Make the photo larger"} onClick={() => setLarge(!large)}><img src={url} alt="The original" /></button>
      <button type="button" className="photo-remove" onClick={onRemove}>Remove photo</button>
    </figure>
  );
}
