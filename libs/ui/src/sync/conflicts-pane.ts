import { formatDate, formatNumber, t } from '@mycel/i18n';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  model,
  resource,
  signal,
  untracked,
  ViewEncapsulation,
  type Signal,
} from '@angular/core';
import {
  IMAGE_TYPES,
  readCurrent,
  saveOpenEditors,
  VaultChanges,
  type Workspace,
} from '@mycel/api-v2';
import {
  openConflicts,
  resourceUrl,
  type OpenConflict,
  type Vault,
  type VaultFile,
} from '@mycel/core';
import { sideBySide, takeChange } from '@mycel/core/merge';
import { MascotImage } from '../mascot/mascot-image';
import { offerUndo, showError } from '../workspace/offer-undo';
import { isSettingsPath, SettingsChanges } from './settings-conflicts';
import { titleOf } from './sync-messages';

export interface ConflictsContext {
  readonly vault: Vault;
  /** Konflikte bei Einstellungen, zuletzt gesucht mit {@link findSettings}. */
  readonly settings: Signal<readonly OpenConflict[]>;
  findSettings(): Promise<void>;
  /** Anfang der Ressourcen-URLs für Bilder; fehlt ohne Main-Prozess. */
  readonly resourceBase?: string | undefined;
  workspace(): Workspace | null;
}

/**
 * Formate, die sich zeilenweise vergleichen lassen. Canvas und Bases fehlen bewusst: Einzelne
 * Zeilen daraus zu übernehmen, ergäbe leicht eine kaputte Datei.
 */
const TEXT_EXTENSIONS = new Set(
  'md txt csv tsv json yaml yml xml html css scss js ts py java c cpp h cs sql sh tex bib srt log ini toml'.split(
    ' ',
  ),
);

interface TextVersions {
  readonly copy: VaultFile;
  readonly mine: string;
  readonly theirs: string;
}

/**
 * Inhalt der View „Konflikte“ (Git-Sync, Phase 3): links die offenen Konflikte, daneben beide
 * Fassungen nebeneinander. Gelöst ist ein Konflikt, wenn die Kopie weg ist oder anders heißt; jede
 * Entscheidung läuft sofort und lässt sich zurücknehmen.
 */
@Component({
  selector: 'my-conflicts-pane',
  imports: [MascotImage],
  templateUrl: './conflicts-pane.html',
  styleUrl: './conflicts-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-conflicts' },
})
export class ConflictsPane {
  private readonly document =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.ownerDocument;

  readonly context = input.required<ConflictsContext>();
  /** Pfad der gewählten Kopie; `null` wählt die erste. */
  readonly path = model<string | null>(null);

  /** Zählt Änderungen im Vault. */
  private readonly version = signal(0);
  protected readonly isBusy = signal(false);

  protected readonly conflicts = computed(() => {
    this.version();
    const { vault, settings } = this.context();
    return [...openConflicts(vault), ...settings()];
  });

  protected readonly selected = computed<OpenConflict | null>(() => {
    const all = this.conflicts();
    return all.find(({ copy }) => copy.path === this.path()) ?? all[0] ?? null;
  });

  /**
   * Einstellungen gelten nur als Ganzes: Einzelne Zeilen ergäben leicht eine kaputte Datei, und eine
   * zweite Datei daneben hätte keine Wirkung.
   */
  protected readonly isSettings = computed(() => isSettingsPath(this.selected()?.copy.path ?? ''));

  protected readonly kind = computed<'text' | 'image' | 'other'>(() => {
    const extension = this.selected()?.copy.extension.toLowerCase() ?? '';
    if (TEXT_EXTENSIONS.has(extension)) return 'text';
    return Object.hasOwn(IMAGE_TYPES, extension) && this.context().resourceBase ? 'image' : 'other';
  });

