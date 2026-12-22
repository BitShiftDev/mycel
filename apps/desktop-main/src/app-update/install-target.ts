import type { UpdateInstallError } from '@mycel/core';

/** Ein Fehler, den der Nutzer mit seinem eigenen Text sieht. */
export class InstallFailure extends Error {
  constructor(readonly detail: UpdateInstallError) {
    super(detail.code);
  }
}

/** Platz, der in einem Ordner frei sein muss. */
export interface SpaceRequirement {
  readonly folder: string;
  readonly bytes: number;
}

/**
 * Wie sich eine Installation selbst ersetzt, je System verschieden. `UpdateInstaller` kümmert sich
 * um Prüfung, Download und Reihenfolge und ruft diese Schritte auf.
 */
export interface InstallTarget {
  /** Wohin das Paket geladen wird; der Name steht fest, damit Reste nach einem Absturz auffindbar sind. */
  readonly downloadPath: string;
  /** Ordner der Installation, für die Fehlermeldung. */
  readonly folder: string;
  /**
   * Ob nach dem Ende von Mycel noch ein anderes Programm installiert. Mycel ist dann eine Weile zu,
   * und das soll man vorher wissen.
   */
  readonly installsAfterExit: boolean;
  /** Ob Mycel diese Installation ersetzen darf. */
  isWritable(): Promise<boolean>;
  /** Was vor dem Download und direkt vor dem Installieren frei sein muss. */
  requiredSpace(stage: 'download' | 'install', packageSize: number): readonly SpaceRequirement[];
  /** Legt den Ordner für {@link downloadPath} an, wenn es ihn noch nicht gibt. */
  prepareDownload(): Promise<void>;
  /**
   * Setzt das geprüfte Paket an die Stelle der laufenden Version. Scheitert der Aufruf, liegt dort
   * weiter die alte. Übernimmt ein anderes Programm ({@link installsAfterExit}), liefert er dessen
   * PID; es startet Mycel mit `restart` danach auch neu.
   */
  install(restart: boolean): Promise<number | null>;
  /** Räumt auf, was nur bis zum ersten Start der neuen Version gebraucht wird. */
  cleanUp(): Promise<void>;
  /** Startet die Installation neu, sobald dieser Prozess beendet ist. */
  relaunchAfterExit(): void;
}
