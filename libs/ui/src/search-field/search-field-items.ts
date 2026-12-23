import { t } from '@mycel/i18n';
import {
  prepareFuzzySearch,
  sortSearchResults,
  type CommandDefinition,
  type SearchResult,
} from '@mycel/api-v2';
import type { SearchExcerpt, SearchHit, TextRange, VaultFile } from '@mycel/core';
import { rankCommands, type CommandMatch } from '../command-palette/command-palette-plugin';
import {
  rankSwitcherItems,
  type SwitcherFile,
  type SwitcherItem,
} from '../switcher/switcher-ranking';

/** Worauf das Suchfeld eingestellt ist. */
export type SearchFilter = 'all' | 'files' | 'notes' | 'pdfs' | 'folders' | 'commands';

export const SEARCH_FILTERS: readonly (readonly [filter: SearchFilter, label: string])[] = [
  ['all', t('searchField.all')],
  ['files', t('views.files')],
  ['notes', t('searchField.notes')],
  ['pdfs', 'PDFs'],
  ['folders', t('searchField.folders')],
  ['commands', t('searchField.commands')],
];

/** Eine Textstelle in einer Notiz oder auf einer Seite eines PDF. */
export interface TextItem {
  readonly kind: 'text';
  readonly path: string;
  readonly title: string;
  readonly folder: string;
  readonly page: number | null;
  readonly text: string;
  readonly matches: readonly TextRange[];
  /** Erster Treffer in der Datei. */
  readonly from: number;
  readonly to: number;
}

export type SearchFieldItem =
  | { readonly kind: 'file'; readonly item: SwitcherItem }
  | {
      readonly kind: 'folder';
      readonly path: string;
      readonly match: SearchResult;
    }
  | { readonly kind: 'command'; readonly match: CommandMatch }
  | TextItem
  /** Führt in die Suchansicht mit allen Treffern. */
  | { readonly kind: 'all-hits'; readonly count: number };

export interface SearchFieldGroup {
  /** Überschrift; `null` für Einträge ohne, etwa „neu anlegen“. */
  readonly title: string | null;
  readonly items: readonly SearchFieldItem[];
  /**
   * Nur unscharfe Treffer im Namen. Sie stehen unter den Textstellen: „statistik“ soll nicht mit
   * einem Befehl beginnen, der die Buchstaben nur irgendwo enthält.
   */
  readonly isVague?: boolean;
}

export interface NameSources {
  readonly files: readonly SwitcherFile[];
  /** Pfade der Ordner ohne den Stamm. */
  readonly folders: readonly string[];
  readonly commands: readonly CommandDefinition[];
  readonly recentFiles: readonly string[];
  readonly recentCommands: readonly string[];
  /** Befehle, die bei leerer Eingabe nach den zuletzt genutzten stehen. */
  readonly suggestedCommands: readonly string[];
}

const NO_MATCH: SearchResult = { score: 0, matches: [] };
const RECENT_COUNT = 6;
const COMMAND_COUNT = 5;
const VAGUE_COUNT = 3;
/** So viel in einer Liste, die nur eine Art zeigt; mehr findet man mit einem weiteren Buchstaben. */
const FULL_COUNT = 50;
const COUNTS_IN_ALL = { files: 6, folders: 3, commands: COMMAND_COUNT, texts: 5 } as const;
/** Davor bleibt so viel Text stehen, dass der Treffer in der Zeile zu sehen ist. */
const LEAD = 40;

function hasExtension(path: string, extension: string): boolean {
  return path.toLowerCase().endsWith(`.${extension}`);
}

function matchesFilter(path: string, filter: SearchFilter): boolean {
  if (filter === 'notes') return hasExtension(path, 'md');
  if (filter === 'pdfs') return hasExtension(path, 'pdf');
  return filter === 'all' || filter === 'files';
}

/** Ob jedes Wort der Eingabe so im Text steht. */
function containsWords(text: string, query: string): boolean {
  const lower = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => lower.includes(word));
}

function nameOf(item: SearchFieldItem): string {
  switch (item.kind) {
    case 'file':
      return item.item.kind === 'file'
        ? item.item.path
        : item.item.kind === 'alias'
          ? item.item.alias
          : '';
    case 'folder':
      return item.path;
    case 'command':
      return item.match.command.name;
    default:
      return '';
  }
}

