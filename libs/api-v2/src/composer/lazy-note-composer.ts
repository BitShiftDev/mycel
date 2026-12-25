import type { ComposeResult } from './note-composer';

type Composer = typeof import('./note-composer');

/*
 * Zusammenführen und Auslagern. Beides braucht beim Start niemand; der Code dafür lädt erst beim
 * ersten Mal.
 */

export async function mergeNotes(
  ...args: Parameters<Composer['mergeNotes']>
): Promise<ComposeResult> {
  return (await import('./note-composer')).mergeNotes(...args);
}

export async function extractSelection(
  ...args: Parameters<Composer['extractSelection']>
): Promise<ComposeResult> {
  return (await import('./note-composer')).extractSelection(...args);
}