  private readonly textResource = resource({
    params: () => {
      const conflict = this.selected();
      const original = conflict?.original;
      if (!conflict || !original || this.kind() !== 'text') return undefined;
      return { copy: conflict.copy, original, context: this.context(), version: this.version() };
    },
    loader: async ({ params: { copy, original, context } }): Promise<TextVersions> => {
      const workspace = context.workspace();
      const read = (file: VaultFile) =>
        workspace ? readCurrent(context.vault, workspace, file) : context.vault.read(file);
      return { copy, mine: await read(original), theirs: await read(copy) };
    },
  });

  // Beim Nachladen den letzten Stand zeigen, statt die Ansicht kurz zu leeren.
  private readonly keptTexts = linkedSignal<TextVersions | undefined, TextVersions | null>({
    source: () => (this.textResource.hasValue() ? this.textResource.value() : undefined),
    computation: (texts, previous) => texts ?? previous?.value ?? null,
  });

  protected readonly texts = computed(() => {
    const texts = this.keptTexts();
    return texts?.copy === this.selected()?.copy ? texts : null;
  });

  protected readonly loadError = computed(() => this.textResource.error() !== undefined);

  protected readonly rows = computed(() => {
    const texts = this.texts();
    return texts ? sideBySide(texts.mine, texts.theirs) : [];
  });

  protected readonly isSame = computed(
    () => this.texts() !== null && !this.rows().some((row) => row.kind === 'change'),
  );

  protected readonly t = t;
  protected readonly title = titleOf;

  constructor() {
    effect((onCleanup) => {
      onCleanup(this.context().vault.on(() => this.version.update((version) => version + 1)));
    });
    effect(() => {
      const context = this.context();
      untracked(() => void context.findSettings());
    });
  }

  protected folder(file: VaultFile): string {
    return file.path.slice(0, Math.max(0, file.path.lastIndexOf('/')));
  }

  protected day(day: string): string {
    // Der Tag kommt aus dem Dateinamen und muss kein echter sein.
    const date = new Date(`${day}T00:00`);
    return Number.isNaN(date.getTime()) ? day : formatDate(date, { dateStyle: 'medium' });
  }