/** In „Alles“ nur genaue Treffer, wenn es welche gibt, sonst wenige unscharfe. */
function shortGroup(
  title: string,
  items: readonly SearchFieldItem[],
  query: string,
  count: number,
): SearchFieldGroup[] {
  const exact = items.filter((item) => containsWords(nameOf(item), query));
  if (exact.length > 0) return [{ title, items: exact.slice(0, count) }];
  if (items.length === 0) return [];
  return [{ title, items: items.slice(0, VAGUE_COUNT), isVague: true }];
}

function rankFolders(folders: readonly string[], query: string): SearchFieldItem[] {
  if (query === '') {
    return folders.map((path) => ({ kind: 'folder', path, match: NO_MATCH }));
  }
  const search = prepareFuzzySearch(query);
  const found = folders.flatMap((path) => {
    const start = path.lastIndexOf('/') + 1;
    const inName = search(path.slice(start));
    // Wie bei Dateien zählt der eigene Name mehr als die Ordner darüber.
    const match = inName
      ? {
          score: inName.score + 2,
          matches: inName.matches.map(([a, b]): [number, number] => [a + start, b + start]),
        }
      : search(path);
    return match ? [{ kind: 'folder' as const, path, match }] : [];
  });
  sortSearchResults(found);
  return found;
}

/** Dateien, Ordner und Befehle, deren Name passt. */
export function nameGroups(
  sources: NameSources,
  input: string,
  filter: SearchFilter,
): SearchFieldGroup[] {
  const query = input.trim();
  const asCommand = (match: CommandMatch): SearchFieldItem => ({ kind: 'command', match });
  const commands = () => rankCommands(sources.commands, query, sources.recentCommands);
  if (filter === 'commands') return [{ title: null, items: commands().map(asCommand) }];
  if (filter === 'folders') {
    return [{ title: null, items: rankFolders(sources.folders, query).slice(0, FULL_COUNT) }];
  }

  const files = sources.files.filter(({ path }) => matchesFilter(path, filter));
  const ranked = rankSwitcherItems(files, query, sources.recentFiles);
  const isNew = (item: SwitcherItem) => item.kind === 'create';
  const found = ranked
    .filter((item) => !isNew(item))
    .map((item): SearchFieldItem => ({ kind: 'file', item }));
  // „neu anlegen“ legt immer eine Notiz an.
  const create: SearchFieldGroup[] =
    filter === 'pdfs'
      ? []
      : [
          {
            title: null,
            items: ranked.filter(isNew).map((item) => ({ kind: 'file', item })),
          },
        ];

  if (filter === 'files') {
    return [{ title: null, items: found.slice(0, FULL_COUNT) }, ...create];
  }
  if (query === '') {
    if (filter !== 'all') return [{ title: null, items: found.slice(0, FULL_COUNT) }];
    const wanted = [...sources.recentCommands, ...sources.suggestedCommands];
    const byId = new Map(sources.commands.map((command) => [command.id, command]));
    const suggested = [...new Set(wanted)].flatMap((id) => byId.get(id) ?? []);
    return [
      { title: t('searchField.recent'), items: found.slice(0, RECENT_COUNT) },
      {
        title: t('searchField.commands'),
        items: suggested
          .slice(0, COMMAND_COUNT)
          .map((command) => asCommand({ command, match: NO_MATCH })),
      },
    ];
  }
  const { files: fileCount, folders: folderCount, commands: commandCount } = COUNTS_IN_ALL;
  if (filter !== 'all')
    return [...shortGroup(t('searchField.inName'), found, query, 10), ...create];
  return [
    ...shortGroup(t('views.files'), found, query, fileCount),
    ...shortGroup(
      t('searchField.folders'),
      rankFolders(sources.folders, query),
      query,
      folderCount,
    ),
    ...shortGroup(t('searchField.commands'), commands().map(asCommand), query, commandCount),
    ...create,
  ];
}

/** Wie viele verschiedene Wörter der Abfrage in der Textstelle vorkommen. */
function variety({ text, matches }: SearchExcerpt): number {
  return new Set(matches.map(([from, to]) => text.slice(from, to).toLowerCase())).size;
}

