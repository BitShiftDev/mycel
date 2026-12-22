import type { SearchMatches, SearchResult } from '@mycel/core';

/**
 * Hängt `text` an `el` an und hebt die Treffer als `span.suggestion-highlight` hervor, wie es
 * `renderMatches` in `obsidian.d.ts` beschreibt. `offset` wird zu jeder Trefferposition addiert,
 * etwa wenn die Suche über einem längeren Text lief als dem angezeigten.
 */
export function renderMatches(
  el: HTMLElement | DocumentFragment,
  text: string,
  matches: SearchMatches | null,
  offset = 0,
): void {
  const document = el.ownerDocument;
  if (!document) return;
  let cursor = 0;
  const ranges = [...(matches ?? [])]
    .map(([start, end]): [number, number] => [start + offset, end + offset])
    .sort((a, b) => a[0] - b[0]);
  for (const [rawStart, rawEnd] of ranges) {
    const start = Math.max(cursor, Math.min(rawStart, text.length));
    const end = Math.max(start, Math.min(rawEnd, text.length));
    if (end <= start) continue;
    if (start > cursor) el.append(document.createTextNode(text.slice(cursor, start)));
    const highlightEl = document.createElement('span');
    highlightEl.className = 'suggestion-highlight';
    highlightEl.textContent = text.slice(start, end);
    el.append(highlightEl);
    cursor = end;
  }
  if (cursor < text.length) el.append(document.createTextNode(text.slice(cursor)));
}

/**
 * {@link renderMatches} mit den Treffern eines Suchergebnisses. Ohne Ergebnis bleibt der Text ohne
 * Hervorhebung; Quick Switcher++ übergibt `null`, solange niemand sucht.
 */
export function renderResults(
  el: HTMLElement,
  text: string,
  result: SearchResult | null,
  offset = 0,
): void {
  renderMatches(el, text, result?.matches ?? null, offset);
}
