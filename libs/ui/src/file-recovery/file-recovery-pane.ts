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
  ViewEncapsulation,
} from '@angular/core';
import {
  collapseDiff,
  diffLines,
  readCurrent,
  restoreAsCopy,
  restoreSnapshot,
  showNotice,
  type FileRecovery,
  type FileRecoverySettings,
  type RecoverableFile,
  type Snapshot,
  type Vault,
  type Workspace,
} from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { MascotImage } from '../mascot/mascot-image';
import { offerUndo, showError } from '../workspace/offer-undo';
import { fileName, folderName, snapshotTime, versionCount } from './snapshot-labels';

/** Was die Ansicht von außen braucht; so lässt sie sich ohne geöffneten Vault prüfen. */
export interface FileRecoveryContext {
  readonly vault: Vault;
  readonly recovery: FileRecovery;
  workspace(): Workspace | null;
  settings(): FileRecoverySettings;
}

interface FileDetail {
  readonly path: string;
  /** Neueste zuerst. */
  readonly snapshots: readonly Snapshot[];
  /** Heutiger Text; `null`, wenn die Datei gelöscht ist. */
  readonly current: string | null;
}

/**
 * Inhalt der View „Frühere Versionen“ (Bauplan 5, P4: file-recovery): Dateien mit Snapshots, ihre
 * Versionen und eine Vorschau.
 *
 * Anders als beim Vorbild ein eigener Tab statt eines Dialogs in den Einstellungen: Er bleibt
 * neben der Notiz offen, zeigt sofort, was sich beim Wiederherstellen ändert, findet auch
 * gelöschte Dateien und stellt ohne Rückfrage wieder her, mit Rückgängig.
 */
@Component({
  selector: 'my-file-recovery-pane',
  imports: [MascotImage],
  templateUrl: './file-recovery-pane.html',
  styleUrl: './file-recovery-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-recovery' },
})
export class FileRecoveryPane {
  protected readonly t = t;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly context = input.required<FileRecoveryContext>();
  /** Gewählte Datei; `null` wählt die zuletzt gesicherte. */
  readonly path = model<string | null>(null);

  /** Zählt neue Snapshots und Änderungen im Vault. */
  private readonly version = signal(0);
  protected readonly filter = signal('');
  protected readonly showText = signal(false);

  private readonly fileResource = resource({
    params: () => ({ context: this.context(), version: this.version() }),
    loader: ({ params }) => params.context.recovery.files(),
  });

  // Beim Nachladen den letzten Stand zeigen, statt die Liste kurz zu leeren.
  protected readonly files = linkedSignal<
    readonly RecoverableFile[] | undefined,
    readonly RecoverableFile[] | null
  >({
    source: () => (this.fileResource.hasValue() ? this.fileResource.value() : undefined),
    computation: (files, previous) => files ?? previous?.value ?? null,
  });

  protected readonly visibleFiles = computed(() => {
    const needle = this.filter().trim().toLowerCase();
    return (this.files() ?? []).filter((file) => file.path.toLowerCase().includes(needle));
  });

  // Ohne Vorgabe bleibt die erste Wahl stehen, auch wenn sich die Reihenfolge ändert.
  protected readonly selectedPath = linkedSignal<
    { path: string | null; first: string | null },
    string | null
  >({
    source: () => ({ path: this.path(), first: this.files()?.[0]?.path ?? null }),
    computation: ({ path, first }, previous) => path ?? previous?.value ?? first,
  });

  private readonly detailResource = resource({
    params: () => {
      const path = this.selectedPath();
      return path === null ? undefined : { path, context: this.context(), version: this.version() };
    },
    loader: async ({ params: { path, context } }): Promise<FileDetail> => {
      const snapshots = await context.recovery.list(path);
      const file = context.vault.getFile(path);
      const workspace = context.workspace();
      let current: string | null = null;
      if (file) {
        current = workspace
          ? await readCurrent(context.vault, workspace, file)
          : await context.vault.read(file);
      }
      return { path, snapshots, current };
    },
  });

