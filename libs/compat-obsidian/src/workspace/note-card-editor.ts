import { Annotation, Transaction, type Extension } from '@codemirror/state';
import { keymap, type ViewUpdate } from '@codemirror/view';
import { describeError, mergeText, normalizeLineEndings, textChanges } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import type { App } from '../api/app';
import { MarkdownRenderer } from '../api/markdown';
import { createChild } from '../dom/create-element';
import type { Editor } from '../editor/editor';
import type { MarkdownFileInfo } from '../editor/editor-fields';
import { EmbeddedMarkdownEditor } from '../editor/embedded-editor';
import { Notice } from '../ui/notice';
import type { TFile } from '../vault/files';
import { reconcileFile } from '../vault/vault';
import {
  editableNote,
  excerptOf,
  followNote,
  joinNote,
  type EditableNote,
  type JoinedNote,
} from './note-excerpt';

/** Wartezeit nach der letzten Eingabe, bis gespeichert wird; wie im Editor einer Notiz. */
export const CARD_SAVE_DELAY_MS = 2000;

/** So lange steht der Hinweis, dass etwas nicht gespeichert ist. */
const SAVE_ERROR_NOTICE_MS = 15_000;

/** Kennzeichnet Änderungen, die schon in der Datei stehen. */
const fromDisk = Annotation.define<boolean>();

/** Offene Editoren, damit ihr Text vor dem Beenden und vor dem Sync in die Datei kommt. */
const openEditors = new Set<NoteCardEditor>();

/** Speichert, was auf Karten innerhalb von `containerEl` noch offen ist. */
export async function saveNoteCardsIn(containerEl: HTMLElement): Promise<void> {
  const inside = [...openEditors].filter((editor) => containerEl.contains(editor.containerEl));
  await Promise.all(inside.map((editor) => editor.save()));
}

class CardEditor extends EmbeddedMarkdownEditor {
  declare readonly owner: NoteCardEditor;

  override buildLocalExtensions(): Extension[] {
    return [
      keymap.of([
        { key: 'Mod-s', run: () => (void this.owner.save(), true), preventDefault: true },
      ]),
      ...super.buildLocalExtensions(),
    ];
  }

  override onUpdate(update: ViewUpdate, changed: boolean): void {
    super.onUpdate(update, changed);
    const typed = update.transactions.some(
      (transaction) => transaction.docChanged && !transaction.annotation(fromDisk),
    );
    if (typed) this.owner.requestSave();
  }
}

/**
 * Bearbeitet eine Notiz oder einen Abschnitt davon auf einer Karte. Der Editor kennt nur den
 * gezeigten Teil; gespeichert wird immer die ganze Datei, zusammengeführt mit dem, was inzwischen
 * darin steht. Excalidraw legt so Text hinter eine Zeichnung, und dieselbe Datei enthält auch die
 * Zeichnung selbst.
 */
export class NoteCardEditor implements MarkdownFileInfo {
  readonly app: App;
  readonly file: TFile;
  readonly containerEl: HTMLElement;
  hoverPopover: unknown = null;
  readonly #editMode: CardEditor;
  #before: string;
  #after: string;
  /** Text der ganzen Datei, der nach bestem Wissen auf der Festplatte steht. */
  #saved: string;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #queue: Promise<unknown> = Promise.resolve();
  #writes = 0;
  #notice: Notice | null = null;

  private constructor(
    app: App,
    file: TFile,
    containerEl: HTMLElement,
    data: string,
    note: EditableNote,
  ) {
    this.app = app;
    this.file = file;
    this.containerEl = containerEl;
    this.#saved = data;
    this.#before = note.before;
    this.#after = note.after;
    this.#editMode = new CardEditor(app, containerEl, this);
    this.#editMode.load();
    // Der Text kommt aus der Datei; ihn einzusetzen ist keine Eingabe.
    this.#editMode.set(note.text, true);
    // Weiterschreiben beginnt am Ende, wie auf Textkarten; dorthin gescrollt wird erst dabei.
    this.#editMode.cm.dispatch({ selection: { anchor: note.text.length } });
    openEditors.add(this);
  }

