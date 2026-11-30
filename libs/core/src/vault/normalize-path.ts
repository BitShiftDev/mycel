const ROOT = '/';

/**
 * Normalisiert einen vault-relativen Pfad: Backslashes und mehrfache Schrägstriche werden zu
 * einem `/`, führende und abschließende Schrägstriche entfallen, geschützte Leerzeichen werden
 * zu normalen, und der Text wird Unicode-NFC-normalisiert. Der Vault-Stamm ist `/`.
 */
export function normalizePath(path: string): string {
  const normalized = path
    .replace(/[\\/]+/g, '/')
    .replace(/[  ]/g, ' ')
    .replace(/^\/|\/$/g, '')
    .normalize('NFC');

  return normalized === '' ? ROOT : normalized;
}
