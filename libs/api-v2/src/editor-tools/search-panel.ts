import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  search,
  SearchQuery,
  selectMatches,
  setSearchQuery,
} from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, runScopeHandlers, type Panel, type ViewUpdate } from '@codemirror/view';
import type { IconRegistry } from '../icons/icon-registry';

/** Mehr zählt die Leiste nicht; in großen Notizen dauerte das bei jedem Tastendruck. */
const MAX_COUNTED = 999;

/** Meldungen von CodeMirror, die nicht aus dieser Leiste kommen. */
const PHRASES: Readonly<Record<string, string>> = {
  'Go to line': 'Gehe zu Zeile',
  go: 'Los',
  close: 'Schließen',
  'current match': 'Aktueller Treffer',
  'on line': 'in Zeile',
  'replaced match on line $': 'Treffer in Zeile $ ersetzt',
  'replaced $ matches': '$ Treffer ersetzt',
};

const theme = EditorView.theme({
  '.cm-panels.cm-panels-top': {
    borderBottom: '1px solid var(--background-modifier-border)',
  },
  '.cm-panel.mycel-find': {
    display: 'grid',
    gap: '6px',
    padding: '8px 12px',
    fontFamily: 'var(--font-interface)',
    fontSize: '13px',
  },
  '.mycel-find-row': { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' },
  '.mycel-find-row[hidden]': { display: 'none' },
  '.mycel-find input': {
    flex: '1 1 160px',
    minWidth: '0',
    maxWidth: '360px',
    height: '30px',
    margin: '0',
    padding: '0 10px',
    border: '1px solid var(--background-modifier-border)',
    borderRadius: 'var(--radius-m)',
    background: 'var(--background-modifier-form-field)',
    color: 'var(--text-normal)',
    font: 'inherit',
  },
  '.mycel-find input:focus': {
    borderColor: 'var(--background-modifier-border-focus)',
    outline: 'none',
  },
  '.mycel-find button': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '30px',
    height: '30px',
    margin: '0',
    padding: '0 8px',
    border: 'none',
    borderRadius: 'var(--radius-m)',
    background: 'none',
    boxShadow: 'none',
    color: 'var(--text-muted)',
    font: 'inherit',
    cursor: 'pointer',
    '--icon-size': '16px',
  },
  '.mycel-find button:hover': {
    background: 'var(--background-modifier-hover)',
    color: 'var(--text-normal)',
  },
  '.mycel-find button:focus-visible': {
    outline: 'var(--mycel-focus-ring-width) solid var(--mycel-focus-ring-color)',
  },
  '.mycel-find button[aria-pressed="true"]': {
    background: 'var(--background-modifier-hover)',
    color: 'var(--text-accent)',
    fontWeight: '600',
  },
  '.mycel-find button.mycel-find-action': {
    border: '1px solid var(--background-modifier-border)',
    background: 'var(--interactive-normal)',
    color: 'var(--text-normal)',
  },
  '.mycel-find button.mycel-find-action:hover': { background: 'var(--interactive-hover)' },
  '.mycel-find-count': {
    minWidth: '84px',
    color: 'var(--text-muted)',
    fontVariantNumeric: 'tabular-nums',
  },
  '.mycel-find-count.is-empty': { color: 'var(--text-error)' },
  '.mycel-find-close': { marginInlineStart: 'auto' },
});

/** Suchen und Ersetzen in der Notiz, mit den Bausteinen der App statt denen von CodeMirror. */
class FindPanel implements Panel {
  readonly dom: HTMLElement;
  readonly top = true;
  private query: SearchQuery;
  private readonly findEl: HTMLInputElement;
  private readonly replaceEl: HTMLInputElement;
  private readonly countEl: HTMLElement;
  private readonly replaceRow: HTMLElement;
  private readonly toggles: Readonly<
    Record<'caseSensitive' | 'wholeWord' | 'regexp', HTMLButtonElement>
  >;
  private readonly expandEl: HTMLButtonElement;

