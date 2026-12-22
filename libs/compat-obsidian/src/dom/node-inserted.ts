interface InsertListener {
  readonly callback: () => unknown;
  readonly once: boolean;
}

const listeners = new Map<HTMLElement, Set<InsertListener>>();
const observers = new WeakMap<Document, MutationObserver>();
const watchedByDocument = new WeakMap<Document, number>();

/**
 * Ruft `callback`, sobald `el` ins Dokument eingehängt wird (`HTMLElement.onNodeInserted` in
 * `obsidian.d.ts`); mit `once` nur beim ersten Mal. Ein gemeinsamer Beobachter je Dokument, der nur
 * läuft, solange jemand wartet. Der Rückgabewert meldet ab.
 */
export function onNodeInserted(el: HTMLElement, callback: () => unknown, once = false): () => void {
  const document = el.ownerDocument;
  const listener: InsertListener = { callback, once };
  const own = listeners.get(el) ?? new Set();
  own.add(listener);
  listeners.set(el, own);
  watch(document, 1);
  return () => {
    if (!own.delete(listener)) return;
    if (own.size === 0) listeners.delete(el);
    watch(document, -1);
  };
}

function watch(document: Document, change: 1 | -1): void {
  const count = (watchedByDocument.get(document) ?? 0) + change;
  watchedByDocument.set(document, count);
  if (count === 0) {
    observers.get(document)?.disconnect();
    observers.delete(document);
    return;
  }
  const Observer = document.defaultView?.MutationObserver;
  if (observers.has(document) || !Observer) return;
  const observer = new Observer((records) => {
    const added = records.flatMap((record) => [...record.addedNodes]);
    if (added.length > 0) announce(document, added);
  });
  observer.observe(document, { childList: true, subtree: true });
  observers.set(document, observer);
}

function announce(document: Document, added: readonly Node[]): void {
  for (const [el, own] of [...listeners]) {
    if (el.ownerDocument !== document || !el.isConnected) continue;
    if (!added.some((node) => node.contains(el))) continue;
    for (const listener of [...own]) {
      if (listener.once) {
        own.delete(listener);
        if (own.size === 0) listeners.delete(el);
        watch(document, -1);
      }
      try {
        listener.callback();
      } catch (error) {
        console.error('Fehler in einem onNodeInserted-Callback:', error);
      }
    }
  }
}
