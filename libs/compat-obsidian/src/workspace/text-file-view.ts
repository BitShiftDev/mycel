import { debounce } from '../api/debounce';
import { keepMine } from '@mycel/api-v2';
import type { TFile } from '../vault/files';
import { reconcileFile } from '../vault/vault';
import { FileView } from './view';
import type { WorkspaceLeaf } from './workspace-leaf';

/** Wartezeit von `requestSave`, wie in `obsidian.d.ts` beschrieben. */
export const TEXT_FILE_SAVE_DELAY_MS = 2000;

/** Datei-View, die ihre Datei bearbeiten darf (`EditableFileView` in `obsidian.d.ts`). */
export abstract class EditableFileView extends FileView {}

/** Was die View zuletzt gelesen oder geschrieben hat, außerhalb der Instanz (siehe `Component`). */
const savedData = new WeakMap<TextFileView, string>();
/** Was `getViewData` gleich nach dem Übernehmen eines Textes lieferte, siehe {@link hasUnsaved}. */
const shownData = new WeakMap<TextFileView, string>();
/** Eigene Schreibvorgänge, die gerade laufen; deren `modify` ist kein Fremdzugriff. */
const writesInFlight = new WeakMap<TextFileView, number>();

/**
 * Datei-View für Textdateien (Bauplan 6.2, Stufe 2), etwa Kanban-Bretter: Die View hält den Text
 * in {@link data}, Unterklassen zeigen ihn mit {@link setViewData} und liefern ihn mit
 * {@link getViewData} zurück.
 *
 * Gespeichert wird nach {@link requestSave} (2 s Ruhe), beim Wechsel der Datei und beim
 * Schließen. Ändert sich die Datei auf der Festplatte und hat die View nichts Ungespeichertes,
 * übernimmt sie den neuen Text (Bauplan 1, Grundsatz 1: Dateien sind die Wahrheit). Hat sie
 * welches, bleibt beim Speichern ihr Text, und die andere Fassung liegt als Konfliktkopie daneben:
 * Das Format gehört dem Plugin, ein Abgleich nach Zeilen könnte es zerstören.
 */
export abstract class TextFileView extends EditableFileView {
  data = '';
  requestSave: () => void;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.requestSave = debounce(() => void saveSafely(this), TEXT_FILE_SAVE_DELAY_MS, true);
  }

  /** Speichert Ungespeichertes, bevor die Datei die View verlässt. */
  override async onUnloadFile(_file: TFile): Promise<void> {
    await this.save();
  }

  /** Liest die Datei und übergibt den Text mit `clear` an {@link setViewData}. */
  override async onLoadFile(file: TFile): Promise<void> {
    const data = await this.app.vault.read(file);
    if (this.file !== file) return;
    savedData.set(this, data);
    this.data = data;
    this.setViewData(data, true);
    rememberShown(this);
  }

  /** Schreibt den Text aus {@link getViewData}, falls er sich geändert hat. */
  async save(clear?: boolean): Promise<void> {
    const file = this.file;
    if (!file) return;
    const data = this.getViewData();
    this.data = data;
    const previous = savedData.get(this);
    if (data !== previous) {
      savedData.set(this, data);
      writesInFlight.set(this, (writesInFlight.get(this) ?? 0) + 1);
      try {
        await reconcileFile(this.app.vault, file, (disk) =>
          keepMine(previous ?? disk ?? data, data, disk ?? data),
        );
      } catch (error) {
        // Beim nächsten Anlass erneut versuchen, statt den Text als gespeichert zu führen.
        if (savedData.get(this) === data) savedData.set(this, previous ?? '');
        throw error;
      } finally {
        writesInFlight.set(this, (writesInFlight.get(this) ?? 1) - 1);
      }
    }
    if (clear) this.clear();
  }

  abstract getViewData(): string;
  abstract setViewData(data: string, clear: boolean): void;
  abstract clear(): void;
}

/**
 * Übernimmt eine Änderung auf der Festplatte, solange die View nichts Ungespeichertes hat. Vom
 * Host bei `modify` der eigenen Datei gerufen; nicht Teil der Plugin-API.
 */
export async function reloadTextFileView(view: TextFileView, file: TFile): Promise<void> {
  if ((writesInFlight.get(view) ?? 0) > 0 || view.file !== file) return;
  if (hasUnsaved(view)) return; // Das Speichern bewahrt beides.
  const data = await view.app.vault.read(file);
  // Während des Lesens kann der Tab zugegangen sein oder jemand getippt haben.
  if (!view._loaded || view.file !== file || data === savedData.get(view)) return;
  if (hasUnsaved(view)) return;
  savedData.set(view, data);
  view.data = data;
  view.setViewData(data, false);
  rememberShown(view);
}

/** Manche Views können ihren Text erst liefern, wenn sie fertig aufgebaut sind. */
function rememberShown(view: TextFileView): void {
  try {
    shownData.set(view, view.getViewData());
  } catch {
    shownData.delete(view);
  }
}

/**
 * Ob in der View Text steht, der nicht in der Datei ist. Excalidraw liefert mit `getViewData` immer
 * den Text des letzten Speicherns, vor dem ersten also gar keinen, und gleicht Änderungen von außen
 * selbst ab. Deshalb gilt auch als gespeichert, was sich seit dem Übernehmen nicht geändert hat;
 * sonst entstünde bei jeder Änderung von außen eine Konfliktkopie.
 */
function hasUnsaved(view: TextFileView): boolean {
  const saved = savedData.get(view);
  if (saved === undefined) return false;
  const data = view.getViewData();
  return data !== saved && data !== shownData.get(view);
}

async function saveSafely(view: TextFileView): Promise<void> {
  try {
    await view.save();
  } catch (error) {
    console.error(`Speichern von „${view.file?.path ?? '?'}“ fehlgeschlagen:`, error);
  }
}
