/**
 * Wie sich eine Installation selbst ersetzt, je System verschieden. `UpdateInstaller` kümmert sich
 * um Prüfung, Download und Reihenfolge und ruft diese Schritte auf.
 */
export interface InstallTarget {
  /** Wohin das Paket geladen wird; der Name steht fest, damit Reste nach einem Absturz auffindbar sind. */
  readonly downloadPath: string;
  /** Ordner, in den geschrieben wird, für die Fehlermeldung. */
  readonly folder: string;
  /** Ob Mycel dort schreiben darf. */
  isWritable(): Promise<boolean>;
  /**
   * Setzt das geprüfte Paket an die Stelle der laufenden Version. Scheitert ein Schritt, liegt dort
   * weiter die alte.
   */
  install(): Promise<void>;
  /** Räumt die Sicherung der alten Version weg, sobald die neue läuft. */
  removeBackup(): Promise<void>;
  /** Startet die Installation neu, sobald dieser Prozess beendet ist. */
  relaunchAfterExit(): void;
}