  constructor(
    private readonly view: EditorView,
    private readonly icons: IconRegistry,
  ) {
    const document = view.dom.ownerDocument;
    this.query = getSearchQuery(view.state);
    this.dom = document.createElement('div');
    // `cm-search` erwarten Themes und Plugins.
    this.dom.className = 'cm-search mycel-find';
    this.dom.setAttribute('role', 'search');
    this.dom.setAttribute('aria-label', 'In der Notiz suchen');
    const findRow = this.row();
    this.replaceRow = this.row();

    this.expandEl = this.button(findRow, 'Ersetzen einblenden', () => this.toggleReplace());
    this.findEl = this.input(findRow, 'Suchen', 'search');
    // Daran erkennt CodeMirror, welches Feld den Fokus bekommt.
    this.findEl.setAttribute('main-field', 'true');
    this.countEl = document.createElement('span');
    this.countEl.className = 'mycel-find-count';
    this.countEl.setAttribute('role', 'status');
    findRow.append(this.countEl);
    this.icon(
      this.button(findRow, 'Voriger Treffer (Umschalt+Eingabe)', () => findPrevious(view)),
      'chevron-up',
    );
    this.icon(
      this.button(findRow, 'Nächster Treffer (Eingabe)', () => findNext(view)),
      'chevron-down',
    );
    this.toggles = {
      caseSensitive: this.toggle(findRow, 'Aa', 'Groß- und Kleinschreibung beachten'),
      wholeWord: this.toggle(findRow, 'Wort', 'Nur ganze Wörter'),
      regexp: this.toggle(findRow, '.*', 'Regulärer Ausdruck'),
    };
    const closeEl = this.button(findRow, 'Schließen (Esc)', () => closeSearchPanel(view));
    closeEl.classList.add('mycel-find-close');
    this.icon(closeEl, 'x');

    this.replaceEl = this.input(this.replaceRow, 'Ersetzen durch', 'replace');
    this.action('Ersetzen', () => replaceNext(view));
    this.action('Alle ersetzen', () => replaceAll(view));
    this.action('Alle auswählen', () => {
      if (selectMatches(view)) view.focus();
    });
    this.showReplace(this.query.replace !== '');
    this.dom.addEventListener('keydown', (event) => this.keydown(event));
    this.show();
  }

  mount(): void {
    this.findEl.focus();
    this.findEl.select();
  }

  update(update: ViewUpdate): void {
    const query = getSearchQuery(update.state);
    const isNew = !query.eq(this.query);
    this.query = query;
    if (isNew) this.show();
    else if (update.docChanged || update.selectionSet) this.count();
  }

  // --- Aufbau --------------------------------------------------------------------------------

  private row(): HTMLElement {
    const el = this.view.dom.ownerDocument.createElement('div');
    el.className = 'mycel-find-row';
    this.dom.append(el);
    return el;
  }

  private input(parent: HTMLElement, label: string, name: string): HTMLInputElement {
    const el = parent.ownerDocument.createElement('input');
    el.type = 'text';
    el.name = name;
    el.placeholder = label;
    el.spellcheck = false;
    el.setAttribute('aria-label', label);
    el.addEventListener('input', () => this.commit());
    parent.append(el);
    return el;
  }

  private button(parent: HTMLElement, label: string, run: () => void): HTMLButtonElement {
    const el = parent.ownerDocument.createElement('button');
    el.type = 'button';
    el.setAttribute('aria-label', label);
    el.addEventListener('click', run);
    parent.append(el);
    return el;
  }

  private icon(el: HTMLElement, name: string): void {
    const icon = this.icons.createElement(el.ownerDocument, name);
    el.replaceChildren(...(icon ? [icon] : []));
  }

  private action(text: string, run: () => void): void {
    const el = this.button(this.replaceRow, text, run);
    el.textContent = text;
    el.classList.add('mycel-find-action');
  }

