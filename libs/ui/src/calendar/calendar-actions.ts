import { inject, Service, signal } from '@angular/core';
import { showNotice, VaultChanges, type Workspace } from '@mycel/api-v2';
import type { Vault, VaultFile } from '@mycel/core';
import type { EventDraft } from '@mycel/core/calendar';
import { t } from '@mycel/i18n';
import type { DroppedFiles } from '../inbox/dropped-files';
import { VaultSession } from '../session/vault-session';
import { offerUndo, showError } from '../workspace/offer-undo';
import {
  deleteEvent,
  importCalendar,
  saveEvent,
  type CalendarImport,
  type EventPlace,
} from './calendar-files';
import { CalendarSubscriptions } from './calendar-subscriptions';
import { SubjectCalendar } from './subject-calendar';

/** Was man im Kalender tut. Änderungen an Dateien lassen sich zurücknehmen. */
@Service()
export class CalendarActions {
  private readonly session = inject(VaultSession);
  private readonly subscriptions = inject(CalendarSubscriptions);
  private readonly subjects = inject(SubjectCalendar);
  /** Solange importiert oder gespeichert wird. */
  readonly busy = signal(false);

  private readonly isSubscribed = (file: VaultFile) => this.subscriptions.isSubscribed(file);

  /** Speichert einen Termin, ohne `place` als neuen; `null`, wenn es nicht ging. */
  save(place: EventPlace | null, draft: EventDraft): Promise<VaultFile | null> {
    const message = t(place ? 'calendar.changed' : 'calendar.added', { title: draft.title.trim() });
    return this.edit(t('calendar.saveFailed'), message, (vault, workspace, changes) =>
      saveEvent(vault, workspace, changes, place, draft, this.isSubscribed),
    );
  }

  /** Löscht einen Termin, einen Tag einer Serie oder die ganze Serie. */
  async delete(place: EventPlace, title: string): Promise<void> {
    await this.edit(
      t('calendar.deleteFailed'),
      t('calendar.deleted', { title }),
      async (vault, workspace, changes) => {
        await deleteEvent(vault, workspace, changes, place);
        return place.file;
      },
    );
  }

  private async edit(
    failure: string,
    message: string,
    work: (vault: Vault, workspace: Workspace, changes: VaultChanges) => Promise<VaultFile>,
  ): Promise<VaultFile | null> {
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    const document = this.session.workbench()?.document;
    if (this.busy() || !vault || !workspace || !document) return null;
    this.busy.set(true);
    try {
      const changes = new VaultChanges(vault, workspace);
      const file = await work(vault, workspace, changes);
      if (!changes.isEmpty) offerUndo(document, message, changes);
      return file;
    } catch (error) {
      showError(document, failure, error);
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  /** Übernimmt Kalenderdateien in den Vault; eine unlesbare hält die übrigen nicht auf. */
  async import({ files, folders }: DroppedFiles): Promise<void> {
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    const document = this.session.workbench()?.document;
    if (this.busy() || !vault || !workspace || !document) return;
    if (folders > 0) showNotice(document, t('calendar.noFolders'));
    this.busy.set(true);
    try {
      const changes = new VaultChanges(vault, workspace);
      const done: CalendarImport[] = [];
      for (const file of files) {
        try {
          done.push(await importCalendar(vault, workspace, changes, file, this.isSubscribed));
        } catch (error) {
          showError(document, t('calendar.importFailed', { name: file.name }), error);
        }
      }
      if (done.length === 0) return;
      this.subjects.askAboutNew(done.filter(({ created }) => created).map(({ file }) => file.path));
      const message = done.map(importMessage).join(' ');
      if (changes.isEmpty) showNotice(document, message);
      else offerUndo(document, message, changes);
    } finally {
      this.busy.set(false);
    }
  }
}

function importMessage({ file, created, added, changed }: CalendarImport): string {
  const name = file.basename;
  if (created) return t('calendar.imported', { name, count: added });
  if (added + changed === 0) return t('calendar.upToDate', { name });
  const changes = [
    added > 0 ? t('calendar.newEvents', { count: added }) : '',
    changed > 0 ? t('calendar.changedEvents', { count: changed }) : '',
  ];
  return t('calendar.updated', { name, changes: changes.filter(Boolean).join(', ') });
}
