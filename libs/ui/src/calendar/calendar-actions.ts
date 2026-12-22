import { inject, Service, signal } from '@angular/core';
import { showNotice, VaultChanges } from '@mycel/api-v2';
import type { VaultFile } from '@mycel/core';
import { counted } from '../folder-page/folder-content';
import type { DroppedFiles } from '../inbox/dropped-files';
import { VaultSession } from '../session/vault-session';
import { offerUndo, showError } from '../workspace/offer-undo';
import { importCalendar, type CalendarImport } from './calendar-files';
import { CalendarSubscriptions } from './calendar-subscriptions';

/** Was man im Kalender tut. Änderungen an Dateien lassen sich zurücknehmen. */
@Service()
export class CalendarActions {
  private readonly session = inject(VaultSession);
  private readonly subscriptions = inject(CalendarSubscriptions);
  /** Solange importiert wird. */
  readonly busy = signal(false);

  /** Übernimmt Kalenderdateien in den Vault; eine unlesbare hält die übrigen nicht auf. */
  async import({ files, folders }: DroppedFiles): Promise<void> {
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    const document = this.session.workbench()?.document;
    if (this.busy() || !vault || !workspace || !document) return;
    if (folders > 0) showNotice(document, 'Der Kalender nimmt nur Dateien an, keine Ordner.');
    this.busy.set(true);
    try {
      const changes = new VaultChanges(vault, workspace);
      const isSubscribed = (file: VaultFile) => this.subscriptions.isSubscribed(file);
      const done: CalendarImport[] = [];
      for (const file of files) {
        try {
          done.push(await importCalendar(vault, workspace, changes, file, isSubscribed));
        } catch (error) {
          showError(document, `„${file.name}“ ließ sich nicht importieren`, error);
        }
      }
      if (done.length === 0) return;
      const message = done.map(importMessage).join(' ');
      if (changes.isEmpty) showNotice(document, message);
      else offerUndo(document, message, changes);
    } finally {
      this.busy.set(false);
    }
  }
}

function importMessage({ file, created, added, changed }: CalendarImport): string {
  const name = `„${file.basename}“`;
  if (created) return `${name} importiert: ${counted(added, 'Termin', 'Termine')}.`;
  if (added + changed === 0) return `${name} ist schon auf diesem Stand.`;
  const parts = [
    added > 0 ? counted(added, 'neuer Termin', 'neue Termine') : '',
    changed > 0 ? counted(changed, 'geänderter', 'geänderte') : '',
  ];
  return `${name} aktualisiert: ${parts.filter(Boolean).join(', ')}.`;
}
