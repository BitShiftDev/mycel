import type { VaultStorage } from './vault-storage';

/** Schlüssel in `localStorage`: Vault-Ordner → abweichende Einstellungen des automatischen Syncs. */
export const SYNC_PREFERENCES_KEY = 'mycel.syncPreferences';

export interface SyncPreferences {
  /** Mindestabstand zweier Abgleiche während der Arbeit, in Minuten. */
  readonly gap: number;
  /** So oft nachsehen, ob andere Geräte etwas hochgeladen haben, in Minuten; 0: nicht nach Uhr. */
  readonly idle: number;
  /** Vor dem Beenden hochladen, was noch aussteht. */
  readonly onQuit: boolean;
}

export const GAP_MINUTES: readonly number[] = [5, 10, 20, 30, 60];
export const IDLE_MINUTES: readonly number[] = [10, 30, 60, 0];

export function readPreferences(storage: VaultStorage): SyncPreferences {
  const stored = (storage.read(SYNC_PREFERENCES_KEY) ?? {}) as Partial<SyncPreferences>;
  const { gap, idle } = stored;
  return {
    gap: GAP_MINUTES.includes(gap!) ? gap! : 10,
    idle: IDLE_MINUTES.includes(idle!) ? idle! : 30,
    onQuit: stored.onQuit !== false,
  };
}
