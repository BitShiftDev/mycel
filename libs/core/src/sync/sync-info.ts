import type { IpcInvoke } from '../vault/ipc-vault-adapter';
import type { SyncSkipped, SyncTarget } from './vault-sync';

/** So weit zurück zählen Statistiken, die sich auf einen Zeitraum beziehen. */
export const SYNC_STATISTICS_DAYS = 30;

/** Wohin ein Vault geht und unter welchem Namen dieses Gerät dort auftritt. */
export interface SyncPlace {
  readonly target: SyncTarget;
  /** Name dieses Geräts in Konfliktkopien und im Verlauf. */
  readonly device: string;
}

/** Ein Gerät, das zum gemeinsamen Stand beigetragen hat. */
export interface SyncDevice {
  readonly name: string;
  /** Wann es zuletzt Änderungen gesichert hat, in Millisekunden. */
  readonly lastChange: number;
  /** So oft hat es in den letzten {@link SYNC_STATISTICS_DAYS} Tagen Änderungen gesichert. */
  readonly recentChanges: number;
}

export interface SyncStatistics {
  /** Dateien im gemeinsamen Stand und ihre Größe. */
  readonly files: number;
  readonly bytes: number;
  /** Platz, den alle früheren Fassungen auf diesem Rechner brauchen. */
  readonly historyBytes: number;
  /** Geänderte Dateien, die noch nicht auf dem Server sind; `null` vor dem ersten Abgleich. */
  readonly pending: number | null;
  readonly skipped: readonly SyncSkipped[];
  /** Zuletzt aktive Geräte zuerst, nach dem Stand des letzten Abgleichs. */
  readonly devices: readonly SyncDevice[];
}

/** Auskünfte zum Sync des offenen Vaults. Nichts davon geht ins Netz oder stört einen Abgleich. */
export interface VaultSyncInfo {
  place(): Promise<SyncPlace>;
  /** Liest das ganze Repository; nur für Vaults, deren Ziel der Nutzer bestätigt hat. */
  statistics(): Promise<SyncStatistics>;
  /** Benennt dieses Gerät für diesen Vault; leer gilt wieder der Name des Rechners. */
  setDevice(name: string): Promise<string>;
}

export const SYNC_INFO_CHANNELS = {
  place: 'mycel:sync-info:place',
  statistics: 'mycel:sync-info:statistics',
  setDevice: 'mycel:sync-info:set-device',
} as const satisfies Record<keyof VaultSyncInfo, string>;

/** {@link VaultSyncInfo} für den Renderer; die Arbeit macht der Main-Prozess. */
export class IpcVaultSyncInfo implements VaultSyncInfo {
  constructor(private readonly invoke: IpcInvoke) {}

  place(): Promise<SyncPlace> {
    return this.invoke(SYNC_INFO_CHANNELS.place) as Promise<SyncPlace>;
  }

  statistics(): Promise<SyncStatistics> {
    return this.invoke(SYNC_INFO_CHANNELS.statistics) as Promise<SyncStatistics>;
  }

  setDevice(name: string): Promise<string> {
    return this.invoke(SYNC_INFO_CHANNELS.setDevice, name) as Promise<string>;
  }
}
