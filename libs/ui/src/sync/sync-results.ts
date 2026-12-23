import { showNotice, type Workspace } from '@mycel/api-v2';
import { describeError, type SyncReport } from '@mycel/core';
import type { CorePluginContext } from '../session/core-plugin';
import { isSettingsPath } from './settings-conflicts';
import { showConflicts } from './show-conflicts';
import { SyncHistory } from './sync-history';
import { describeConflicts, describeKept, describeReport, describeSkipped } from './sync-messages';
import type { VaultStorage } from './vault-storage';

/** Länger als üblich, weil die Hinweise mehrere Dateien nennen. */
const LONG_NOTICE_MS = 15_000;

export function recordReport(
  storage: VaultStorage,
  { sent, received, conflicts }: SyncReport,
  isAutomatic: boolean,
): void {
  const time = Date.now();
  new SyncHistory(storage).record({
    time,
    isAutomatic,
    sent,
    received,
    conflicts: conflicts.length,
  });
}

export function recordFailure(storage: VaultStorage, error: unknown, isAutomatic: boolean): void {
  new SyncHistory(storage).record({
    time: Date.now(),
    isAutomatic,
    sent: 0,
    received: 0,
    conflicts: 0,
    error: describeError(error),
  });
}

export interface ShownReport {
  readonly context: CorePluginContext;
  readonly workspace: Workspace;
  readonly report: SyncReport;
  readonly show: (text: string, detail: string) => void;
  readonly isManual: boolean;
  /** Zuletzt gemeldete ausgelassene Dateien, damit nicht jeder Abgleich sie wiederholt. */
  readonly reportedSkipped: string;
}

/** Zeigt das Ergebnis eines Abgleichs; liefert, welche ausgelassenen Dateien jetzt gemeldet sind. */
export function showReport(options: ShownReport): string {
  const { context, workspace, report, show, isManual, reportedSkipped } = options;
  const { workbench, vault } = context;
  const { document } = workbench;
  const { conflicts, kept, skipped } = report;
  const time = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  show(`Synchronisiert um ${time}`, `${describeReport(report)} Klicken gleicht erneut ab.`);
  if (isManual) showNotice(document, describeReport(report));
  if (conflicts.length > 0) {
    // Andere versteckte Ordner als die mit Einstellungen kennt die Konfliktansicht nicht.
    const copies = conflicts.map((entry) => entry.copy);
    const copy = copies.find((path) => vault.getFile(path)) ?? copies.find(isSettingsPath);
    showNotice(document, describeConflicts(conflicts), {
      duration: 0,
      ...(copy === undefined
        ? {}
        : {
            action: {
              label: 'Vergleichen',
              run: () =>
                void showConflicts(workspace, copy).catch((error: unknown) =>
                  showNotice(document, describeError(error)),
                ),
            },
          }),
    });
  }
  if (kept.length > 0) showNotice(document, describeKept(kept), { duration: LONG_NOTICE_MS });
  const skippedKey = skipped.map(({ path }) => path).join('\n');
  if (skipped.length > 0 && (isManual || skippedKey !== reportedSkipped)) {
    showNotice(document, describeSkipped(skipped), { duration: LONG_NOTICE_MS });
  }
  return skippedKey;
}
