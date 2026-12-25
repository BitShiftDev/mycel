import {
  isReservedName,
  normalizePath,
  parseLinktext,
  stripHeading,
  type CachedMetadata,
  type VaultFile,
} from '@mycel/core';
import { t } from '@mycel/i18n';
import { extractMetadata, getFrontMatterInfo, updateFrontMatter } from '@mycel/markdown';
import { mergeTemplateProperties, prepareTemplate } from '../templates/note-template';
import { expandTemplate, type TemplateContext } from '../templates/template-variables';

/** Ziel eines Verweises: Link-Pfad (leer für die eigene Notiz) und Unterpfad mit Raute. */
export interface LinkTarget {
  readonly path: string;
  readonly subpath: string;
}

/** Neues Ziel eines Verweises; `null` lässt ihn, wie er ist. */
export type Retarget = (target: LinkTarget) => LinkTarget | null;

/** `[[Ziel|Alias]]` und `![[Ziel]]`; in Tabellen steht vor dem Strich ein Backslash. */
const WIKI_LINK = /^(!?\[\[)((?:[^\]|\\]|\\(?!\|))*)((?:\\?\|[\s\S]*)?\]\])$/;

function encodeTarget(text: string): string {
  return text.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
}

/** Setzt in einem Verweis, wie er im Text steht, ein neues Ziel ein; Alias und Titel bleiben. */
export function rewriteReference(original: string, target: LinkTarget): string | null {
  const wiki = WIKI_LINK.exec(original);
  if (wiki) return `${wiki[1]}${target.path}${target.subpath}${wiki[3]}`;
  const open = original.lastIndexOf('](');
  if (open < 0 || !original.endsWith(')')) return null;
  const head = original.slice(0, open + 2);
  const rest = original.slice(open + 2, -1).trimStart();
  const angled = rest.startsWith('<');
  const end = angled ? rest.indexOf('>') + 1 : rest.search(/\s|$/);
  const old = rest.slice(angled ? 1 : 0, angled ? end - 1 : end);
  const title = rest.slice(end);
  // Wer die Endung geschrieben hat, behält sie.
  const keepExtension =
    /\.md$/i.test(old.split('#')[0] ?? '') && target.path !== '' && !/\.[^./]+$/.test(target.path);
  const path = keepExtension ? `${target.path}.md` : target.path;
  const next = angled ? `<${path}${target.subpath}>` : encodeTarget(`${path}${target.subpath}`);
  return `${head}${next}${title})`;
}

/**
 * Lenkt die Verweise einer Notiz um: Links und Einbettungen im Text und Wiki-Links in der
 * Frontmatter. Alles andere, auch die Schreibweise der Frontmatter, bleibt unberührt; Verweise
 * in Code zählen nicht.
 */
export function retargetLinks(text: string, retarget: Retarget): string {
  const cache = extractMetadata(text);
  const rewrite = (link: string, original: string): string | null => {
    const next = retarget(parseLinktext(link));
    return next ? rewriteReference(original, next) : null;
  };
  const replacements = [...(cache.links ?? []), ...(cache.embeds ?? [])]
    .flatMap((reference) => {
      const next = rewrite(reference.link, reference.original);
      const { start, end } = reference.position;
      return next === null ? [] : [{ from: start.offset, to: end.offset, next }];
    })
    .sort((a, b) => b.from - a.from);
  let result = text;
  for (const { from, to, next } of replacements) {
    result = result.slice(0, from) + next + result.slice(to);
  }

  const info = getFrontMatterInfo(result);
  if (!info.exists) return result;
  let yaml = result.slice(info.from, info.to);
  for (const reference of cache.frontmatterLinks ?? []) {
    const next = rewrite(reference.link, reference.original);
    if (next !== null) yaml = yaml.split(reference.original).join(next);
  }
  return result.slice(0, info.from) + yaml + result.slice(info.to);
}

/** Text ohne Leerzeilen am Anfang und Leerraum am Ende; die Einrückung der ersten Zeile bleibt. */
function trimBlankLines(text: string): string {
  return text.replace(/^(?:[ \t]*\r?\n)+/, '').trimEnd();
}

/** Ergänzt fehlende Eigenschaften; ändert die Frontmatter nur, wenn wirklich etwas dazukommt. */
function addProperties(text: string, properties: Readonly<Record<string, unknown>>): string {
  let changed = false;
  const next = updateFrontMatter(text, (frontmatter) => {
    const before = JSON.stringify(frontmatter);
    mergeTemplateProperties(frontmatter, properties);
    changed = JSON.stringify(frontmatter) !== before;
  });
  return changed ? next : text;
}

/**
 * Führt den Text zweier Notizen zusammen (Bauplan 5, P4: note-composer): Eigenschaften der Quelle
 * kommen dazu (Listen vereinigt, vorhandene Einzelwerte des Ziels bleiben), ihr Text ans Ende oder
 * an den Anfang. Ist die Frontmatter der Quelle kein gültiges YAML, kommt sie als Text mit, damit
 * nichts verloren geht. Wirft, wenn Eigenschaften dazukämen, die Frontmatter des Ziels aber
 * ungültig ist.
 */
