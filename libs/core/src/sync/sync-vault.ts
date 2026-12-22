import type { Vault } from '../vault/vault';
import type { SyncConflict, SyncSkipped, SyncStepOptions, VaultSyncTransport } from './vault-sync';

/** So oft beginnt ein Abgleich von vorn, wenn andere Geräte gleichzeitig hochladen. */
const MAX_ROUNDS = 4;

/** Was ein Abgleich bewirkt hat. */
export interface SyncReport {
  /** Geänderte Dateien dieses Geräts, die jetzt auch die anderen bekommen. */
  readonly sent: number;
  /** Dateien, die sich hier durch die anderen Geräte geändert haben. */
  readonly received: number;
  readonly conflicts: readonly SyncConflict[];
  readonly kept: readonly string[];
  readonly skipped: readonly SyncSkipped[];
}

export interface SyncOptions extends SyncStepOptions {
  /** Gibt `true` zurück, sobald kein weiterer Schritt mehr beginnen soll (Vault geschlossen). */
  readonly isCancelled?: () => boolean;
}

/**
 * Gleicht einen Vault einmal ab. Während die fremden Änderungen in den Ordner kommen, ruht das
 * Speichern im Vault: Sonst könnte eine Notiz genau dazwischen gelesen und mit altem Stand
 * zurückgeschrieben werden. Offene Notizen muss der Aufrufer vorher speichern.
 *
 * @returns `null`, wenn der Abgleich abgebrochen wurde.
 */
export async function syncVault(
  vault: Vault,
  transport: VaultSyncTransport,
  options: SyncOptions = {},
): Promise<SyncReport | null> {
  const isCancelled = options.isCancelled ?? (() => false);
  const step: SyncStepOptions = { isUnattended: options.isUnattended ?? false };
  const conflicts: SyncConflict[] = [];
  const kept = new Set<string>();
  const received = new Set<string>();
  let sent = 0;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    if (isCancelled()) return null;
    const prepared = await transport.prepare(step);
    sent += prepared.saved;
    conflicts.push(...prepared.conflicts);
    for (const path of prepared.kept) kept.add(path);

    if (isCancelled()) return null;
    await vault.changeOutside(async () => {
      const applied = await transport.apply();
      conflicts.push(...applied.conflicts);
      for (const change of applied.changes) received.add(change.path);
      return applied.changes;
    });

    if (isCancelled()) return null;
    if ((await transport.publish(step)) === 'published') {
      // Konfliktkopien zählen nicht als empfangen, sie werden eigens genannt.
      for (const { copy } of conflicts) received.delete(copy);
      return {
        sent,
        received: received.size,
        conflicts,
        kept: [...kept],
        skipped: prepared.skipped,
      };
    }
  }
  throw new Error(
    'Andere Geräte laden gerade ständig Änderungen hoch. Hier ist alles gesichert; ' +
      'synchronisiere in ein paar Minuten noch einmal.',
  );
}
