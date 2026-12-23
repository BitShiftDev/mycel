import { t } from '@mycel/i18n';

/** Ein Ordner auf der Festplatte und was im Bericht an seiner Stelle steht. */
export interface RedactedFolder {
  readonly path: string;
  readonly replacement: string;
}

export interface RedactOptions {
  /** Absolute Ordner, etwa der Vault (`<Vault>`) und der Heimatordner (`~`). */
  readonly folders?: readonly RedactedFolder[];
  /**
   * Vault-relative Pfade aller Dateien; Pfade, Dateinamen, Namen ohne Endung und Ordnernamen fallen
   * weg.
   */
  readonly files?: readonly string[];
}

/**
 * Endungen, deren Dateinamen im Bericht nichts verloren haben, auch wenn die Datei nicht (mehr) im
 * Vault liegt. Technische Dateien wie `main.js`, `manifest.json` oder `data.json` bleiben stehen,
 * weil sie beim Nachvollziehen helfen und nichts über den Nutzer sagen.
 */
const PRIVATE_EXTENSIONS = [
  'md',
  'markdown',
  'canvas',
  'base',
  'pdf',
  'txt',
  'png',
  'jpe?g',
  'gif',
  'webp',
  'avif',
  'bmp',
  'svg',
  'heic',
  'mp3',
  'wav',
  'm4a',
  'ogg',
  'flac',
  'webm',
  'mp4',
  'mov',
  'mkv',
  'docx?',
  'xlsx?',
  'pptx?',
  'odt',
  'ods',
  'odp',
  'csv',
  'epub',
];

/** Namen ohne Endung, die kürzer sind, ersetzt die Funktion nicht: Sie träfe fast jedes Wort. */
const MIN_NAME_LENGTH = 3;

const NAME_CHAR = String.raw`[\p{L}\p{N}_]`;
// check:texts Daten: Zeichen, an denen ein Pfad endet.
const PATH_STOP = String.raw`\s'"„“”‚‘’()<>:*?|`;

const POSIX_FOLDERS = new RegExp(
  String.raw`(^|[^\w.<>/:~])((?:~|<\p{L}+>)?/)((?:[^${PATH_STOP}/]+/)+)`,
  'gu',
);
const WINDOWS_FOLDERS = new RegExp(
  String.raw`(^|[^\w])([A-Za-z]:\\)((?:[^${PATH_STOP}\\]+\\)+)`,
  'gu',
);
const PRIVATE_FILE_NAMES = new RegExp(
  String.raw`(?<![\w<>])[^${PATH_STOP}/\\]+\.(${PRIVATE_EXTENSIONS.join('|')})(?!${NAME_CHAR})`,
  'giu',
);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceAllIgnoringCase(text: string, search: string, replacement: string): string {
  return text.replace(new RegExp(escapeRegExp(search), 'gi'), () => replacement);
}

/** Der Ordner, wie er in Meldungen vorkommen kann: mit `/` oder `\` getrennt, auch in URLs. */
function folderVariants(path: string): string[] {
  const trimmed = path.replace(/[\\/]+$/, '');
  if (trimmed.length < 2) return [];
  const variants = new Set([
    trimmed,
    trimmed.replaceAll('\\', '/'),
    trimmed.replaceAll('/', '\\'),
    encodeURI(trimmed.replaceAll('\\', '/')),
  ]);
  return [...variants].sort((a, b) => b.length - a.length);
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1) : '';
}

function fileCandidates(files: readonly string[]): Map<string, string> {
  const candidates = new Map<string, string>();
  for (const path of files) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    const extension = extensionOf(name);
    const replacement = extension
      ? `${t('issueReport.hiddenFile')}.${extension}`
      : t('issueReport.hiddenFile');
    candidates.set(path, replacement);
    candidates.set(name, replacement);
    for (const folder of path.split('/').slice(0, -1)) {
      if (folder.trim().length >= MIN_NAME_LENGTH && !candidates.has(folder)) {
        candidates.set(folder, t('issueReport.hiddenFolder'));
      }
    }
    const stem = extension ? name.slice(0, -(extension.length + 1)) : name;
    if (stem.trim().length >= MIN_NAME_LENGTH && !candidates.has(stem)) {
      candidates.set(stem, t('issueReport.hiddenName'));
    }
  }
  return candidates;
}

function redactFiles(text: string, files: readonly string[]): string {
  if (files.length === 0) return text;
  const lower = text.toLowerCase();
  // Nur Namen, die überhaupt vorkommen, kosten einen regulären Ausdruck; bei 10.000 Notizen
  // sind das wenige.
  const present = [...fileCandidates(files)]
    .filter(([candidate]) => lower.includes(candidate.toLowerCase()))
    .sort(([a], [b]) => b.length - a.length);
  let result = text;
  for (const [candidate, replacement] of present) {
    const pattern = new RegExp(
      `(?<!${NAME_CHAR})${escapeRegExp(candidate)}(?!${NAME_CHAR})`,
      'giu',
    );
    result = result.replace(pattern, () => replacement);
  }
  return result;
}

/**
 * Entfernt aus freiem Text eines Fehlerberichts, was über den Nutzer etwas verrät (Bauplan 9.2,
 * Zeile 5: „Vault-Pfad, Notiznamen und Inhalte bleiben draußen“): bekannte Ordner, Pfade und Namen
 * aus dem Vault, die Ordner jedes anderen absoluten Pfads (der letzte Teil bleibt, damit
 * Stacktraces lesbar bleiben) und Dateinamen mit Endungen von Notizen, Bildern und Dokumenten.
 *
 * Lieber zu viel als zu wenig: Ein Wort, das zufällig wie eine Notiz heißt, wird mit ersetzt. Der
 * Bericht wird vor dem Senden angezeigt und lässt sich dort korrigieren.
 */
export function redactPrivate(text: string, options: RedactOptions = {}): string {
  let result = text;
  const folders = [...(options.folders ?? [])].sort((a, b) => b.path.length - a.path.length);
  for (const folder of folders) {
    for (const variant of folderVariants(folder.path)) {
      result = replaceAllIgnoringCase(result, variant, folder.replacement);
    }
  }
  result = redactFiles(result, options.files ?? []);
  result = result.replace(POSIX_FOLDERS, (_match, before: string, root: string) => {
    return `${before}${root}…/`;
  });
  result = result.replace(WINDOWS_FOLDERS, (_match, before: string, root: string) => {
    return `${before}${root}…\\`;
  });
  const hidden = t('issueReport.hiddenFile');
  return result.replace(
    PRIVATE_FILE_NAMES,
    (_match, extension: string) => `${hidden}.${extension}`,
  );
}
