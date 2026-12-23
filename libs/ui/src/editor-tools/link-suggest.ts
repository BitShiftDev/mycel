import {
  EditorSuggest,
  parseFrontMatterAliases,
  prepareFuzzySearch,
  renderMatches,
  sortSearchResults,
  stripHeadingForLink,
  type EditorSuggestContext,
  type EditorSuggestTrigger,
  type HeadingCache,
  type MarkdownView,
  type SearchResult,
} from '@mycel/api-v2';
import { isProseAt } from '@mycel/api-v2/editor-tools';
import type { VaultFile } from '@mycel/core';
import { t } from '@mycel/i18n';
import { RecentChoices } from '../search-field/recent-choices';
import type { CorePluginContext } from '../session/core-plugin';
import { renderSwitcherItem } from '../switcher/render-switcher-item';
import { rankSwitcherItems, type SwitcherItem } from '../switcher/switcher-ranking';

interface HeadingItem {
  readonly kind: 'heading';
  /** Notiz im Link, wie sie getippt ist; leer für die eigene Notiz. */
  readonly note: string;
  readonly heading: HeadingCache;
  readonly match: SearchResult;
}

export type LinkItem = Exclude<SwitcherItem, { readonly kind: 'create' }> | HeadingItem;

const LINK_TRIGGER = /\[\[([^[\]|]*)$/;
const NO_MATCH: SearchResult = { score: 0, matches: [] };

/**
 * Findet einen angefangenen Link im Text vor dem Cursor.
 * @returns Abstand des Ziels vom Zeilenanfang, also hinter `[[`, und das Ziel bis zum Cursor.
 */
export function findLinkTrigger(textBefore: string): { offset: number; query: string } | null {
  const query = LINK_TRIGGER.exec(textBefore)?.[1];
  return query === undefined ? null : { offset: textBefore.length - query.length, query };
}

/**
 * Wie viel hinter dem Cursor zum selben Link gehört. Ein eigener Text hinter `|` bleibt stehen,
 * schließende Klammern ersetzt der Vorschlag.
 */
export function linkRest(textAfter: string): { length: number; hasAlias: boolean } {
  const match = /^[^[\]|]*(\]\]|\|(?=[^[\]]*\]\]))/.exec(textAfter);
  if (!match) return { length: 0, hasAlias: false };
  const hasAlias = match[1] === '|';
  return { length: match[0].length - (hasAlias ? 1 : 0), hasAlias };
}

/**
 * Vorschläge nach `[[`: Notizen und andere Dateien wie im Quick Switcher, hinter `#` die
 * Überschriften der Notiz.
 */
export class LinkSuggest extends EditorSuggest<LinkItem> {
  override readonly worksInCells = true;

  constructor(private readonly core: CorePluginContext) {
    super(core.workbench);
    this.setInstructions([
      { command: '↑↓', purpose: t('common.select') },
      { command: '↵', purpose: t('editor.link') },
      { command: '#', purpose: t('editor.heading') },
      { command: 'Esc', purpose: t('common.close') },
    ]);
  }

  onTrigger(view: MarkdownView, cursor: number): EditorSuggestTrigger | null {
    const { state } = view.editorView;
    const line = state.doc.lineAt(cursor);
    const trigger = findLinkTrigger(line.text.slice(0, cursor - line.from));
    if (!trigger || !isProseAt(state, cursor)) return null;
    return { from: line.from + trigger.offset, to: cursor, query: trigger.query };
  }

  protected getSuggestions({ query, view }: EditorSuggestContext): LinkItem[] {
    const hash = query.indexOf('#');
    if (hash >= 0) return this.headings(view, query.slice(0, hash), query.slice(hash + 1));
    const { vault, metadataCache, injector } = this.core;
    const files = vault.files().map((file) => ({
      path: file.path,
      mtime: file.stat.mtime,
      aliases: parseFrontMatterAliases(metadataCache.getFileCache(file)?.frontmatter) ?? [],
    }));
    const recent = injector.get(RecentChoices).files.filter((path) => path !== view.file?.path);
    return rankSwitcherItems(files, query, recent).filter((item) => item.kind !== 'create');
  }

  protected renderSuggestion(item: LinkItem, el: HTMLElement): void {
    if (item.kind !== 'heading') {
      renderSwitcherItem(item, el, this.core.workbench.icons);
      return;
    }
    const { ownerDocument } = el;
    el.classList.add('mod-complex');
    const contentEl = ownerDocument.createElement('div');
    contentEl.className = 'suggestion-content';
    const titleEl = ownerDocument.createElement('div');
    titleEl.className = 'suggestion-title';
    renderMatches(titleEl, item.heading.heading, item.match.matches);
    contentEl.append(titleEl);
    const auxEl = ownerDocument.createElement('div');
    auxEl.className = 'suggestion-aux';
    const flairEl = ownerDocument.createElement('span');
    flairEl.className = 'suggestion-flair';
    flairEl.textContent = `H${item.heading.level}`;
    auxEl.append(flairEl);
    el.append(contentEl, auxEl);
  }

  protected selectSuggestion(item: LinkItem, _event: unknown, context: EditorSuggestContext): void {
    const { editorView } = context.view;
    const { doc } = editorView.state;
    const rest = linkRest(doc.sliceString(context.to, doc.lineAt(context.to).to));
    const alias = item.kind === 'alias' && !rest.hasAlias ? `|${item.alias}` : '';
    const insert = this.linkText(item, context.view) + alias + (rest.hasAlias ? '' : ']]');
    editorView.dispatch({
      changes: { from: context.from, to: context.to + rest.length, insert },
      selection: { anchor: context.from + insert.length },
      userEvent: 'input.complete',
      scrollIntoView: true,
    });
  }

  private linkText(item: LinkItem, view: MarkdownView): string {
    if (item.kind === 'heading') return `${item.note}#${stripHeadingForLink(item.heading.heading)}`;
    const { vault, metadataCache } = this.core;
    const file = vault.getFile(item.path);
    return file ? metadataCache.fileToLinktext(file, view.file?.path ?? '') : item.path;
  }

  private headings(view: MarkdownView, note: string, query: string): HeadingItem[] {
    const search = query.trim() === '' ? () => NO_MATCH : prepareFuzzySearch(query.trim());
    const items = this.headingsOf(view, note).flatMap((heading): HeadingItem[] => {
      const match = search(heading.heading);
      return match ? [{ kind: 'heading', note, heading, match }] : [];
    });
    // Ohne Eingabe in der Reihenfolge der Notiz.
    if (query.trim() !== '') sortSearchResults(items);
    return items;
  }

  private headingsOf(view: MarkdownView, note: string): readonly HeadingCache[] {
    const { metadataCache, workbench } = this.core;
    const target: VaultFile | null =
      note.trim() === ''
        ? view.file
        : metadataCache.getFirstLinkpathDest(note.trim(), view.file?.path ?? '');
    if (!target) return [];
    // Die eigene Notiz aus dem Editor, denn gerade getippte Überschriften kennt der Index nicht.
    const { activeEditor } = workbench;
    const metadata =
      target === view.file && activeEditor.view === view
        ? activeEditor.metadata()
        : metadataCache.getFileCache(target);
    return metadata?.headings ?? [];
  }
}
