import type { VaultAdapter } from './vault-adapter';

/**
 * IPC-Vertrag zwischen Renderer und Main-Prozess für den Vault-Zugriff (Bauplan 4.1, Regel 6).
 * Beide Seiten importieren diese Namen, damit sich Kanäle und Methoden nicht auseinanderleben.
 */
export const VAULT_CHANNELS = {
  /**
   * Renderer → Main: Ordnerdialog für einen Vault; das Argument ({@link VaultOpenMode}) bestimmt,
   * wie er sich erklärt. Liefert den Pfad oder `null` bei Abbruch und öffnet noch nichts, damit
   * der Renderer vorher den offenen Vault sichern kann.
   */
  choose: 'mycel:vault:choose',
  /** Renderer → Main: den Vault unter einem Pfad öffnen; er ersetzt den offenen des Fensters. */
  open: 'mycel:vault:open',
  /** Renderer → Main: eine Methode des {@link VaultAdapter} aufrufen. */
  call: 'mycel:vault:call',
  /** Main → Renderer: Änderungen auf der Festplatte, gesammelt als {@link VaultChange}[]. */
  changed: 'mycel:vault:changed',
  /** Renderer → Main: die zuletzt geöffneten Vaults, neueste zuerst ({@link RecentVault}[]). */
  recent: 'mycel:vault:recent',
  /** Renderer → Main: einen Vault aus der Liste der zuletzt geöffneten entfernen (Pfad). */
  forgetRecent: 'mycel:vault:forget-recent',
  /**
   * Renderer → Main: einen eben entfernten Eintrag ({@link RecentVault}) wieder einsetzen, an die
   * Stelle, die sein Zeitpunkt vorgibt (Rückgängig beim Entfernen, Bauplan 9.1, Punkt 8).
   */
  restoreRecent: 'mycel:vault:restore-recent',
  /**
   * Renderer → Main: einen Eintrag des Vaults im Dateimanager des Systems zeigen (vault-relativer
   * Pfad; `/` öffnet den Vault-Ordner). Der Renderer nennt nie einen absoluten Pfad: Der
   * Main-Prozess löst ihn im Vault auf und lehnt alles ab, was hinausführt.
   */
  reveal: 'mycel:vault:reveal',
  /**
   * Renderer → Main: eine Datei des Vaults mit dem Standardprogramm des Systems öffnen
   * (vault-relativer Pfad), etwa ein Format ohne Ansicht in Mycel. Wie bei {@link reveal} löst der
   * Main-Prozess den Pfad selbst im Vault auf; Ordner und ausführbare Dateien
   * (`isExecutableFile`) lehnt er ab. Scheitert das System, kommt sein Grund als Fehler.
   */
  openInSystem: 'mycel:vault:open-in-system',
  /** Main → Renderer: Das Fenster soll schließen; erst sichern, dann {@link closeReady} melden. */
  closeRequest: 'mycel:window:close-request',
  /**
   * Renderer → Main: Das Sichern dauert noch, etwa weil der Sync hochlädt. Der Main-Prozess wartet
   * danach von vorn; bleibt die Meldung aus, gilt der Renderer als hängengeblieben.
   */
  closeProgress: 'mycel:window:close-progress',
  /** Renderer → Main: Alles ist gesichert, das Fenster darf schließen ({@link CloseReport}). */
  closeReady: 'mycel:window:close-ready',
} as const;

/**
 * Wie der Ordnerdialog beim Öffnen auftritt: `open` für einen vorhandenen Vault, `create` für
 * einen neuen. Ein Vault ist ein gewöhnlicher Ordner; `create` bietet das Anlegen eines Ordners an
 * und sagt es im Dialog (Bauplan 9.1, Punkt 3, Befund 6).
 */
export type VaultOpenMode = 'open' | 'create';

/** Ein Eintrag der Liste zuletzt geöffneter Vaults (Bauplan 9.1, Punkt 8). */
export interface RecentVault {
  /** Absoluter Pfad des Vault-Ordners. */
  readonly path: string;
  /** Ordnername, wie er angezeigt wird. */
  readonly name: string;
  /** Zeitpunkt des letzten Öffnens, Millisekunden seit 1970. */
  readonly openedAt: number;
  /**
   * Ob der Ordner beim Abruf noch ein Verzeichnis war. Nur der Kanal {@link VAULT_CHANNELS.recent}
   * setzt es, und nur für die Anzeige: `vaults.json` im Profil speichert es nie (es wäre beim
   * nächsten Start veraltet). Fehlt es, gilt der Eintrag als vorhanden; ein Ordner, der nicht
   * rechtzeitig antwortet (Netzlaufwerk), ebenso (Bauplan 9.1, Punkt 8).
   */
  readonly exists?: boolean;
}

/** Antwort des Renderers auf {@link VAULT_CHANNELS.closeRequest}. */
export interface CloseReport {
  /** Klartext, wenn das Sichern scheiterte; der Main-Prozess fragt dann nach. */
  readonly error?: string;
}

/** Methoden des {@link VaultAdapter}, die über IPC erreichbar sind. */
export const VAULT_METHODS = [
  'read',
  'readBinary',
  'write',
  'writeBinary',
  'stat',
  'list',
  'mkdir',
  'rename',
  'trash',
] as const satisfies readonly (keyof VaultAdapter)[];

export type VaultMethod = (typeof VAULT_METHODS)[number];

export function isVaultMethod(name: unknown): name is VaultMethod {
  return typeof name === 'string' && (VAULT_METHODS as readonly string[]).includes(name);
}

/** Der geöffnete Vault, wie ihn der Main-Prozess meldet. */
export interface VaultInfo {
  /** Absoluter Pfad des Vault-Ordners auf der Festplatte. */
  readonly root: string;
  /** Ordnername, zugleich der angezeigte Vault-Name. */
  readonly name: string;
  /**
   * Anfang der Ressourcen-URLs dieses Vaults (siehe `resourceUrl`); fehlt ohne Main-Prozess,
   * etwa in Unit-Tests.
   */
  readonly resourceBase?: string;
  /** Name dieses Rechners, für die Namen von Konfliktkopien. */
  readonly device?: string;
}

/**
 * Eine Änderung im Vault, die nicht unbedingt von der App selbst stammt (Bauplan 5: Dateien
 * beobachten). Umbenennungen kommen als `delete` plus `create`, weil das Dateisystem sie so meldet.
 */
export interface VaultChange {
  readonly type: 'create' | 'update' | 'delete';
  /** Vault-relativer, normalisierter Pfad. */
  readonly path: string;
}