  /** Öffnet den Editor in `containerEl`; `null`, wenn die Notiz den Abschnitt nicht enthält. */
  static open(
    app: App,
    containerEl: HTMLElement,
    file: TFile,
    subpath: string,
    data: string,
  ): NoteCardEditor | null {
    const text = normalizeLineEndings(data);
    const note = editableNote(text, subpath);
    if (!note) return null;
    containerEl.replaceChildren();
    const { heading } = excerptOf(text, subpath);
    const headingEl = heading
      ? createChild(containerEl, 'div', 'mycel-card-heading markdown-rendered')
      : null;
    const editor = new NoteCardEditor(app, file, containerEl, text, note);
    if (headingEl) {
      // Bleibt über dem Text stehen, damit beim Bearbeiten nichts springt. Ohne Pfad: Excalidraw
      // ersetzt gerenderten Text aus einer Zeichnung sonst durch deren Bild.
      MarkdownRenderer.render(app, heading, headingEl, '', editor.#editMode).catch(
        (error: unknown) => console.error('Überschrift ließ sich nicht darstellen:', error),
      );
    }
    return editor;
  }

  get editor(): Editor {
    return this.#editMode.editor;
  }

  /** Text der ganzen Datei, wie er zuletzt gespeichert wurde. */
  get savedData(): string {
    return this.#saved;
  }

  focus(): void {
    this.#editMode.focus();
  }

  requestSave(): void {
    this.#cancel();
    this.#timer = setTimeout(() => void this.save(), CARD_SAVE_DELAY_MS);
  }

  /** Speichert jetzt; `false`, wenn es nicht geklappt hat. Den Fehler sieht der Nutzer. */
  save(): Promise<boolean> {
    this.#cancel();
    return this.#enqueue(async () => this.#join().data === this.#saved || (await this.#write()));
  }

  /** Die Datei hat sich geändert: übernimmt, was andere darin geschrieben haben. */
  follow(): void {
    if (this.#writes > 0) return;
    void this.#enqueue(() => this.#write());
  }

  /** Baut den Editor ab, ohne zu speichern. */
  destroy(): void {
    this.#cancel();
    openEditors.delete(this);
    this.#editMode.unload();
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(task);
    this.#queue = result.catch(() => undefined);
    return result;
  }

  #cancel(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }

  #join(): JoinedNote {
    return joinNote({ before: this.#before, text: this.#editMode.get(), after: this.#after });
  }

  async #write(): Promise<boolean> {
    this.#writes++;
    try {
      let next = this.#saved;
      await reconcileFile(this.app.vault, this.file, (disk) => {
        // Erst jetzt lesen: Während des Wartens kann weiterer Text dazugekommen sein.
        const mine = this.#join();
        const merged = mergeText(this.#saved, mine.data, disk ?? this.#saved);
        this.#adopt(mine, merged.text);
        next = merged.text;
        return merged;
      });
      this.#saved = next;
      this.#notice?.hide();
      this.#notice = null;
      return true;
    } catch (error) {
      this.#report(error);
      return false;
    } finally {
      this.#writes--;
    }
  }

  /** Zieht Editor und Umgebung auf den zusammengeführten Text nach; der Cursor bleibt stehen. */
  #adopt(mine: JoinedNote, data: string): void {
    if (data === mine.data) return;
    const { before, text, after } = followNote(mine, textChanges(mine.data, data), data);
    this.#before = before;
    this.#after = after;
    this.#editMode.cm.dispatch({
      changes: textChanges(this.#editMode.get(), text),
      annotations: [fromDisk.of(true), Transaction.addToHistory.of(false)],
    });
  }

  /** Höchstens ein Hinweis zugleich: Gespeichert wird nach jeder Eingabe erneut. */
  #report(error: unknown): void {
    console.error(`Speichern von „${this.file.path}“ fehlgeschlagen:`, error);
    if (this.#notice?.containerEl.isConnected) return;
    this.#notice = new Notice(
      t('session.notSaved', { name: this.file.basename, reason: describeError(error) }),
      SAVE_ERROR_NOTICE_MS,
    );
  }
}
