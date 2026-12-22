import { randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import {
  open,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
  type FileHandle,
} from 'node:fs/promises';
import path from 'node:path';

/** Anfang und Ende der Namen von Zwischendateien. */
export const TEMPORARY_PREFIX = '.mycel-';
export const TEMPORARY_SUFFIX = '.tmp';
const TEMPORARY = /^\.mycel-[0-9a-f-]{36}\.tmp$/;

/**
 * Wartezeiten zwischen den Versuchen, eine gesperrte Datei zu öffnen oder auszutauschen. Unter Windows halten
 * Virenscanner und Cloud-Programme Dateien kurz offen; das löst sich meist sofort.
 */
const RETRY_DELAYS_MS = [20, 60, 150, 300];

/** Ob ein Dateiname zu einer Zwischendatei von {@link writeAtomic} gehört. */
export function isTemporaryName(name: string): boolean {
  return TEMPORARY.test(name);
}

/** Die Datei vor und nach dem Austausch. */
export interface Replacement {
  readonly before: Stats;
  readonly after: Stats;
}

export interface AtomicWriteOptions {
  /** Austauschbar für Tests. */
  readonly rename?: (from: string, to: string) => Promise<void>;
}

function codeOf(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

/**
 * Schreibt eine Datei vollständig unter einem Zwischennamen im selben Ordner und tauscht sie dann
 * aus. Andere Programme, etwa ein Sync, sehen so nie einen halben Stand, und ein Absturz lässt die
 * alte Fassung stehen.
 *
 * Wo ein Austausch etwas zerstören würde (harte Links, fremder Eigentümer) oder nicht geht (Ordner
 * ohne Schreibrecht, dauerhaft gesperrte Datei), schreibt die Funktion direkt in die Datei.
 *
 * @returns die Datei vor und nach dem Austausch; `null`, wenn es keinen gab, weil die Datei neu ist
 * oder direkt beschrieben wurde.
 */
export async function writeAtomic(
  file: string,
  data: string | Uint8Array,
  options: AtomicWriteOptions = {},
): Promise<Replacement | null> {
  const target = await resolveLinks(file);
  const before = await inspect(target, data);
  if (before === 'written') return null;

  const temporary = path.join(
    path.dirname(target),
    `${TEMPORARY_PREFIX}${randomUUID()}${TEMPORARY_SUFFIX}`,
  );
  try {
    await writeSynced(temporary, data, before);
    const move = options.rename ?? rename;
    await retryOn(['EACCES', 'EPERM', 'EBUSY'], () => move(temporary, target));
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    // Ein voller Datenträger würde beim direkten Schreiben auch noch die alte Fassung kosten.
    if (!['EACCES', 'EPERM', 'EBUSY', 'EROFS', 'ENOENT'].includes(codeOf(error) ?? '')) throw error;
    await writeFile(target, data);
    return null;
  }
  return before && { before, after: await stat(target) };
}

/** Symbolische Links bleiben bestehen: Ausgetauscht wird, worauf sie zeigen, auch wenn es fehlt. */
async function resolveLinks(file: string): Promise<string> {
  try {
    return await realpath(file);
  } catch (error) {
    if (codeOf(error) !== 'ENOENT') throw error;
    const link = await readlink(file).catch(() => null);
    return link === null ? file : path.resolve(path.dirname(file), link);
  }
}

/**
 * Sieht sich die vorhandene Datei an; `null`, wenn sie fehlt. Darf sie nicht ausgetauscht werden,
 * bekommt sie den neuen Inhalt gleich hier (`written`). Alles läuft über dieselbe geöffnete Datei,
 * damit niemand sie zwischen Prüfen und Schreiben gegen eine andere tauschen kann. Das Öffnen zum
 * Schreiben achtet zugleich den Schreibschutz, den der Austausch überginge.
 */
async function inspect(
  target: string,
  data: string | Uint8Array,
): Promise<Stats | 'written' | null> {
  let handle: FileHandle;
  try {
    handle = await retryOn(['EPERM', 'EBUSY'], () => open(target, 'r+'));
  } catch (error) {
    if (codeOf(error) === 'ENOENT') return null;
    throw error;
  }
  try {
    const before = await handle.stat();
    if (isReplaceable(before)) return before;
    await handle.truncate(0);
    await handle.writeFile(data);
    return 'written';
  } finally {
    await handle.close();
  }
}

function isReplaceable(before: Stats): boolean {
  if (!before.isFile() || before.nlink > 1) return false;
  const user = process.getuid?.();
  return user === undefined || before.uid === user;
}

async function writeSynced(
  file: string,
  data: string | Uint8Array,
  before: Stats | null,
): Promise<void> {
  const handle = await open(file, 'wx');
  try {
    await handle.writeFile(data);
    if (before) await handle.chmod(before.mode & 0o7777);
    // Ohne das kann nach einem Stromausfall der neue Name auf eine leere Datei zeigen.
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Wiederholt `action`, solange es an einem dieser Fehler scheitert, siehe {@link RETRY_DELAYS_MS}. */
export async function retryOn<T>(codes: readonly string[], action: () => Promise<T>): Promise<T> {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await action();
    } catch (error) {
      if (!codes.includes(codeOf(error) ?? '')) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return action();
}
