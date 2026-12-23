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
import { currentLanguage, t } from '@mycel/i18n';
import type { CorePluginContext } from '../session/core-plugin';

export interface TagItem {
  /** Ohne Raute. */
  readonly tag: string;
  readonly count: number;
  readonly match: SearchResult;
}

const TAG_TRIGGER = /(?:^|[\s(])#([\p{L}\p{N}_/-]*)$/u;
const NO_MATCH: SearchResult = { score: 0, matches: [] };

/**
 * Findet einen angefangenen Tag im Text vor dem Cursor. Eine einzelne Raute am Zeilenanfang wird
 * meist eine Überschrift und zählt erst mit dem ersten Buchstaben.
 * @returns Abstand des Namens vom Zeilenanfang, also hinter `#`, und der Name bis zum Cursor.
 */
export function findTagTrigger(textBefore: string): { offset: number; query: string } | null {
  const query = TAG_TRIGGER.exec(textBefore)?.[1];
  if (query === undefined || (query === '' && textBefore.trim() === '#')) return null;
  return { offset: textBefore.length - query.length, query };
}

/** Ordnet die Tags des Vaults: ohne Eingabe nach Häufigkeit, sonst nach dem Treffer. */
export function rankTags(tags: Readonly<Record<string, number>>, query: string): TagItem[] {
  const search = query === '' ? () => NO_MATCH : prepareFuzzySearch(query);
  const items = Object.entries(tags)
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, currentLanguage()))
    .flatMap(([name, count]): TagItem[] => {
      const tag = name.replace(/^#/, '');
      const match = search(tag);
      return match ? [{ tag, count, match }] : [];
    });
  if (query !== '') sortSearchResults(items);
  // Ist der Tag fertig getippt, soll Eingabe eine neue Zeile beginnen.
  return items.length === 1 && items[0]?.tag === query ? [] : items;
}

/** Vorschläge nach `#`: die Tags, die es im Vault schon gibt. */
export class TagSuggest extends EditorSuggest<TagItem> {
  override readonly worksInCells = true;

  constructor(private readonly core: CorePluginContext) {
    super(core.workbench);
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('templates.insert') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  onTrigger(view: MarkdownView, cursor: number): EditorSuggestTrigger | null {
    const { state } = view.editorView;
    const line = state.doc.lineAt(cursor);
    const trigger = findTagTrigger(line.text.slice(0, cursor - line.from));
    if (!trigger || !isProseAt(state, cursor, { properties: false })) return null;
    return { from: line.from + trigger.offset, to: cursor, query: trigger.query };
  }

  protected getSuggestions({ query }: EditorSuggestContext): TagItem[] {
    return rankTags(this.core.metadataCache.getTags(), query);
  }

  protected renderSuggestion({ tag, count, match }: TagItem, el: HTMLElement): void {
    const { ownerDocument } = el;
    el.classList.add('mod-complex');
    const contentEl = ownerDocument.createElement('div');
    contentEl.className = 'suggestion-content';
    const titleEl = ownerDocument.createElement('div');
    titleEl.className = 'suggestion-title';
    renderMatches(titleEl, tag, match.matches);
    contentEl.append(titleEl);
    const auxEl = ownerDocument.createElement('div');
    auxEl.className = 'suggestion-aux';
    auxEl.textContent = String(count);
    el.append(contentEl, auxEl);
  }

  protected selectSuggestion({ tag }: TagItem, _event: unknown, context: EditorSuggestContext) {
    const { editorView } = context.view;
    const { doc } = editorView.state;
    const after = doc.sliceString(context.to, doc.lineAt(context.to).to);
    const rest = /^[\p{L}\p{N}_/-]*/u.exec(after)?.[0].length ?? 0;
    // Das Leerzeichen beendet den Tag, sofern nicht schon eines folgt.
    const insert = /^\s/.test(after.slice(rest)) ? tag : `${tag} `;
    editorView.dispatch({
      changes: { from: context.from, to: context.to + rest, insert },
      selection: { anchor: context.from + tag.length + 1 },
      userEvent: 'input.complete',
      scrollIntoView: true,
    });
  }
}
