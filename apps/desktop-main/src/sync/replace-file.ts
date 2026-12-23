import { t } from '@mycel/i18n';
import { randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, rename, rm, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { retryOn, TEMPORARY_PREFIX, TEMPORARY_SUFFIX } from '../vault/atomic-write';

function codeOf(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

/** Der Eintrag selbst, ohne einem Link zu folgen; `null`, wenn er fehlt. */
export async function entryAt(file: string): Promise<Stats | null> {
  try {
    return await lstat(file);
  } catch (error) {
    if (codeOf(error) === 'ENOENT' || codeOf(error) === 'ENOTDIR') return null;
    throw error;
  }
}

/** Ob sich eine Datei zwischen zwei Blicken nicht geändert hat. */
export function isUntouched(before: Stats | null, now: Stats | null): boolean {
  if (!before || !now) return before === now;
  return before.mtimeMs === now.mtimeMs && before.size === now.size && before.ino === now.ino;
}

/**
 * Wirft, wenn der Weg zu einer Datei über einen Link führt. Ein fremder Stand könnte sonst erst
 * einen Link nach außen anlegen und dann durch ihn hindurch Dateien außerhalb des Vaults schreiben.
 */
export async function checkInside(root: string, vaultPath: string): Promise<void> {
  let folder = root;
  for (const part of vaultPath.split('/').slice(0, -1)) {
    folder = path.join(folder, part);
    const entry = await entryAt(folder);
    if (!entry) return;
    if (entry.isSymbolicLink()) throw new Error(t('git.folderIsLink', { folder: part }));
  }
}

/** Setzt eine fertige Datei an ihren Platz; wer dort liest, sieht nie einen halben Stand. */
export async function moveIntoPlace(source: string, target: string): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true });
  try {
    await retryOn(['EACCES', 'EPERM', 'EBUSY'], () => rename(source, target));
  } catch (error) {
    if (codeOf(error) !== 'EXDEV') throw error;
    // Das Git-Verzeichnis liegt auf einem anderen Datenträger als der Vault.
    const near = path.join(
      path.dirname(target),
      `${TEMPORARY_PREFIX}${randomUUID()}${TEMPORARY_SUFFIX}`,
    );
    try {
      await copyFile(source, near);
      await retryOn(['EACCES', 'EPERM', 'EBUSY'], () => rename(near, target));
    } finally {
      await rm(near, { force: true });
    }
  }
}

/** Löscht eine Datei und die Ordner darüber, die dadurch leer sind; so macht es auch Git. */
export async function removeFile(root: string, file: string): Promise<void> {
  await retryOn(['EACCES', 'EPERM', 'EBUSY'], () => rm(file, { force: true }));
  for (let folder = path.dirname(file); folder !== root; folder = path.dirname(folder)) {
    try {
      if ((await readdir(folder)).length > 0) return;
      await rmdir(folder);
    } catch {
      return;
    }
  }
}