function bestExcerpts(excerpts: readonly SearchExcerpt[], count: number): SearchExcerpt[] {
  const rated = excerpts.map((excerpt) => ({ excerpt, words: variety(excerpt) }));
  // `sort` ist stabil: Bei Gleichstand bleibt die Reihenfolge im Text.
  rated.sort((a, b) => b.words - a.words);
  return rated.slice(0, count).map(({ excerpt }) => excerpt);
}

/** Länge von `## `, `- ` oder `- [ ] ` am Anfang einer Zeile. */
function lineMark(text: string): number {
  return /^\s*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?|>\s*)?/.exec(text)?.[0].length ?? 0;
}

function textItem(file: VaultFile, excerpt: SearchExcerpt): TextItem {
  const [first] = excerpt.matches;
  const [from, to] = first ?? [0, 0];
  const isFar = from > LEAD;
  let cut = 0;
  if (isFar) {
    // Steht der Treffer weit hinten in der Zeile, beginnt der Ausschnitt an einem Wort davor.
    const space = excerpt.text.indexOf(' ', from - LEAD);
    cut = space >= 0 && space < from ? space + 1 : from;
  } else if (!excerpt.clippedStart && excerpt.page === undefined) {
    // Das Zeichen einer Überschrift oder Liste sagt im Ausschnitt nichts.
    cut = Math.min(from, lineMark(excerpt.text));
  }
  const lead = isFar || excerpt.clippedStart ? '… ' : '';
  const shift = lead.length - cut;
  return {
    kind: 'text',
    path: file.path,
    title: file.basename,
    folder: file.parent && file.parent.path !== '/' ? file.parent.path : '',
    page: excerpt.page ?? null,
    text: lead + excerpt.text.slice(cut) + (excerpt.clippedEnd ? ' …' : ''),
    matches: excerpt.matches.map(([start, end]) => [start + shift, end + shift]),
    from: excerpt.offset + from,
    to: excerpt.offset + to,
  };
}

/** Textstellen in Notizen und PDFs; Dateien mit den meisten Treffern zuerst. */
export function textGroups(
  hits: readonly SearchHit[],
  filter: SearchFilter,
  getFile: (path: string) => VaultFile | null,
): SearchFieldGroup[] {
  const found = hits
    .flatMap((hit) => {
      const file = hit.matchCount > 0 && matchesFilter(hit.path, filter) ? getFile(hit.path) : null;
      return file ? [{ hit, file }] : [];
    })
    .sort((a, b) => b.hit.matchCount - a.hit.matchCount || b.file.stat.mtime - a.file.stat.mtime);
  const count = filter === 'all' ? COUNTS_IN_ALL.texts : FULL_COUNT;
  const group = (title: string, extension: string, perFile: number): SearchFieldGroup[] => {
    const items = found
      .filter(({ file }) => hasExtension(file.path, extension))
      .slice(0, count)
      .flatMap(({ hit, file }) =>
        bestExcerpts(hit.excerpts, perFile).map((excerpt) => textItem(file, excerpt)),
      )
      .slice(0, count);
    return items.length > 0 ? [{ title, items }] : [];
  };
  const groups = [...group(t('searchField.inNotes'), 'md', 1), ...group('In PDFs', 'pdf', 3)];
  if (groups.length === 0) return [];
  return [...groups, { title: null, items: [{ kind: 'all-hits', count: found.length }] }];
}

/** Namen, dann Textstellen, dann unscharfe Namen; „neu anlegen“ zuletzt. */
export function arrangeGroups(
  names: readonly SearchFieldGroup[],
  texts: readonly SearchFieldGroup[],
): SearchFieldGroup[] {
  const isCreate = ({ items: [first] }: SearchFieldGroup) =>
    first?.kind === 'file' && first.item.kind === 'create';
  const rest = names.filter((group) => !isCreate(group));
  return [
    ...rest.filter((group) => !group.isVague),
    ...texts,
    ...rest.filter((group) => group.isVague),
    ...names.filter(isCreate),
  ].filter(({ items }) => items.length > 0);
}
