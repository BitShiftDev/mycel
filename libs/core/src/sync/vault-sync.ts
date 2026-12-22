import type { IpcInvoke } from '../vault/ipc-vault-adapter';
import type { VaultChange } from '../vault/vault-ipc';

/** Womit ein Vault abgeglichen wird, zum Anzeigen vor dem ersten Mal. */
export interface SyncTarget {
  /** Adresse der Gegenstelle, ohne Zugangsdaten. */
  readonly address: string;
  readonly branch: string;
}

/** Zwei Fassungen einer Datei, die sich nicht ganz zusammenführen ließen. */
export interface SyncConflict {
  /** Die Datei mit der Fassung dieses Geräts. */
  readonly path: string;
  /** Die Fassung des anderen Geräts, vollständig, als eigene Datei daneben. */
  readonly copy: string;
}

/** Eine Datei oder ein Ordner, die nicht übertragen werden. */
export interface SyncSkipped {
  readonly path: string;
  /** `size`: zu groß für übliche Anbieter; `repository`: ein eigenes Git-Repository im Vault. */
  readonly reason: 'size' | 'repository';
}

/** Ergebnis von {@link VaultSyncTransport.prepare}. */
export interface SyncPrepared {
  /** So viele geänderte Dateien dieses Geräts sind neu gesichert. */
  readonly saved: number;
  readonly conflicts: readonly SyncConflict[];
  /** Auf einem Gerät gelöscht, auf dem anderen geändert; die geänderte Fassung bleibt. */
  readonly kept: readonly string[];
  readonly skipped: readonly SyncSkipped[];
}

/** Ergebnis von {@link VaultSyncTransport.apply}. */
export interface SyncApplied {
  /** Was sich dadurch im Vault-Ordner geändert hat. */
  readonly changes: readonly VaultChange[];
  /** Konflikte mit Dateien, die sich erst während des Abgleichs geändert haben. */
  readonly conflicts: readonly SyncConflict[];
}

/**
 * Der Weg, auf dem ein Vault zu den anderen Geräten kommt. Heute ist das Git; die Schnittstelle
 * nennt nichts davon, damit sich der Weg später austauschen lässt. Die Schritte laufen in dieser
 * Reihenfolge, siehe `syncVault`.
 */
export interface VaultSyncTransport {
  target(): Promise<SyncTarget>;
  /** Sichert den Stand dieses Geräts, holt den der anderen und führt beide zusammen. */
  prepare(): Promise<SyncPrepared>;
  /** Übernimmt das Ergebnis in den Vault-Ordner. */
  apply(): Promise<SyncApplied>;
  /** Lädt es hoch; `outdated`, wenn ein anderes Gerät schneller war und alles von vorn beginnt. */
  publish(): Promise<'published' | 'outdated'>;
}

/** Renderer → Main: die Schritte von {@link VaultSyncTransport} für den offenen Vault. */
export const SYNC_CHANNELS = {
  target: 'mycel:sync:target',
  prepare: 'mycel:sync:prepare',
  apply: 'mycel:sync:apply',
  publish: 'mycel:sync:publish',
} as const satisfies Record<keyof VaultSyncTransport, string>;

/** {@link VaultSyncTransport} für den Renderer; die Arbeit macht der Main-Prozess. */
export class IpcVaultSync implements VaultSyncTransport {
  constructor(private readonly invoke: IpcInvoke) {}

  target(): Promise<SyncTarget> {
    return this.invoke(SYNC_CHANNELS.target) as Promise<SyncTarget>;
  }

  prepare(): Promise<SyncPrepared> {
    return this.invoke(SYNC_CHANNELS.prepare) as Promise<SyncPrepared>;
  }

  apply(): Promise<SyncApplied> {
    return this.invoke(SYNC_CHANNELS.apply) as Promise<SyncApplied>;
  }

  publish(): Promise<'published' | 'outdated'> {
    return this.invoke(SYNC_CHANNELS.publish) as Promise<'published' | 'outdated'>;
  }
}
