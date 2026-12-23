import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { Menu, showNotice } from '@mycel/api-v2';
import type { VaultFile, VaultFolder } from '@mycel/core';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';
import {
  excludedTasks,
  groupTasks,
  isExcluded,
  shownTasks,
  TaskReader,
  TASKS_CONFIG_ID,
  type OpenTask,
} from './open-tasks';
import { localDay } from './folder-content';

/** Wie viele Aufgaben je Gruppe „weitere anzeigen“ dazuholt. */
const STEP = 50;
const UNDO_MS = 8000;

/**
 * Die Liste offener Aufgaben für „Heute“ und die Ordnerseite: ohne ausgeblendete Notizen, nach
 * Fälligkeit geordnet. Jede Seite stellt sich ihre eigene bereit (`providers`).
 */
@Injectable()
export class TaskList {
  private readonly session = inject(VaultSession);
  private readonly reader = new TaskReader();
  private readonly settingsVersion = signal(0);
  private readonly tasks = signal<readonly OpenTask[] | null>(null);
  private readonly today = signal(localDay());
  private readonly extra = signal(0);

  private readonly shown = computed(() =>
    shownTasks(groupTasks(this.tasks() ?? [], this.today()), this.extra()),
  );
  readonly groups = computed(() => this.shown().groups);
  readonly more = computed(() => this.shown().more);
  /** Ob die Notizen schon gelesen sind. */
  readonly isLoaded = computed(() => this.tasks() !== null);

  constructor() {
    const timer = setInterval(() => this.today.set(localDay()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect((onCleanup) => {
      const stop = this.session.workbench()?.config.onPluginOptions((id) => {
        if (id === TASKS_CONFIG_ID) this.settingsVersion.update((count) => count + 1);
      });
      onCleanup(() => stop?.());
    });
  }

  /**
   * Liest die Aufgaben aus diesen Dateien; `null`, wenn der Aufruf überholt oder der Vault noch
   * nicht so weit ist. In einem `effect` aufgerufen, folgt er Notizen und Einstellungen.
   */
  async read(files: readonly VaultFile[], isCurrent: () => boolean) {
    this.session.metadataVersion();
    this.settingsVersion();
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    const config = this.session.workbench()?.config;
    // Während der Index entsteht, änderte sich die Liste mit jeder Notiz.
    if (!vault || !metadataCache || !config || this.session.indexing()) return null;
    const excluded = excludedTasks(config);
    const notes = files.filter(({ path }) => path.endsWith('.md') && !isExcluded(path, excluded));
    return this.reader.read(notes, vault, metadataCache, isCurrent);
  }

  set(tasks: readonly OpenTask[]): void {
    this.tasks.set(tasks);
  }

  /** Zurück zur kurzen Liste, etwa für einen anderen Ordner. */
  collapse(): void {
    this.extra.set(0);
  }

  showMore(): void {
    this.extra.update((count) => count + STEP);
  }

  /** Aufgaben dieser Notiz oder ihres Ordners ausblenden. */
  showMenu(task: OpenTask, event: MouseEvent): void {
    const workbench = this.session.workbench();
    if (!workbench) return;
    event.preventDefault();
    const { file } = task;
    const menu = new Menu(workbench.icons);
    menu.addItem({
      title: `Aufgaben aus „${file.basename}“ ausblenden`,
      icon: 'eye-off',
      onClick: () => void this.exclude(file),
    });
    const { parent } = file;
    if (parent && parent.path !== '/') {
      menu.addItem({
        title: `Aufgaben im Ordner „${parent.name}“ ausblenden`,
        icon: 'eye-off',
        onClick: () => void this.exclude(parent),
      });
    }
    menu.addSeparator().addItem({
      title: 'Ausgeblendetes verwalten',
      icon: 'settings',
      onClick: () => workbench.settingsDialog?.open(TASKS_CONFIG_ID),
    });
    menu.showAtMouseEvent(event);
  }

  private async exclude({ path, name }: VaultFile | VaultFolder): Promise<void> {
    const workbench = this.session.workbench();
    if (!workbench) return;
    const { config, document } = workbench;
    const before = excludedTasks(config);
    const save = (excluded: readonly string[]) =>
      config
        .updatePluginOptions(TASKS_CONFIG_ID, { excluded })
        .catch((error: unknown) =>
          showError(document, 'Die Einstellung ließ sich nicht speichern', error),
        );
    // Mit `/` ist der Eintrag ein Pfad und trifft nichts, was nur ähnlich heißt.
    await save([...before, path.includes('/') ? path : `/${path}`]);
    showNotice(document, `Aufgaben aus „${name}“ sind ausgeblendet.`, {
      duration: UNDO_MS,
      action: { label: 'Rückgängig', run: () => void save(before) },
    });
  }
}