  private toggle(parent: HTMLElement, text: string, label: string): HTMLButtonElement {
    const el = this.button(parent, label, () => {
      el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true'));
      this.commit();
    });
    el.textContent = text;
    return el;
  }

  // --- Verhalten -----------------------------------------------------------------------------

  private toggleReplace(): void {
    this.showReplace(this.replaceRow.hidden !== false);
    (this.replaceRow.hidden ? this.findEl : this.replaceEl).focus();
  }

  private showReplace(isShown: boolean): void {
    this.replaceRow.hidden = !isShown;
    this.icon(this.expandEl, isShown ? 'chevron-down' : 'chevron-right');
    this.expandEl.setAttribute('aria-expanded', String(isShown));
    this.expandEl.setAttribute(
      'aria-label',
      isShown ? 'Ersetzen ausblenden' : 'Ersetzen einblenden',
    );
  }

  private commit(): void {
    const isOn = (el: HTMLElement) => el.getAttribute('aria-pressed') === 'true';
    const query = new SearchQuery({
      search: this.findEl.value,
      replace: this.replaceEl.value,
      caseSensitive: isOn(this.toggles.caseSensitive),
      wholeWord: isOn(this.toggles.wholeWord),
      regexp: isOn(this.toggles.regexp),
      // Sonst fände „\n“ einen Umbruch, auch wenn jemand genau diese Zeichen sucht.
      literal: !isOn(this.toggles.regexp),
    });
    if (!query.eq(this.query)) this.view.dispatch({ effects: setSearchQuery.of(query) });
  }

  private show(): void {
    const { query } = this;
    // Nur bei Abweichung schreiben, sonst springt der Cursor im Feld ans Ende.
    if (this.findEl.value !== query.search) this.findEl.value = query.search;
    if (this.replaceEl.value !== query.replace) this.replaceEl.value = query.replace;
    for (const key of ['caseSensitive', 'wholeWord', 'regexp'] as const) {
      this.toggles[key].setAttribute('aria-pressed', String(query[key]));
    }
    this.count();
  }

  /** „3 von 12“, solange ein Treffer ausgewählt ist, sonst nur die Zahl. */
  private count(): void {
    const { query, countEl } = this;
    let text = '';
    let isEmpty = false;
    if (query.search !== '' && !query.valid) {
      text = 'Ungültig';
      isEmpty = true;
    } else if (query.search !== '') {
      const { main } = this.view.state.selection;
      let total = 0;
      let current = 0;
      const cursor = query.getCursor(this.view.state);
      for (let next = cursor.next(); !next.done && total <= MAX_COUNTED; next = cursor.next()) {
        total++;
        if (next.value.from === main.from && next.value.to === main.to) current = total;
      }
      isEmpty = total === 0;
      const sum = total > MAX_COUNTED ? `über ${MAX_COUNTED}` : String(total);
      text = isEmpty ? 'Keine Treffer' : current > 0 ? `${current} von ${sum}` : `${sum} Treffer`;
    }
    if (countEl.textContent !== text) countEl.textContent = text;
    countEl.classList.toggle('is-empty', isEmpty);
  }

  private keydown(event: KeyboardEvent): void {
    if (runScopeHandlers(this.view, event, 'search-panel')) {
      event.preventDefault();
      return;
    }
    if (event.key !== 'Enter' || event.isComposing) return;
    if (event.target === this.findEl) {
      event.preventDefault();
      (event.shiftKey ? findPrevious : findNext)(this.view);
    } else if (event.target === this.replaceEl) {
      event.preventDefault();
      replaceNext(this.view);
    }
  }
}

/** Suchleiste der Notiz auf Deutsch und im Stil der App, oben über dem Text. */
export function searchPanel(icons: IconRegistry): Extension {
  return [
    search({ top: true, createPanel: (view) => new FindPanel(view, icons) }),
    EditorState.phrases.of(PHRASES),
    theme,
  ];
}
