import { DOCUMENT, computed, inject, Service, signal } from '@angular/core';
import { readCurrent, VaultChanges } from '@mycel/api-v2';
import { currentProfile, t } from '@mycel/i18n';
import { VaultSession } from '../session/vault-session';
import { VaultStorage } from '../sync/vault-storage';
import { offerUndo, showError } from '../workspace/offer-undo';
import { taskText, type OpenTask } from './open-tasks';
import {
  parseFilter,
  storeFilter,
  togglePerson,
  type PeopleFilter,
  type Person,
} from './task-people';

/** Schlüssel in `localStorage`: Vault-Ordner → wessen Aufgaben zu sehen sind. */
const FILTER_KEY = 'mycel.task-people';

/**
 * Zuständige für Aufgaben, wenn das Profil sie kennt. Wessen Aufgaben man sieht, gilt auf „Heute“ und
 * allen Ordnerseiten, und zwar je Gerät: Einen gemeinsamen Vault nutzt jeder mit eigenem Blick.
 */
@Service()
export class TaskAssignment {
  private readonly session = inject(VaultSession);
  private readonly storage = inject(DOCUMENT).defaultView?.localStorage ?? null;
  private readonly version = signal(0);
  private busy = false;

  readonly filter = computed<PeopleFilter>(() => {
    this.version();
    const store = this.isOffered() ? this.store() : null;
    return parseFilter(store?.read(FILTER_KEY));
  });

  /** Das Profil gehört zum Vault und steht fest, bevor es dessen Workbench gibt. */
  isOffered(): boolean {
    return this.session.workbench() !== null && currentProfile().features.assignees;
  }

  choose(filter: PeopleFilter): void {
    this.store()?.write(FILTER_KEY, storeFilter(filter));
    this.version.update((count) => count + 1);
  }

  /** Trägt eine Person in die Aufgabe ein oder aus ihr aus. */
  async toggle(task: OpenTask, person: Person): Promise<void> {
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    const document = this.session.workbench()?.document;
    if (this.busy || !vault || !workspace || !document) return;
    this.busy = true;
    try {
      const { file, from, to } = task;
      const text = await readCurrent(vault, workspace, file);
      const item = text.slice(from, to);
      // Der Index hinkt dem Editor kurz hinterher; geändert wird nur, was auch dasteht.
      if (taskText(item) !== task.text) throw new Error(t('today.noteChanged'));
      const changes = new VaultChanges(vault, workspace);
      await changes.modify(file, text.slice(0, from) + togglePerson(item, person) + text.slice(to));
      const { name } = person;
      const message = task.people.some(({ key }) => key === person.key)
        ? t('openTasks.unassigned', { name })
        : t('openTasks.assigned', { name });
      offerUndo(document, message, changes);
    } catch (error) {
      showError(document, t('openTasks.assignFailed'), error);
    } finally {
      this.busy = false;
    }
  }

  private store(): VaultStorage | null {
    const root = this.session.info()?.root;
    return root === undefined ? null : new VaultStorage(this.storage, root);
  }
}
