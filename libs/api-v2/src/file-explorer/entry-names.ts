import { isReservedName, VaultFile, VaultFolder, type VaultEntry } from '@mycel/core';
import { t } from '@mycel/i18n';

/** In Dateinamen auf einem der Zielsysteme nicht erlaubt. */
const FORBIDDEN_IN_NAMES = /[\\/:*?"<>|]/;
/** In Notiz- und Ordnernamen nicht erlaubt, weil sie Links zerbrechen (Bauplan 7). */
const FORBIDDEN_IN_LINKS = /[#^[\]]/;
/** Die meisten Dateisysteme erlauben höchstens 255 Byte je Name. */
const MAX_NAME_BYTES = 255;

/** Ob für den Eintrag die Zeichen gelten, die Links brechen: Notizen und Ordner. */
export function isLinkable(entry: VaultEntry): boolean {
  return entry instanceof VaultFolder || (entry instanceof VaultFile && entry.extension === 'md');
}

/**
 * Warum `name` für einen Eintrag nicht geht; `null`, wenn er geht. `name` ist der volle Name
 * samt Endung. Die Meldungen sagen, was zu ändern ist, weil sie im Eingabefeld stehen.
 */
export function entryNameProblem(name: string, linkable: boolean): string | null {
  if (name.trim() === '') return t('fileActions.nameEmpty');
  if (name.startsWith('.')) {
    return t('fileActions.nameHidden');
  }
  if (/[. ]$/.test(name)) return t('fileActions.nameEnd');
  const forbidden =
    FORBIDDEN_IN_NAMES.exec(name)?.[0] ??
    (linkable ? FORBIDDEN_IN_LINKS.exec(name)?.[0] : undefined);
  if (forbidden) return t('fileActions.nameForbidden', { character: forbidden });
  if (isReservedName(name)) return t('fileActions.nameReserved', { name });
  if (new TextEncoder().encode(name).length > MAX_NAME_BYTES) return t('fileActions.nameTooLong');
  return null;
}

/** Pfad eines Kindes im Ordner `folder`; der Stamm ist `/`. */
export function childPath(folder: VaultFolder, name: string): string {
  return folder.path === '/' ? name : `${folder.path}/${name}`;
}

/** Das Kind von `folder` mit diesem Namen; Groß- und Kleinschreibung zählt nicht. */
function childNamed(folder: VaultFolder, name: string, ignore?: VaultEntry): VaultEntry | null {
  const lower = name.toLowerCase();
  return (
    folder.children.find((child) => child !== ignore && child.name.toLowerCase() === lower) ?? null
  );
}

/**
 * Warum der Name `name` im Ordner `folder` nicht geht: ungültig oder schon vergeben. Groß- und
 * Kleinschreibung zählt nicht, weil Windows und macOS sie nicht unterscheiden; `ignore` ist der
 * Eintrag, der gerade umbenannt wird.
 */
export function nameProblemIn(
  folder: VaultFolder,
  name: string,
  linkable: boolean,
  ignore?: VaultEntry,
): string | null {
  const problem = entryNameProblem(name, linkable);
  if (problem) return problem;
  const clash = childNamed(folder, name, ignore);
  if (!clash) return null;
  return clash instanceof VaultFolder
    ? t('fileActions.folderExists', { name: clash.name })
    : t('fileActions.fileExists', { name: clash.name });
}

/**
 * Freier Pfad in `folder`: `base`, sonst `base 1`, `base 2` … jeweils mit `suffix` (die Endung
 * samt Punkt, bei Ordnern leer).
 */
export function availableChildPath(folder: VaultFolder, base: string, suffix = ''): string {
  let name = `${base}${suffix}`;
  for (let number = 1; childNamed(folder, name); number++) name = `${base} ${number}${suffix}`;
  return childPath(folder, name);
}