  private readonly keptDetail = linkedSignal<FileDetail | undefined, FileDetail | null>({
    source: () => (this.detailResource.hasValue() ? this.detailResource.value() : undefined),
    computation: (detail, previous) => detail ?? previous?.value ?? null,
  });

  protected readonly detail = computed(() => {
    const detail = this.keptDetail();
    return detail?.path === this.selectedPath() ? detail : null;
  });

  private readonly selectedTime = linkedSignal<string | null, number | null>({
    source: this.selectedPath,
    computation: () => null,
  });

  /** Die gewählte Version; ohne Wahl die neueste, die sich vom heutigen Text unterscheidet. */
  protected readonly snapshot = computed(() => {
    const detail = this.detail();
    if (!detail) return null;
    const time = this.selectedTime();
    return (
      detail.snapshots.find((item) => item.time === time) ??
      detail.snapshots.find((item) => item.data !== detail.current) ??
      detail.snapshots[0] ??
      null
    );
  });

  protected readonly identical = computed(() => this.snapshot()?.data === this.detail()?.current);

  /** Zeilen des Unterschieds; `null`, wenn stattdessen der ganze Text zu zeigen ist. */
  protected readonly rows = computed(() => {
    const snapshot = this.snapshot();
    const current = this.detail()?.current;
    if (this.showText() || !snapshot || typeof current !== 'string') return null;
    return collapseDiff(diffLines(current, snapshot.data));
  });

  protected readonly intervalMinutes = computed(() => this.context().settings().intervalMinutes);

  protected readonly time = snapshotTime;
  protected readonly name = fileName;
  protected readonly folder = folderName;
  protected readonly count = versionCount;

  constructor() {
    effect((onCleanup) => {
      const { recovery, vault } = this.context();
      const refresh = () => this.version.update((version) => version + 1);
      const stopRecovery = recovery.on(refresh);
      const stopVault = vault.on(refresh);
      onCleanup(() => {
        stopRecovery();
        stopVault();
      });
    });
  }

  protected setFilter(event: Event): void {
    this.filter.set((event.target as HTMLInputElement).value);
  }

  protected selectFile(path: string): void {
    this.path.set(path);
  }

  protected selectSnapshot(snapshot: Snapshot): void {
    this.selectedTime.set(snapshot.time);
  }

  protected async captureNow(path: string): Promise<void> {
    const created = await this.context().recovery.capture(path);
    showNotice(this.document, created ? t('fileRecovery.captured') : t('fileRecovery.unchanged'));
  }

  protected async restore(snapshot: Snapshot): Promise<void> {
    const { vault, recovery } = this.context();
    const workspace = this.context().workspace();
    if (!workspace) return;
    try {
      const { changes } = await restoreSnapshot({ vault, recovery, workspace }, snapshot);
      offerUndo(
        this.document,
        t('fileRecovery.restored', {
          name: fileName(snapshot.path),
          time: snapshotTime(snapshot.time),
        }),
        changes,
      );
    } catch (error) {
      showError(this.document, t('fileRecovery.restoreFailed'), error);
    }
  }

  protected async restoreCopy(snapshot: Snapshot): Promise<void> {
    try {
      const file = await restoreAsCopy(this.context().vault, snapshot);
      await this.context().workspace()?.openFile(file.path, 'tab');
    } catch (error) {
      showError(this.document, t('fileRecovery.copyFailed'), error);
    }
  }

  protected async copy(snapshot: Snapshot): Promise<void> {
    try {
      await this.document.defaultView?.navigator.clipboard.writeText(snapshot.data);
      showNotice(this.document, t('fileRecovery.textCopied'));
    } catch (error) {
      showError(this.document, t('fileRecovery.copyTextFailed'), error);
    }
  }

  protected async openFile(path: string): Promise<void> {
    try {
      await this.context().workspace()?.openFile(path, 'tab');
    } catch (error) {
      showError(this.document, t('fileRecovery.openFileFailed'), error);
    }
  }

  private get document(): Document {
    return this.host.nativeElement.ownerDocument;
  }
}
