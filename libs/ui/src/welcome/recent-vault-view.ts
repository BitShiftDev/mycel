import type { RecentVault } from '@mycel/core';

/** Wie viele Töne es für Vault-Avatare gibt: `--mycel-vault-tint-1` bis `-6` in `roles.css`. */
export const VAULT_TINT_COUNT = 6;

/** Ab wie vielen Zeichen ein Pfad in der Mitte gekürzt wird. */
const PATH_MAX_LENGTH = 44;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Ein Eintrag der Liste „Zuletzt geöffnet“, fertig für die Anzeige (Bauplan 9.1, Punkt 8). */
export interface RecentVaultView {
  readonly path: string;
  readonly name: string;
  /** Buchstabe im Avatar. */
  readonly initial: string;
  /** Welcher Ton des Avatars, 1 bis {@link VAULT_TINT_COUNT}. */
  readonly tint: number;
  /** Pfad mit `~` für den Heimatordner, in der Mitte gekürzt; der volle steht im Tooltip. */
  readonly shortPath: string;
  /** Wann zuletzt geöffnet in Worten („vor 2 Tagen“). */
  readonly opened: string;
  /** Genaues Datum für den Tooltip der Zeitangabe. */
  readonly openedExact: string;
  /** Der Ordner ist nicht mehr da: Die Karte ist ausgegraut und lässt sich nur entfernen. */
  readonly missing: boolean;
}

/**
 * Was eine Karte mit fehlendem Ordner sagt: der Befund und der nächste Schritt in einem Satz
 * (Bauplan 9.1, Punkt 8; Fehler in Klartext mit nächstem Schritt).
 */
export const MISSING_FOLDER_MESSAGE =
  'Ordner nicht gefunden. Entfernen oder den Ordner wieder bereitstellen.';

/**
 * Der Eintrag für einen Ordner, der aufgeht, aber nicht in der Liste steht (der Nutzer hat ihn
 * im Dialog gewählt): Name aus dem letzten Teil des Pfads, geöffnet „jetzt“.
 */
export function pendingVault(path: string, now = Date.now()): RecentVault {
  const name =
    path
      .split(/[\\/]+/)
      .filter(Boolean)
      .at(-1) ?? path;
  return { path, name, openedAt: now };
}

export interface RecentVaultContext {
  /** Aktuelle Zeit in Millisekunden seit 1970. */
  readonly now: number;
  /** Heimatordner des Nutzers; leer, solange unbekannt (dann bleibt der Pfad, wie er ist). */
  readonly home: string;
  readonly locale?: string;
}

/**
 * Der erste Buchstabe oder die erste Ziffer des Namens in Großschrift; ein Name, der nur aus
 * Zeichen wie `.` oder `_` besteht, nimmt sein erstes Zeichen.
 */
export function vaultInitial(name: string, locale = 'de'): string {
  const trimmed = name.trim();
  const letter = /[\p{L}\p{N}]/u.exec(trimmed)?.[0] ?? Array.from(trimmed)[0];
  return letter ? letter.toLocaleUpperCase(locale) : '?';
}

/** Wählt den Ton des Avatars aus dem Namen; derselbe Name hat immer denselben Ton. */
export function vaultTint(name: string): number {
  let hash = 0;
  for (const char of name) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  return (hash % VAULT_TINT_COUNT) + 1;
}

/**
 * Pfad für die Liste: Der Heimatordner wird `~`, und was länger als {@link PATH_MAX_LENGTH}
 * bleibt, verliert die Mitte (`/…/Notizen/Pilzzucht`). Gekürzt wird nur, was man bei Namen
 * wiedererkennt: Anfang und die letzten Ordner bleiben.
 */
export function shortenPath(path: string, home: string, maxLength = PATH_MAX_LENGTH): string {
  const separator = path.includes('/') || !path.includes('\\') ? '/' : '\\';
  let display = path;
  const base = home.replace(/[\\/]+$/, '');
  if (base !== '') {
    if (path === base) display = '~';
    else if (path.startsWith(base + separator)) display = `~${path.slice(base.length)}`;
  }
  if (display.length <= maxLength) return display;
  const [head = '', ...rest] = display.split(separator);
  for (let keep = Math.min(rest.length - 1, 3); keep >= 1; keep--) {
    const candidate = [head, '…', ...rest.slice(-keep)].join(separator);
    if (candidate.length <= maxLength) return candidate;
  }
  return [head, '…', ...rest.slice(-1)].join(separator);
}

/**
 * „vor 2 Tagen“, „gestern“, „letzte Woche“: grob und ohne Sekundenzähler. Eine Uhr, die vor dem
 * Zeitpunkt steht (ein anderes Gerät, ein Zeitsprung), zählt als „gerade eben“.
 */
export function describeOpened(openedAt: number, now: number, locale = 'de'): string {
  const elapsed = now - openedAt;
  if (elapsed < MINUTE) return 'gerade eben';
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (elapsed < HOUR) return format.format(-Math.floor(elapsed / MINUTE), 'minute');
  if (elapsed < DAY) return format.format(-Math.floor(elapsed / HOUR), 'hour');
  const days = Math.floor(elapsed / DAY);
  if (days < 7) return format.format(-days, 'day');
  if (days < 30) return format.format(-Math.floor(days / 7), 'week');
  if (days < 365) return format.format(-Math.floor(days / 30), 'month');
  return format.format(-Math.floor(days / 365), 'year');
}

export function describeRecentVault(
  vault: RecentVault,
  { now, home, locale = 'de' }: RecentVaultContext,
): RecentVaultView {
  return {
    path: vault.path,
    name: vault.name,
    initial: vaultInitial(vault.name, locale),
    tint: vaultTint(vault.name),
    shortPath: shortenPath(vault.path, home),
    opened: describeOpened(vault.openedAt, now, locale),
    openedExact: new Date(vault.openedAt).toLocaleString(locale, {
      dateStyle: 'long',
      timeStyle: 'short',
    }),
    missing: vault.exists === false,
  };
}
