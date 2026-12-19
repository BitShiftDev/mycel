import type { RecentVault } from '@mycel/core';
import { stat } from 'node:fs/promises';

/**
 * Wie lange die Prüfung eines Ordners höchstens dauert. Ein Netzlaufwerk, das nicht antwortet,
 * soll den Start nicht aufhalten: Wer nicht rechtzeitig antwortet, gilt als vorhanden, und das
 * Öffnen meldet dann den wirklichen Grund (Bauplan 9.1, Punkt 8).
 */
export const FOLDER_CHECK_TIMEOUT_MS = 1000;

/** Der Teil von `fs.stat`, den die Prüfung braucht; Tests setzen eine eigene Fassung ein. */
export type StatFolder = (folder: string) => Promise<{ isDirectory(): boolean }>;

export interface FolderCheckOptions {
  readonly timeoutMs?: number;
  readonly stat?: StatFolder;
}

/**
 * Ob der Pfad noch ein Verzeichnis ist. „Nein“ gibt es nur für das, was sicher heißt, dass hier
 * kein Vault-Ordner mehr liegt: nicht vorhanden (`ENOENT`), ein Teil des Pfads ist keine Ordner
 * (`ENOTDIR`) oder das Ziel ist eine Datei. Jeder andere Fehler (keine Berechtigung, Zeitgrenze)
 * lässt den Eintrag offen, damit das Öffnen den richtigen Grund nennt statt „nicht gefunden“.
 *
 * Eine hängende Anfrage läuft im Hintergrund weiter und hält dabei einen Thread des
 * Dateisystem-Pools; bei höchstens zehn Einträgen bleibt das vertretbar.
 */
export async function folderExists(
  folder: string,
  { timeoutMs = FOLDER_CHECK_TIMEOUT_MS, stat: statFolder = stat }: FolderCheckOptions = {},
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<true>((resolve) => {
    timer = setTimeout(() => resolve(true), timeoutMs);
  });
  const check = statFolder(folder).then(
    (info) => info.isDirectory(),
    (error: unknown) => {
      const code = (error as { code?: unknown } | null)?.code;
      return !(code === 'ENOENT' || code === 'ENOTDIR');
    },
  );
  try {
    return await Promise.race([check, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Ergänzt jeden Eintrag um `exists`; die Ordner werden gleichzeitig geprüft. */
export async function withFolderState(
  vaults: readonly RecentVault[],
  options?: FolderCheckOptions,
): Promise<RecentVault[]> {
  return Promise.all(
    vaults.map(async (vault) => ({ ...vault, exists: await folderExists(vault.path, options) })),
  );
}
