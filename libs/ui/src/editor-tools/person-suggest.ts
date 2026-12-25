import {
  EditorSuggest,
  prepareFuzzySearch,
  renderMatches,
  sortSearchResults,
  type EditorSuggestContext,
  type EditorSuggestTrigger,
  type MarkdownView,
  type SearchResult,
} from '@mycel/api-v2';
import { isProseAt } from '@mycel/api-v2/editor-tools';
import { currentProfile, t, textComparer } from '@mycel/i18n';
import { isExcluded, templatePaths } from '../folder-page/open-tasks';
import type { CorePluginContext } from '../session/core-plugin';
import { PeopleIndex, type KnownPerson } from './people-index';

export interface PersonItem {
  readonly person: KnownPerson;
  /** Name oder Alias, auf den die Eingabe passt. */
  readonly name: string;
  readonly match: SearchResult;
}

/** Wie bei den Zuständigen: Vor dem `@` steht kein Buchstabe, sonst wäre es eine Adresse. */
const PERSON_TRIGGER = /(?:^|[\s(,;:>|])@((?:\p{L}[\p{L}\p{N}_.-]*(?: [\p{L}\p{N}_.-]*)?)?)$/u;
const NO_MATCH: SearchResult = { score: 0, matches: [] };

/**
 * Findet einen angefangenen Namen im Text vor dem Cursor.
 * @returns Abstand des `@` vom Zeilenanfang und der Name bis zum Cursor.
 */
export function findPersonTrigger(textBefore: string): { offset: number; query: string } | null {
  const query = PERSON_TRIGGER.exec(textBefore)?.[1];
  return query === undefined ? null : { offset: textBefore.length - query.length - 1, query };
}

/** Ob ein Wort im Namen so beginnt. */
function hasWordWith(name: string, start: string): boolean {
  return ` ${name}`.toLowerCase().includes(` ${start}`);
}

/**
 * Ordnet Personen: ohne Eingabe nach Zahl ihrer Aufgaben, sonst nach dem Treffer. Passt der Anfang
 * keines Namens, zählen auch ähnliche, denn dann ist es vermutlich ein Tippfehler.
 */
export function rankPeople(people: readonly KnownPerson[], query: string): PersonItem[] {
  const wanted = query.toLowerCase();
  const compare = textComparer();
  const search = query === '' ? () => NO_MATCH : prepareFuzzySearch(query);
  const found = [...people]
    .sort((a, b) => b.count - a.count || compare(a.name, b.name))
    .flatMap((person): PersonItem[] => {
      const items = [person.name, ...person.aliases].flatMap((name) => {
        const match = search(name);
        return match ? [{ person, name, match }] : [];
      });
      const item = items.find(({ name }) => hasWordWith(name, wanted)) ?? items[0];
      return item ? [item] : [];
    });
  const exact = found.filter(({ name }) => hasWordWith(name, wanted));
  // Hinter einem Leerzeichen geht meist schon der Satz weiter; dort ist Ähnliches nur im Weg.
  const items = exact.length > 0 || query.includes(' ') ? exact : found;
  if (query !== '') sortSearchResults(items);
  // Steht der Name fertig da, soll Eingabe eine neue Zeile beginnen.
  const isDone = items.length === 1 && items[0]!.person.mention.toLowerCase() === `@${wanted}`;
  return isDone ? [] : items;
}

/**
 * Vorschläge nach `@`, wenn das Profil Zuständige kennt: alle, die schon in Aufgaben stehen oder
 * eine eigene Notiz haben. Ein Tippfehler legte sonst unbemerkt eine zweite Person an.
 */
export class PersonSuggest extends EditorSuggest<PersonItem> {
  override readonly worksInCells = true;
  private readonly index: PeopleIndex;

  constructor(private readonly core: CorePluginContext) {
    super(core.workbench);
    this.index = new PeopleIndex(core.vault, core.metadataCache);
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('templates.insert') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  onTrigger(view: MarkdownView, cursor: number): EditorSuggestTrigger | null {
    if (!currentProfile().features.assignees) return null;
    const { state } = view.editorView;
    const line = state.doc.lineAt(cursor);
    const trigger = findPersonTrigger(line.text.slice(0, cursor - line.from));
    if (!trigger || !isProseAt(state, cursor, { properties: false })) return null;
    return { from: line.from + trigger.offset, to: cursor, query: trigger.query };
  }

  protected async getSuggestions({ query }: EditorSuggestContext): Promise<PersonItem[]> {
    const templates = templatePaths(this.core.workbench.config);
    return rankPeople(await this.index.all((path) => isExcluded(path, templates)), query);
  }

  protected renderSuggestion({ person, name, match }: PersonItem, el: HTMLElement): void {
    const { ownerDocument } = el;
    el.classList.add('mod-complex');
    const contentEl = ownerDocument.createElement('div');
    contentEl.className = 'suggestion-content';
    const titleEl = ownerDocument.createElement('div');
    titleEl.className = 'suggestion-title';
    renderMatches(titleEl, name, match.matches);
    contentEl.append(titleEl);
    if (name !== person.name) {
      const noteEl = ownerDocument.createElement('div');
      noteEl.className = 'suggestion-note';
      noteEl.textContent = person.name;
      contentEl.append(noteEl);
    }
    el.append(contentEl);
    if (person.count === 0) return;
    const auxEl = ownerDocument.createElement('div');
    auxEl.className = 'suggestion-aux';
    auxEl.textContent = String(person.count);
    el.append(auxEl);
  }

  protected selectSuggestion(
    { person }: PersonItem,
    _event: unknown,
    context: EditorSuggestContext,
  ): void {
    const { editorView } = context.view;
    const { doc } = editorView.state;
    const after = doc.sliceString(context.to, doc.lineAt(context.to).to);
    const rest = /^[\p{L}\p{N}_-]*/u.exec(after)?.[0].length ?? 0;
    const { mention } = person;
    // Das Leerzeichen beendet den Namen, sofern nicht schon eines folgt.
    const insert = /^\s/.test(after.slice(rest)) ? mention : `${mention} `;
    editorView.dispatch({
      changes: { from: context.from, to: context.to + rest, insert },
      selection: { anchor: context.from + mention.length + 1 },
      userEvent: 'input.complete',
      scrollIntoView: true,
    });
  }
}
