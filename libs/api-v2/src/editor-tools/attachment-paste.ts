import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { avoidReservedName, type MetadataCache, type Vault, type VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import type { MarkdownView } from '../editor/markdown-view';
import { ownBlock } from '../editor/own-block';
import { isMediaExtension } from '../markdown/media-types';
import { attachmentFolder, availableAttachmentPath } from './attachment-folder';
import { focusedCell, insertInCell } from './edit-cell';

export interface AttachmentPasteOptions {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  /** Eingestellter Ordner, siehe `attachmentFolderSetting`. */
  readonly folder: () => string;
  /** Eine Datei ließ sich nicht ablegen. */
  readonly onError: (name: string, error: unknown) => void;
  /** Der Anhang liegt im Vault, aber die Notiz ist inzwischen zu. */
  readonly onDetached: (file: VaultFile) => void;
  /** Austauschbar für Tests. */
  readonly now?: () => Date;
}

/** In Namen auf einem der Systeme nicht erlaubt oder in Links nicht möglich. */
const FORBIDDEN = /[\\/:*?"<>|#^[\]]/g;

/** Endung für Bilder aus der Zwischenablage, deren Datei keinen brauchbaren Namen hat. */
const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
};

function splitName(file: File): { readonly base: string; readonly suffix: string } {
  const name = file.name.normalize('NFC');
  const dot = name.lastIndexOf('.');
  const suffix = dot > 0 ? name.slice(dot) : (EXTENSIONS[file.type] ?? '');
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .replace(FORBIDDEN, '-')
    // Mit einem Punkt am Anfang bliebe die Datei im Vault unsichtbar.
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return { base: avoidReservedName(base), suffix };
}

/** Bilder, Audio, Video und PDF bettet Mycel ein; andere Dateien bleiben dem Editor. */
function isEmbeddable(file: File): boolean {
  const extension = splitName(file).suffix.slice(1);
  return isMediaExtension(extension) || extension.toLowerCase() === 'pdf';
}

function embeddable(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter(isEmbeddable);
}

function timestamp(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
  return `${day} ${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

const attachers = new WeakMap<EditorView, (files: readonly File[]) => void>();

/** Für die Dateiauswahl: alles, was Mycel einbettet. */
export const EMBEDDABLE_FILES = 'image/*,audio/*,video/*,.pdf';

/**
 * Legt ausgewählte Dateien im Vault ab und bettet sie am Cursor ein, auch in der Tabellenzelle, in
 * der man gerade schreibt. Braucht {@link attachmentPaste} im Editor.
 */
export function attachFiles(view: EditorView, files: readonly File[]): void {
  attachers.get(view)?.(files);
}

/** Ob die Stelle weder in einer Liste noch in einem Zitat liegt. */
function isTopLevel(state: EditorState, pos: number): boolean {
  let node = syntaxTree(state).resolveInner(pos, -1);
  while (node.parent?.parent) node = node.parent;
  return !/^(?:Blockquote|BulletList|OrderedList)$/.test(node.name);
}

/** Eine Stelle im Text, die mitwandert, während die Dateien noch in den Vault kommen. */
interface Place {
  from: number;
  to: number;
}

/**
 * Bilder und andere Medien aus der Zwischenablage oder aus dem Dateimanager in die Notiz: Mycel
 * legt sie im Vault ab und bettet sie ein. Beide Handler laufen nach denen der Plugins.
 */
export function attachmentPaste(note: MarkdownView, options: AttachmentPasteOptions): Extension {
  const places = new Set<Place>();
  const follow = ViewPlugin.define(() => ({
    update({ changes, docChanged }: ViewUpdate) {
      if (!docChanged) return;
      for (const place of places) {
        place.from = changes.mapPos(place.from, 1);
        place.to = Math.max(place.from, changes.mapPos(place.to, -1));
      }
    },
  }));

  /** Legt die Dateien im Vault ab; liefert, was davon angekommen ist. */
  const store = async (
    files: readonly File[],
    target: VaultFile,
    isPasted: boolean,
  ): Promise<VaultFile[]> => {
    const { vault, onError } = options;
    const added: VaultFile[] = [];
    for (const file of files) {
      try {
        const data = await file.arrayBuffer();
        const { base, suffix } = splitName(file);
        // Chromium nennt jedes Bild aus der Zwischenablage „image.png“.
        const isNameless = base === '' || (isPasted && base === 'image');
        const name = isNameless
          ? t('editor.pastedName', { time: timestamp((options.now ?? (() => new Date()))()) })
          : base;
        const folder = attachmentFolder(options.folder(), target.path);
        added.push(
          await vault.createBinary(availableAttachmentPath(vault, folder, name, suffix), data),
        );
      } catch (error) {
        onError(file.name, error);
      }
    }
    return added;
  };

  const embeds = (files: readonly VaultFile[], target: VaultFile): string =>
    files
      .map((file) => `![[${options.metadataCache.fileToLinktext(file, target.path, false)}]]`)
      .join('\n');

  const insert = async (
    view: EditorView,
    files: readonly File[],
    range: { readonly from: number; readonly to: number },
    { isPasted = false, ownLine = false }: { isPasted?: boolean; ownLine?: boolean } = {},
  ): Promise<void> => {
    const target = note.file;
    if (!target) return;
    const place: Place = { from: range.from, to: range.to };
    places.add(place);
    const added = await store(files, target, isPasted);
    places.delete(place);
    if (added.length === 0) return;
    if (note.file !== target || !view.dom.isConnected) {
      added.forEach(options.onDetached);
      return;
    }
    const text = embeds(added, target);
    // Mitten im Text zeigte die Live Preview nur den Quelltext statt des Bilds.
    const block =
      ownLine && isTopLevel(view.state, place.to) ? ownBlock(view.state.doc, place.to, text) : null;
    const { from, to } = block ? { from: block.from, to: block.from } : place;
    const insert = block?.insert ?? text;
    view.dispatch({
      changes: { from, to, insert },
      // Hinter dem Umbruch nach dem Bild, sonst stünde dessen Quelltext mit da.
      selection: { anchor: from + insert.indexOf(text) + text.length + (block ? 1 : 0) },
      userEvent: 'input.paste',
      scrollIntoView: true,
    });
  };

  const insertIntoCell = async (
    input: HTMLTextAreaElement,
    files: readonly File[],
    isPasted: boolean,
  ): Promise<void> => {
    const target = note.file;
    if (!target) return;
    const added = await store(files, target, isPasted);
    if (added.length === 0) return;
    if (note.file !== target || !input.isConnected) added.forEach(options.onDetached);
    else insertInCell(input, embeds(added, target));
  };

  /**
   * Zellen einer Tabelle sind eigene Felder; der Editor bekommt deren Ereignisse nicht. Deshalb am
   * Rahmen des Editors, und bevor sie bei der Zelle ankommen.
   */
  const cells = ViewPlugin.define((view) => {
    const inputAt = (event: Event): HTMLTextAreaElement | null => {
      const cell = (event.target as Element | null)?.closest?.('.table-cell');
      const input = cell?.querySelector<HTMLTextAreaElement>('.table-cell-input');
      return input && !input.readOnly ? input : null;
    };
    const take = (event: ClipboardEvent | DragEvent, data: DataTransfer | null): void => {
      const input = inputAt(event);
      const files = input && note.file ? embeddable(data) : [];
      const isPasted = event.type === 'paste';
      if (!input || files.length === 0 || (isPasted && data?.getData('text/plain'))) return;
      event.preventDefault();
      event.stopPropagation();
      void insertIntoCell(input, files, isPasted);
    };
    const paste = (event: ClipboardEvent) => take(event, event.clipboardData);
    const drop = (event: DragEvent) => take(event, event.dataTransfer);
    const dragover = (event: DragEvent) => {
      // Ohne das nimmt die Zelle nichts an; sie ist nur zum Schreiben ein Textfeld.
      if (event.dataTransfer?.types.includes('Files') && inputAt(event)) event.preventDefault();
    };
    view.dom.addEventListener('paste', paste, true);
    view.dom.addEventListener('drop', drop, true);
    view.dom.addEventListener('dragover', dragover, true);
    return {
      destroy: () => {
        view.dom.removeEventListener('paste', paste, true);
        view.dom.removeEventListener('drop', drop, true);
        view.dom.removeEventListener('dragover', dragover, true);
      },
    };
  });

  /** Ausgewählte Dateien kommen in eine eigene Zeile, statt markierten Text zu ersetzen. */
  const chosen = ViewPlugin.define((view) => {
    attachers.set(view, (all) => {
      const files = all.filter(isEmbeddable);
      if (files.length === 0) return;
      const cell = focusedCell(view);
      if (cell) {
        cell.setSelectionRange(cell.selectionEnd, cell.selectionEnd);
        void insertIntoCell(cell, files, false);
        return;
      }
      const { to } = view.state.selection.main;
      void insert(view, files, { from: to, to }, { ownLine: true });
    });
    return {};
  });

  return [
    follow,
    cells,
    chosen,
    EditorView.domEventHandlers({
      paste(event, view) {
        const data = event.clipboardData;
        const files = embeddable(data);
        // Aus Word oder Excel kommt neben dem Text ein Bild davon; gemeint ist der Text.
        if (files.length === 0 || !note.file || data?.getData('text/plain')) return false;
        event.preventDefault();
        void insert(view, files, view.state.selection.main, { isPasted: true });
        return true;
      },
      drop(event, view) {
        const files = embeddable(event.dataTransfer);
        if (files.length === 0 || !note.file) return false;
        event.preventDefault();
        const pos =
          view.posAtCoords({ x: event.clientX, y: event.clientY }) ??
          view.state.selection.main.head;
        view.focus();
        void insert(view, files, { from: pos, to: pos });
        return true;
      },
    }),
  ];
}
