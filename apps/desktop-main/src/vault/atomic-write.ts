import { randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import {
  access,
  constants,
  lstat,
  open,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

const PREFIX = '.mycel-';
const SUFFIX = '.tmp';
const TEMPORARY = /^\.mycel-[0-9a-f-]{36}\.tmp$/;

/**
 * Wartezeiten zwischen den Versuchen, eine gesperrte Datei auszutauschen. Unter Windows halten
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
  // Symbolische Links bleiben bestehen: Ausgetauscht wird, worauf sie zeigen.
  const target = await realpath(file).catch((error: unknown) => {
    if (codeOf(error) === 'ENOENT') return file;
    throw error;
  });
  // Ein Link ins Leere: Direkt geschrieben entsteht sein Ziel, statt dass er verschwindet.
  if (target === file && (await lstat(file).catch(() => null))?.isSymbolicLink()) {
    await writeFile(file, data);
    return null;
  }
  const before = await stat(target).catch((error: unknown) => {
    if (codeOf(error) === 'ENOENT') return null;
    throw error;
  });
  // Der Austausch überginge den Schreibschutz der Datei, denn er braucht nur Rechte am Ordner.
  if (before) await access(target, constants.W_OK);
  if (before && !isReplaceable(before)) {
    await writeFile(target, data);
    return null;
  }

  const temporary = path.join(path.dirname(target), `${PREFIX}${randomUUID()}${SUFFIX}`);
  try {
    await writeSynced(temporary, data, before);
    await renameWithRetry(temporary, target, options.rename ?? rename);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    // Ein voller Datenträger würde beim direkten Schreiben auch noch die alte Fassung kosten.
    if (!['EACCES', 'EPERM', 'EBUSY', 'EROFS', 'ENOENT'].includes(codeOf(error) ?? '')) throw error;
    await writeFile(target, data);
    return null;
  }
  return before && { before, after: await stat(target) };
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

async function renameWithRetry(
  from: string,
  to: string,
  move: (from: string, to: string) => Promise<void>,
): Promise<void> {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      await move(from, to);
      return;
    } catch (error) {
      if (!['EACCES', 'EPERM', 'EBUSY'].includes(codeOf(error) ?? '')) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  await move(from, to);
}
