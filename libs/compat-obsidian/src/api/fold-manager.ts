import { FoldStore, type FoldInfo, type Workbench } from '@mycel/api-v2';
import type { TFile } from '../vault/files';

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.foldManager`, die zugeklappten Abschnitte je Notiz.
 *
 * Die Bibliothek der täglichen Notizen, auf der Calendar, Periodic Notes, Day Planner, Natural
 * Language Dates, Full Calendar, Homepage und TaskNotes aufbauen, liest damit die Faltung der
 * Vorlage und überträgt sie auf die neue Notiz. Fehlte es, warf schon das Lesen der Vorlage: Die
 * Notiz entstand ohne Vorlage, und das Plugin meldete „Unable to create new file“.
 *
 * Eine Hülle um den {@link FoldStore} des Editors; ohne Editor (Tests) ein eigener im Speicher.
 */
export class FoldManager {
  readonly #workbench: Workbench;
  #fallback: FoldStore | null = null;

  constructor(workbench: Workbench) {
    this.#workbench = workbench;
  }

  /** Die gespeicherte Faltung der Datei oder `null`; synchron, wie Plugins es erwarten. */
  load(file: TFile): FoldInfo | null {
    const info = this.#store().load(file.path);
    return info ? { folds: info.folds.map((fold) => ({ ...fold })), lines: info.lines } : null;
  }

  /** Merkt sich die Faltung; sie gilt beim nächsten Öffnen der Notiz, solange die Zeilenzahl passt. */
  save(file: TFile, info: FoldInfo | null): void {
    this.#store().save(file.path, info);
  }

  #store(): FoldStore {
    const store = this.#workbench.folds;
    if (store) return store;
    this.#fallback ??= new FoldStore();
    return this.#fallback;
  }
}
