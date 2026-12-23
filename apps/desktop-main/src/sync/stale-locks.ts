import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { Git } from './git';
import { REMOTE_REF } from './git-place';
import { entryAt } from './replace-file';

/** Git hält diese Sperren sonst nur für Augenblicke. */
export const STALE_LOCK_MS = 5 * 60_000;

/**
 * Sperrdateien von Git, die seit {@link STALE_LOCK_MS} niemand angefasst hat, etwa nach einem
 * Absturz oder Stromausfall. Git räumt sie nie selbst weg und verweigert solange jede Änderung.
 */
export async function staleLocks(git: Git, root: string, now = Date.now()): Promise<string[]> {
  const branch = await git.text(['symbolic-ref', '--quiet', 'HEAD'], { okCodes: [0, 1] });
  const stale: string[] = [];
  for (const name of ['index', 'HEAD', REMOTE_REF, ...(branch === '' ? [] : [branch])]) {
    // In einem weiteren Arbeitsordner (`git worktree`) liegen Index und Branches getrennt.
    const relative = await git.text(['rev-parse', '--git-path', `${name}.lock`]);
    const file = path.resolve(root, relative);
    const entry = await entryAt(file);
    if (entry?.isFile() && now - entry.mtimeMs > STALE_LOCK_MS) stale.push(file);
  }
  return stale;
}

/** Entfernt nur alte Sperren: Eine frische gehört einem Programm, das gerade arbeitet. */
export async function removeStaleLocks(git: Git, root: string): Promise<void> {
  for (const file of await staleLocks(git, root)) await rm(file, { force: true });
}
