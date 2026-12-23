import { availableChildPath, readCurrent, type VaultChanges, type Workspace } from '@mycel/api-v2';
import { isConflictCopy, VaultFile, VaultFolder, type Vault } from '@mycel/core';
import {
  addEvent,
  changeEvent,
  mergeCalendars,
  parseCalendar,
  removeEvent,
  sharesEvents,
  type EventDraft,
  type EventTarget,
} from '@mycel/core/calendar';
import { inEveryLanguage, newVaultWords, t } from '@mycel/i18n';
import { filesUnder } from '../folder-page/folder-content';
import { nameInVault } from '../inbox/inbox-import';

/** So heißt der Ordner, den Mycel für Kalender anlegt, je Sprache einer. */
const OWN_FOLDER_NAMES = inEveryLanguage(({ calendarFolder }) => calendarFolder);
/** Kalender, in den Mycel eigene Termine schreibt; belegt ein Abo den Namen, folgt eine Nummer. */
const OWN_CALENDAR = new RegExp(
  `^(?:${inEveryLanguage(({ ownCalendar }) => ownCalendar).join('|')})(?: \\d+)?$`,
  'i',
);
/** Ordner, die schon Kalender enthalten können, auch nummerierte wie „03 Kalender“. */
const CALENDAR_NAMES = /^(?:\d{1,3}[\s._-]*)?(?:kalender|calendars?)$/i;

/** Der Ordner oben im Vault, dessen `.ics`-Dateien der Kalender zeigt; `null`, wenn er fehlt. */
export function findCalendarFolder(vault: Vault): VaultFolder | null {
  for (const name of OWN_FOLDER_NAMES) {
    const own = vault.getFolder(name);
    if (own) return own;
  }
  return (
    vault.root.children.find(
      (child): child is VaultFolder =>
        child instanceof VaultFolder && CALENDAR_NAMES.test(child.name),
    ) ?? null
  );
}

export function isCalendarFile(file: VaultFile): boolean {
  return file.extension.toLowerCase() === 'ics';
}

/** Alle Kalender in der Reihenfolge des Dateibaums; jede Datei außer Konfliktkopien ist einer. */
export function calendarFiles(vault: Vault): VaultFile[] {
  const folder = findCalendarFolder(vault);
  return folder ? filesUnder(folder, (file) => isCalendarFile(file) && !isConflictCopy(file)) : [];
}

export interface CalendarImport {
  readonly file: VaultFile;
  /** Ob die Datei neu entstand oder ein vorhandener Kalender die Termine bekam. */
  readonly created: boolean;
  readonly added: number;
  readonly changed: number;
}

/**
 * Legt eine Kalenderdatei als Kopie in den Vault. Gibt es den Kalender schon, erkennbar an einem
 * gemeinsamen Termin oder am Namen, kommen die Termine dort hinein, statt sich zu verdoppeln.
 */
export async function importCalendar(
  vault: Vault,
  workspace: Workspace,
  changes: VaultChanges,
  source: File,
  isSubscribed: (file: VaultFile) => boolean = () => false,
): Promise<CalendarImport> {
  const text = await source.text();
  const { name, eventCount } = parseCalendar(text);
  if (eventCount === 0) throw new Error(t('calendarErrors.noEvents'));
  // Der Name aus der Datei sagt mehr als „basic.ics“; beim zweiten Herunterladen hängt der Browser
  // eine Nummer an.
  const fileName = name ?? source.name.replace(/\.[^.]*$/, '').replace(/ ?\(\d+\)$/, '');
  const { base } = nameInVault(`${fileName}.ics`);

  const existing = await findSameCalendar(vault, workspace, text, base, isSubscribed);
  if (existing) {
    if (isSubscribed(existing.file)) {
      throw new Error(t('calendarErrors.isSubscribed', { name: existing.file.basename }));
    }
    const merged = mergeCalendars(existing.text, text);
    await changes.modify(existing.file, merged.text);
    return { ...merged, file: existing.file, created: false };
  }
  const file = await createCalendar(vault, changes, base, text);
  return { file, created: true, added: eventCount, changed: 0 };
}

/** Legt einen Kalender unter dem nächsten freien Namen an. */
export async function createCalendar(
  vault: Vault,
  changes: VaultChanges,
  base: string,
  text: string,
): Promise<VaultFile> {
  const folder =
    findCalendarFolder(vault) ?? (await changes.createFolder(newVaultWords().calendarFolder));
  return changes.create(availableChildPath(folder, base, '.ics'), text);
}

/** Der Kalender, der mit `text` einen Termin teilt; sonst einer dieses Namens ohne Abo. */
export async function findSameCalendar(
  vault: Vault,
  workspace: Workspace,
  text: string,
  base: string | null,
  isSubscribed: (file: VaultFile) => boolean,
): Promise<{ readonly file: VaultFile; readonly text: string } | null> {
  let sameName: { file: VaultFile; text: string } | null = null;
  for (const file of calendarFiles(vault)) {
    const current = await readCurrent(vault, workspace, file);
    try {
      if (sharesEvents(current, text)) return { file, text: current };
    } catch {
      // Eine beschädigte Datei bleibt, wie sie ist; der Kalender nennt sie dem Nutzer.
      continue;
    }
    const hasName = file.basename.toLowerCase() === base?.toLowerCase();
    // Ein Abo ersetzt seine Datei beim nächsten Abruf; dort ginge ein Import verloren.
    if (hasName && !isSubscribed(file)) sameName = { file, text: current };
  }
  return sameName;
}

/** Ein Termin in einer Kalenderdatei. */
export interface EventPlace extends EventTarget {
  readonly file: VaultFile;
}

/** Speichert einen Termin; ohne `place` als neuen in „Eigene Termine“. Liefert den Kalender. */
export async function saveEvent(
  vault: Vault,
  workspace: Workspace,
  changes: VaultChanges,
  place: EventPlace | null,
  draft: EventDraft,
  isSubscribed: (file: VaultFile) => boolean,
): Promise<VaultFile> {
  if (place) {
    const text = await readCurrent(vault, workspace, place.file);
    await changes.modify(place.file, changeEvent(text, place, draft));
    return place.file;
  }
  const own = calendarFiles(vault).find(
    (file) => OWN_CALENDAR.test(file.basename) && !isSubscribed(file),
  );
  if (!own) {
    return createCalendar(vault, changes, newVaultWords().ownCalendar, addEvent(null, draft));
  }
  await changes.modify(own, addEvent(await readCurrent(vault, workspace, own), draft));
  return own;
}

export async function deleteEvent(
  vault: Vault,
  workspace: Workspace,
  changes: VaultChanges,
  { file, ...target }: EventPlace,
): Promise<void> {
  const text = await readCurrent(vault, workspace, file);
  await changes.modify(file, removeEvent(text, target));
}
