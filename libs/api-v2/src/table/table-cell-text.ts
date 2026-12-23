import { MarkdownDocument } from '@mycel/markdown';

/** Zelleninhalt als Markdown darstellen, soweit es Fließtext ist; sonst als reiner Text. */
export function renderCell(target: HTMLElement, text: string): void {
  target.replaceChildren();
  if (text === '') return;
  const parsed = MarkdownDocument.parse(text);
  const section = parsed.sections[0];
  if (parsed.sections.length === 1 && section?.type === 'paragraph') {
    const paragraph = parsed.render(section, {
      document: target.ownerDocument,
      docId: 'table-cell',
    }).firstElementChild;
    if (paragraph?.tagName === 'P') {
      target.append(...Array.from(paragraph.childNodes));
      return;
    }
  }
  target.textContent = text;
}

/**
 * Der sichtbare Text einer Zelle ohne Markdown-Zeichen, zum Sortieren und für die
 * Tabellenkalkulation. Hat sie keinen, etwa bei einem Bild, bleibt der Quelltext.
 */
export function visibleText(document: Document, text: string): string {
  const el = document.createElement('div');
  renderCell(el, text);
  for (const br of el.querySelectorAll('br')) br.replaceWith(' ');
  return el.textContent.trim() || text;
}