  protected details(file: VaultFile): string {
    const size = formatNumber(file.stat.size / 1024, { maximumFractionDigits: 1 });
    const time = formatDate(file.stat.mtime, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return t('conflicts.details', { size, time });
  }

  protected imageUrl(file: VaultFile): string {
    return resourceUrl(this.context().resourceBase ?? '', file.path, file.stat.mtime);
  }

  /** Die eigene Fassung bleibt, die Kopie geht in den Papierkorb. */
  protected keepMine({ copy, original }: OpenConflict): Promise<void> {
    if (isSettingsPath(copy.path)) {
      return this.resolveSettings(async (changes) => {
        await changes.trash(copy);
        return t('conflicts.mineStays', { name: titleOf(original?.path ?? copy.path) });
      });
    }
    return this.resolve(async (changes) => {
      const canUndo = await changes.trashEntry(copy);
      return {
        message: t('conflicts.mineStays', { name: titleOf(original?.path ?? copy.path) }),
        canUndo,
      };
    });
  }

  /** Die andere Fassung ersetzt die eigene. */
  protected takeTheirs({ copy, original }: OpenConflict): Promise<void> {
    if (isSettingsPath(copy.path)) {
      return this.resolveSettings(async (changes) => {
        if (!original) throw new Error(t('conflicts.mineMissing'));
        await changes.replace(original, await this.context().vault.readBinary(copy));
        await changes.trash(copy);
        return t('conflicts.theirsTaken', { name: titleOf(original.path) });
      });
    }
    return this.resolve(async (changes, workspace) => {
      if (!original) throw new Error(t('conflicts.mineMissing'));
      const { path } = original;
      let canUndo: boolean;
      if (this.kind() === 'text') {
        await saveOpenEditors(workspace);
        // Den heutigen Text nehmen, nicht den angezeigten: Die Kopie kann offen sein.
        await changes.modify(original, await this.context().vault.read(copy));
        canUndo = await changes.trashEntry(copy);
      } else {
        canUndo = await changes.trashEntry(original);
        await changes.rename(copy, path);
      }
      return { message: t('conflicts.theirsTaken', { name: titleOf(path) }), canUndo };
    });
  }

  /** Die Kopie wird zu einer eigenen Datei und zählt nicht mehr als Konflikt. */
  protected keepBoth({ copy, original, device, day }: OpenConflict): Promise<void> {
    return this.resolve(async (changes) => {
      const { vault } = this.context();
      const suffix = copy.extension === '' ? '' : `.${copy.extension}`;
      const folder = this.folder(copy);
      const stem = original?.basename ?? copy.basename.replace(/ \(Konflikt, .*$/, '');
      const base = `${folder === '' ? '' : `${folder}/`}${stem} (${device}, ${day})`;
      let path = `${base}${suffix}`;
      for (let number = 2; vault.getEntry(path); number++) path = `${base} ${number}${suffix}`;
      await changes.rename(copy, path);
      return { message: t('conflicts.theirsRenamed', { name: titleOf(path) }), canUndo: true };
    });
  }

  /** Übernimmt eine einzelne Stelle; der Konflikt bleibt offen, bis die Kopie weg ist. */
  protected take(
    { original }: OpenConflict,
    texts: TextVersions,
    index: number,
    how: 'replace' | 'append',
  ): Promise<void> {
    return this.resolve(async (changes, workspace) => {
      const { vault } = this.context();
      if (!original) throw new Error(t('conflicts.mineMissing'));
      if ((await readCurrent(vault, workspace, original)) !== texts.mine) {
        // Die Nummer der Stelle gilt nur für den angezeigten Text.
        this.version.update((version) => version + 1);
        throw new Error(t('conflicts.noteChanged'));
      }
      await changes.modify(original, takeChange(texts.mine, texts.theirs, index, how));
      return {
        message: t('conflicts.changeTaken', { name: titleOf(original.path) }),
        canUndo: true,
      };
    });
  }

  /** Beide Dateien in Tabs nebeneinander, um von Hand zusammenzuführen. */
  protected async openBoth({ copy, original }: OpenConflict): Promise<void> {
    const workspace = this.context().workspace();
    if (!workspace) return;
    try {
      if (original) await workspace.openFileOrSystem(original.path, 'tab');
      await workspace.openFileOrSystem(copy.path, original ? 'split' : 'tab');
    } catch (error) {
      showError(this.document, t('conflicts.openFailed'), error);
    }
  }

  private async resolveSettings(
    action: (changes: SettingsChanges) => Promise<string>,
  ): Promise<void> {
    if (this.isBusy()) return;
    this.isBusy.set(true);
    const { vault, findSettings } = this.context();
    const changes = new SettingsChanges(vault.adapter);
    const undoable = {
      undo: async () => {
        const skipped = await changes.undo();
        await findSettings();
        return skipped;
      },
    };
    try {
      offerUndo(this.document, await action(changes), undoable);
    } catch (error) {
      showError(this.document, t('conflicts.failed'), error);
      if (!changes.isEmpty) offerUndo(this.document, t('conflicts.partlyDone'), undoable);
    } finally {
      await findSettings();
      this.isBusy.set(false);
    }
  }

  private async resolve(
    action: (
      changes: VaultChanges,
      workspace: Workspace,
    ) => Promise<{ readonly message: string; readonly canUndo: boolean }>,
  ): Promise<void> {
    const workspace = this.context().workspace();
    if (!workspace || this.isBusy()) return;
    this.isBusy.set(true);
    const changes = new VaultChanges(this.context().vault, workspace);
    try {
      const { message, canUndo } = await action(changes, workspace);
      offerUndo(
        this.document,
        canUndo ? message : t('conflicts.inSystemTrash', { message }),
        changes,
      );
    } catch (error) {
      showError(this.document, t('conflicts.failed'), error);
      // Halb Erledigtes lässt sich trotzdem zurücknehmen.
      if (!changes.isEmpty) offerUndo(this.document, t('conflicts.partlyDone'), changes);
    } finally {
      this.isBusy.set(false);
    }
  }
}
