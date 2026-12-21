import type { CachedMetadata, Reference, ReferenceCache } from './cached-metadata';

/**
 * Ruft `cb` für jeden Verweis auf, bis es `true` liefert (`iterateRefs` in `obsidian.d.ts`).
 * Ergebnis: ob abgebrochen wurde.
 */
export function iterateRefs<T extends Reference>(
  refs: readonly T[],
  cb: (ref: T) => boolean | void,
): boolean {
  for (const ref of refs) {
    if (cb(ref) === true) return true;
  }
  return false;
}

/**
 * Wie {@link iterateRefs} über Links und Einbettungen einer Notiz, Links zuerst
 * (`iterateCacheRefs`). Verweise aus der Frontmatter haben keine Position im Text und fehlen.
 */
export function iterateCacheRefs(
  cache: CachedMetadata,
  cb: (ref: ReferenceCache) => boolean | void,
): boolean {
  return iterateRefs(cache.links ?? [], cb) || iterateRefs(cache.embeds ?? [], cb);
}
