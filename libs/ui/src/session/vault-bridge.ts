import { InjectionToken } from '@angular/core';
import type {
  CloseReport,
  IpcInvoke,
  RecentVault,
  Unsubscribe,
  VaultChange,
  VaultInfo,
  VaultOpenMode,
} from '@mycel/core';

/**
 * Verbindung zum Main-Prozess für den Vault-Zugriff (Bauplan 4.1, Regel 6). Die Renderer-App
 * stellt sie aus `ipcRenderer` bereit; `libs/ui` kennt `electron` nicht (Schichtgrenzen).
 */
export interface VaultBridge {
  /** Lässt den Nutzer einen Ordner wählen, ohne ihn zu öffnen; `null` bei Abbruch. */
  choose(mode: VaultOpenMode): Promise<string | null>;
  /** Öffnet den Vault unter diesem Pfad; er ersetzt den bisher offenen. */
  open(path: string): Promise<VaultInfo>;
  readonly invoke: IpcInvoke;
  onChanged(listener: (changes: VaultChange[]) => void): Unsubscribe;
  /** Die zuletzt geöffneten Vaults, neueste zuerst. */
  recent(): Promise<readonly RecentVault[]>;
  /** Nimmt einen Vault aus der Liste der zuletzt geöffneten. */
  forgetRecent(path: string): Promise<void>;
  /**
   * Setzt einen entfernten Eintrag wieder in die Liste (Rückgängig). Fehlt die Methode, bietet die
   * Startseite beim Entfernen kein Rückgängig an.
   */
  restoreRecent?(vault: RecentVault): Promise<void>;
  /**
   * Zeigt einen Eintrag des Vaults (vault-relativer Pfad, `/` für den Ordner selbst) im
   * Dateimanager des Systems. Fehlt die Methode, gibt es den Menüpunkt nicht.
   */
  reveal?(path: string): Promise<void>;
  /**
   * Öffnet eine Datei des Vaults (vault-relativer Pfad) mit dem Standardprogramm des Systems;
   * Programme und Skripte lehnt der Main-Prozess ab. Fehlt die Methode, enden Klicks auf Formate
   * ohne Ansicht mit einer Meldung, und den Menüpunkt gibt es nicht.
   */
  openInSystem?(path: string): Promise<void>;
  /**
   * Das Fenster soll schließen: Der Handler sichert alles und meldet, ob das gelang. Erst danach
   * schließt der Main-Prozess das Fenster (Bauplan 9.1, Punkt 8).
   */
  onCloseRequest(handler: () => Promise<CloseReport>): Unsubscribe;
  /**
   * Sagt dem Main-Prozess während {@link onCloseRequest}, dass das Sichern noch läuft. Sonst
   * schließt er das Fenster nach einigen Sekunden. Zu anderen Zeiten ohne Wirkung.
   */
  reportCloseProgress?(): void;
  /** Neuer Stand der Updates aus dem Main-Prozess, ungeprüft (`parseUpdateState`). */
  onUpdateChanged?(listener: (state: unknown) => void): Unsubscribe;
}

/** `null`, wenn die App nicht in Electron läuft, etwa im Browser oder in Unit-Tests. */
export const VAULT_BRIDGE = new InjectionToken<VaultBridge | null>('VAULT_BRIDGE', {
  factory: () => null,
});