export function mergeNoteText(target: string, source: string, prepend = false): string {
  const prepared = prepareTemplate(source, (text) => text);
  const unreadable = prepared.properties === null && getFrontMatterInfo(source).exists;
  const body = unreadable ? source : prepared.body;
  const properties = prepared.properties ?? {};
  const merged = Object.keys(properties).length > 0 ? addProperties(target, properties) : target;
  const addition = trimBlankLines(body);
  if (addition === '') return merged;

  const info = getFrontMatterInfo(merged);
  const head = merged.slice(0, info.contentStart);
  const content = trimBlankLines(merged.slice(info.contentStart));
  const eol = merged.includes('\r\n') ? '\r\n' : '\n';
  const parts = prepend ? [addition, content] : [content, addition];
  return head + parts.filter((part) => part !== '').join(eol + eol) + eol;
}

/**
 * Text einer ausgelagerten Notiz aus einer Vorlage. Neben den üblichen Variablen setzt
 * `{{content}}` den ausgelagerten Text ein, `{{fromTitle}}` den Namen der Ausgangsnotiz und
 * `{{newTitle}}` den der neuen; ohne `{{content}}` kommt der Text ans Ende.
 */
export function applyComposerTemplate(
  template: string,
  content: string,
  fromTitle: string,
  context: TemplateContext,
): string {
  const expanded = expandTemplate(
    template
      .replace(/\{\{\s*fromTitle\s*\}\}/gi, () => fromTitle)
      .replace(/\{\{\s*newTitle\s*\}\}/gi, () => context.title),
    context,
  );
  const slot = /\{\{\s*content\s*\}\}/i;
  // Zuletzt, damit Platzhalter im ausgelagerten Text stehen bleiben.
  if (slot.test(expanded)) return expanded.split(slot).join(content);
  return mergeNoteText(expanded, content);
}

/** Der Abschnitt unter einer Überschrift, in der `offset` liegt, samt Unterabschnitten. */
export function headingSectionAt(
  text: string,
  offset: number,
): { readonly from: number; readonly to: number; readonly heading: string } | null {
  const headings = extractMetadata(text).headings ?? [];
  let index = -1;
  headings.forEach((heading, i) => {
    if (heading.position.start.offset <= offset) index = i;
  });
  const heading = headings[index];
  if (!heading) return null;
  const next = headings.slice(index + 1).find((item) => item.level <= heading.level);
  const from = heading.position.start.offset;
  const end = next ? next.position.start.offset : text.length;
  return { from, to: from + text.slice(from, end).trimEnd().length, heading: heading.heading };
}

const plainHeading = (heading: string) => stripHeading(heading).toLowerCase();

/**
 * Ob ein Unterpfad (`#Überschrift` oder `#^block`) auf etwas im Bereich `from`–`to` zeigt und mit
 * ihm wandert, etwa beim Auslagern. Kommt eine Überschrift auch außerhalb vor, bleibt der Verweis.
 */
export function movesWithRange(
  cache: CachedMetadata,
  from: number,
  to: number,
): (subpath: string) => boolean {
  const inside = (offset: number) => offset >= from && offset < to;
  const blocks = new Set(
    Object.values(cache.blocks ?? {})
      .filter((block) => inside(block.position.start.offset))
      .map((block) => block.id.toLowerCase()),
  );
  const moved = new Set<string>();
  const staying = new Set<string>();
  for (const heading of cache.headings ?? []) {
    (inside(heading.position.start.offset) ? moved : staying).add(plainHeading(heading.heading));
  }
  return (subpath) => {
    if (subpath.startsWith('#^')) return blocks.has(subpath.slice(2).toLowerCase());
    const wanted = plainHeading(subpath.split('#').at(-1) ?? '');
    return wanted !== '' && moved.has(wanted) && !staying.has(wanted);
  };
}

/** Zeichen, die in Dateinamen oder Wiki-Links nicht gehen. */
const FORBIDDEN = /[\\/:*?"<>|#^[\]]/;
const FORBIDDEN_ALL = new RegExp(FORBIDDEN.source, 'g');

/** Vorschlag für den Namen einer neuen Notiz aus einer Überschrift oder Zeile. */
export function noteNameFromText(text: string): string {
  const line = text.trim().split(/\r?\n/)[0] ?? '';
  return line
    .replace(/^[#>\s]+/, '')
    .replace(FORBIDDEN_ALL, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80)
    .trim();
}

/**
 * Warum ein Name für eine neue Notiz nicht geht; `null`, wenn er geht. `/` legt Ordner an.
 */
export function noteNameProblem(name: string): string | null {
  const parts = name.trim().split('/');
  if (parts.some((part) => part.trim() === '')) return t('noteComposer.nameIncomplete');
  if (parts.some((part) => part.startsWith('.'))) return t('noteComposer.nameHidden');
  const found = parts.map((part) => FORBIDDEN.exec(part)?.[0]).find((char) => char !== undefined);
  if (found) return t('fileActions.nameForbidden', { character: found });
  const reserved = parts.find(isReservedName);
  return reserved === undefined ? null : t('fileActions.nameReserved', { name: reserved.trim() });
}

/** Pfad einer neuen Notiz: ohne `/` im Ordner der Ausgangsnotiz, sonst vom Vault-Stamm aus. */
export function extractedNotePath(name: string, source: VaultFile): string {
  const trimmed = name.trim().replace(/\.md$/i, '');
  const problem = noteNameProblem(trimmed);
  if (problem) throw new Error(problem);
  const folder = source.parent?.path ?? '/';
  const base = trimmed.includes('/') || folder === '/' ? trimmed : `${folder}/${trimmed}`;
  return normalizePath(`${base}.md`);
}
