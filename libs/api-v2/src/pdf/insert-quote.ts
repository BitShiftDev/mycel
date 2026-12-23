import { getFrontMatterInfo } from '@mycel/markdown';
import type { MetadataCache, Vault, VaultFile } from '@mycel/core';
import { MarkdownView } from '../editor/markdown-view';
import { VaultChanges } from '../editor/vault-changes';
import { showNotice } from '../notice/notice';
import type { Workspace } from '../workspace/workspace';
import type { PdfQuote } from './pdf-quote';
import { pdfPageLink } from './pdf-subpath';

export interface QuoteTarget {
  readonly workspace: Workspace;
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  /** Das PDF, aus dem das Zitat kommt. */
  readonly file: VaultFile;
  readonly document: Document;
}

/** Zitat als Blockzitat mit einem Link, der zur Stelle im PDF zurückführt. */
export function quoteMarkdown(quote: PdfQuote, linktext: string, name: string): string {
  // Am Anfang einer Zeile machte etwa `#` oder `1.` aus dem Zitat eine Überschrift oder Liste.
  const text = quote.text.replace(/^[#>+*-]/, '\\$&').replace(/^(\d+)([.)])/, '$1\\$2');
  const link = pdfPageLink(linktext, quote.page, {
    range: quote.range,
    alias: `${name.replace(/[[\]|]/g, ' ')}, S. ${quote.page}`,
  });
  return `> ${text}\n> ${link}`;
}

/**
 * Setzt einen Block hinter die Zeile von `offset`, mit Leerzeilen drumherum; ohne `offset` ans
 * Ende. `end` ist die Stelle hinter dem Block, damit das nächste Zitat darunter landet.
 */
export function insertBlock(
  text: string,
  block: string,
  offset: number | null,
): { readonly text: string; readonly end: number } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lineEnd = offset === null ? -1 : text.indexOf('\n', offset);
  const position = lineEnd < 0 ? text.length : lineEnd;
  const before = text.slice(0, position).replace(/\s+$/, '');
  const after = text.slice(position).replace(/^\s+/, '');
  const head = (before === '' ? '' : before + eol + eol) + block.replaceAll('\n', eol);
  return { text: after === '' ? head + eol : head + eol + eol + after, end: head.length };
}

function sharedFolders(a: string, b: string): number {
  const [left, right] = [a.split('/').slice(0, -1), b.split('/').slice(0, -1)];
  const different = left.findIndex((part, index) => part !== right[index]);
  return different < 0 ? left.length : different;
}

/** Die Notiz neben dem PDF; sind mehrere zu sehen, die aus demselben Fach. */
function noteBeside({ workspace, file }: QuoteTarget): MarkdownView | null {
  const views = workspace
    .openLeaves()
    .flatMap(({ view }) => (view instanceof MarkdownView && view.file ? [view] : []));
  const isVisible = (view: MarkdownView) => view.containerEl.getClientRects().length > 0;
  const [best] = views
    .filter(isVisible)
    .sort(
      (a, b) => sharedFolders(b.file!.path, file.path) - sharedFolders(a.file!.path, file.path),
    );
  return best ?? null;
}

/**
 * Zitiert eine Stelle in der Notiz, die neben dem PDF zu sehen ist: hinter der Zeile mit dem
 * Cursor, sonst am Ende. Ohne Notiz landet das Zitat in der Zwischenablage.
 */
export async function insertQuote(quote: PdfQuote, target: QuoteTarget): Promise<void> {
  const { workspace, vault, metadataCache, file, document } = target;
  const view = noteBeside(target);
  const note = view?.file ?? null;
  const linktext = metadataCache.fileToLinktext(file, note?.path ?? '', false);
  const block = quoteMarkdown(quote, linktext, file.basename);
  if (!view || !note) {
    await document.defaultView?.navigator.clipboard.writeText(`${block}\n`);
    showNotice(
      document,
      'Zitat kopiert. Öffne eine Notiz neben dem PDF, dann landet es gleich dort.',
    );
    return;
  }
  const text = view.getViewData();
  const cursor = view.editorView.state.selection.main.head;
  const { contentStart } = getFrontMatterInfo(text);
  // Steht der Cursor noch ganz oben, hat ihn niemand gesetzt.
  const isPlaced = view.getMode() === 'source' && cursor > contentStart;
  const result = insertBlock(text, block, isPlaced ? cursor : null);
  const changes = new VaultChanges(vault, workspace);
  await changes.modify(note, result.text);
  const { state } = view.editorView;
  view.editorView.dispatch({
    selection: { anchor: Math.min(result.end, state.doc.length) },
    scrollIntoView: true,
  });
  showNotice(document, `In „${note.basename}“ zitiert.`, {
    duration: 8000,
    action: {
      label: 'Rückgängig',
      run: () =>
        void changes.undo().catch((error: unknown) => {
          console.error('Zitat ließ sich nicht zurücknehmen:', error);
          showNotice(document, 'Rückgängig ist gescheitert.');
        }),
    },
  });
}
