import { addButton, addToggle, createSettingRow, showNotice } from '@mycel/api-v2';
import { describeError, type SpellcheckState, type Unsubscribe } from '@mycel/core';
import type { SpellcheckService } from './spellcheck-service';
import {
  changeLanguages,
  checkWord,
  describeActiveLanguages,
  describeDictionary,
  DICTIONARY_DOWNLOAD_NOTICE,
  germanLanguageNames,
  languageLabel,
  matchesLanguage,
  sortLanguages,
  type LanguageNames,
} from './spellcheck-tab-model';

/** Höhe der Listen: Sprachen (rund 50) und eigene Wörter scrollen, statt die Seite zu dehnen. */
const LIST_MAX_HEIGHT = '20em';

/** Etwas länger als üblich: Wer zurücknehmen will, muss das Ergebnis erst ansehen. */
const UNDO_DURATION_MS = 12_000;

interface LanguageRow {
  readonly code: string;
  readonly rowEl: HTMLElement;
  readonly descEl: HTMLElement;
  readonly toggleEl: HTMLElement;
  readonly retryEl: HTMLButtonElement;
}

function setToggle(toggleEl: HTMLElement, on: boolean): void {
  toggleEl.classList.toggle('is-enabled', on);
  toggleEl.setAttribute('aria-checked', String(on));
  const input = toggleEl.querySelector('input');
  if (input) input.checked = on;
}

/**
 * Inhalt des Tabs „Rechtschreibung“ (Bauplan 9.1, Schritt 4): Schalter, Sprachen mit dem Zustand
 * ihrer Wörterbücher und das eigene Wörterbuch. Reines DOM mit den Strukturklassen der
 * Einstellungen. Das Gerüst entsteht einmal; bei jeder Änderung stellen die Teile nur ihren Zustand
 * nach, damit Eingabefelder, Fokus und die Stellung der Listen bleiben.
 *
 * Lädt erst beim ersten Öffnen des Tabs nach (siehe `spellcheck-runtime.ts`).
 */
export class SpellcheckTabView {
  private readonly names: LanguageNames = germanLanguageNames();
  private subscription: Unsubscribe | null = null;
  private shown = 0;
  private busy = false;

  private statusEl!: HTMLElement;
  private toggleEl!: HTMLElement;
  private activeDescEl: HTMLElement | null = null;
  private languageErrorEl: HTMLElement | null = null;
  private languageEmptyEl: HTMLElement | null = null;
  private languageRows: LanguageRow[] = [];
  private searchEl: HTMLInputElement | null = null;
  private wordsEl!: HTMLElement;
  private wordInputEl!: HTMLInputElement;
  private wordErrorEl!: HTMLElement;
  private builtFor: SpellcheckState['mode'] | null = null;

  constructor(
    private readonly containerEl: HTMLElement,
    private readonly service: SpellcheckService,
  ) {}

  private get document(): Document {
    return this.containerEl.ownerDocument;
  }

  show(): void {
    const shown = ++this.shown;
    this.containerEl.replaceChildren();
    this.builtFor = null;
    this.subscription = this.service.onChange((state) => this.render(state));
    const known = this.service.state;
    if (known) this.render(known);
    else this.message('Wird gelesen …');
    // Die Antwort zeichnet der Abonnent oben; hier bleibt nur der Fehlerfall.
    this.service.refresh().catch((error: unknown) => {
      if (shown === this.shown && this.builtFor === null) this.fail(error);
    });
  }

  hide(): void {
    this.shown++;
    this.subscription?.();
    this.subscription = null;
    this.containerEl.replaceChildren();
    this.builtFor = null;
  }

  // --- Gerüst ---

  private message(text: string): void {
    this.containerEl.replaceChildren();
    createSettingRow(this.containerEl, { name: 'Rechtschreibung', desc: text });
  }

  /** Der Main-Prozess antwortet nicht: Klartext mit nächstem Schritt statt einer leeren Seite. */
  private fail(error: unknown): void {
    console.error('Stand der Rechtschreibprüfung nicht gelesen:', error);
    this.builtFor = null;
    this.containerEl.replaceChildren();
    const row = createSettingRow(this.containerEl, {
      name: 'Rechtschreibung',
      desc: `Der Stand ließ sich nicht lesen: ${describeError(error)}`,
    });
    addButton(row.controlEl, { text: 'Erneut versuchen', onClick: () => this.show() });
  }

  private build(state: SpellcheckState): void {
    this.containerEl.replaceChildren();
    this.builtFor = state.mode;
    const toggle = createSettingRow(this.containerEl, {
      name: 'Rechtschreibung prüfen',
      desc: 'Unbekannte Wörter im Editor unterstreichen. Wirkt sofort in allen offenen Notizen; Code, Links, Formeln und Tags prüft Mycel nicht.',
    });
    this.toggleEl = addToggle(toggle.controlEl, {
      value: state.enabled,
      label: 'Rechtschreibung prüfen',
      onChange: (on) => void this.act(() => this.service.setEnabled(on)),
    });
    // Eigener Platz für Fehlermeldungen des Main-Prozesses, unter dem Schalter.
    this.statusEl = this.document.createElement('div');
    this.statusEl.className = 'setting-item-error';
    this.statusEl.setAttribute('role', 'alert');
    this.statusEl.hidden = true;
    toggle.settingEl.after(this.statusEl);

    if (state.mode === 'chromium') this.buildLanguages(state);
    else this.buildSystemLanguage();
    this.buildWords();
  }

  private buildSystemLanguage(): void {
    createSettingRow(this.containerEl, {
      name: 'Sprache',
      desc: 'Mycel nutzt die Rechtschreibprüfung von macOS. Das System erkennt die Sprache selbst; Wörterbücher wählst du in den Systemeinstellungen.',
    });
  }

  private buildLanguages(state: SpellcheckState): void {
    createSettingRow(this.containerEl, { name: 'Sprachen', heading: true });
    createSettingRow(this.containerEl, {
      name: 'Wörterbücher',
      desc: DICTIONARY_DOWNLOAD_NOTICE,
    });
    this.activeDescEl = createSettingRow(this.containerEl, { name: 'Aktive Sprachen' }).descEl;
    const search = createSettingRow(this.containerEl, { name: 'Sprache suchen' });
    const input = this.document.createElement('input');
    input.type = 'text';
    input.spellcheck = false;
    input.placeholder = 'Deutsch, English, fr …';
    input.setAttribute('aria-label', 'Sprache suchen');
    input.addEventListener('input', () => this.filterLanguages());
    search.controlEl.append(input);
    this.searchEl = input;

    this.languageErrorEl = this.document.createElement('div');
    this.languageErrorEl.className = 'setting-item-error';
    this.languageErrorEl.setAttribute('role', 'alert');
    this.languageErrorEl.hidden = true;
    this.containerEl.append(this.languageErrorEl);

    const listEl = this.document.createElement('div');
    listEl.className = 'mycel-spellcheck-languages';
    listEl.style.maxHeight = LIST_MAX_HEIGHT;
    listEl.style.overflowY = 'auto';
    this.containerEl.append(listEl);
    // Aktive Sprachen stehen beim Öffnen oben, der Rest alphabetisch; danach bleibt die Reihenfolge,
    // damit eine Zeile beim Umschalten nicht unter dem Zeiger wegspringt.
    const active = new Set(state.languages);
    const ordered = sortLanguages(state.available, this.names);
    this.languageRows = [
      ...ordered.filter((code) => active.has(code)),
      ...ordered.filter((code) => !active.has(code)),
    ].map((code) => {
      const row = createSettingRow(listEl, { name: languageLabel(code, this.names) });
      row.settingEl.dataset['language'] = code;
      const retryEl = addButton(row.controlEl, {
        text: 'Erneut versuchen',
        onClick: () =>
          void this.act(() => this.service.setLanguages(this.service.state?.languages ?? [])),
      });
      retryEl.hidden = true;
      const toggleEl = addToggle(row.controlEl, {
        value: false,
        label: languageLabel(code, this.names),
        onChange: (on) => this.toggleLanguage(code, on),
      });
      return { code, rowEl: row.settingEl, descEl: row.descEl, toggleEl, retryEl };
    });
    this.languageEmptyEl = this.document.createElement('div');
    this.languageEmptyEl.className = 'setting-item-description';
    this.languageEmptyEl.textContent = 'Keine Sprache gefunden.';
    this.languageEmptyEl.hidden = true;
    this.containerEl.append(this.languageEmptyEl);
  }

  private buildWords(): void {
    createSettingRow(this.containerEl, { name: 'Eigene Wörter', heading: true });
    const add = createSettingRow(this.containerEl, {
      name: 'Wort hinzufügen',
      desc: 'Eigene Wörter gelten für alle Vaults auf diesem Gerät. Im Editor geht es auch per Rechtsklick auf ein unterstrichenes Wort.',
    });
    const input = this.document.createElement('input');
    input.type = 'text';
    input.spellcheck = false;
    input.placeholder = 'Neues Wort';
    input.setAttribute('aria-label', 'Neues Wort');
    input.addEventListener('input', () => this.showWordError(''));
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      this.addWord();
    });
    add.controlEl.append(input);
    addButton(add.controlEl, { text: 'Hinzufügen', onClick: () => this.addWord() });
    this.wordInputEl = input;
    this.wordErrorEl = this.document.createElement('div');
    this.wordErrorEl.className = 'setting-item-error';
    this.wordErrorEl.setAttribute('role', 'alert');
    this.wordErrorEl.hidden = true;
    add.settingEl.after(this.wordErrorEl);

    this.wordsEl = this.document.createElement('div');
    this.wordsEl.className = 'mycel-spellcheck-words';
    this.wordsEl.style.maxHeight = LIST_MAX_HEIGHT;
    this.wordsEl.style.overflowY = 'auto';
    this.containerEl.append(this.wordsEl);
  }

  // --- Zustand anzeigen ---

  private render(state: SpellcheckState): void {
    if (this.builtFor !== state.mode) this.build(state);
    setToggle(this.toggleEl, state.enabled);
    if (state.mode === 'chromium') this.renderLanguages(state);
    this.renderWords(state);
  }

  private renderLanguages(state: SpellcheckState): void {
    const active = new Set(state.languages);
    for (const row of this.languageRows) {
      const on = active.has(row.code);
      setToggle(row.toggleEl, on);
      const status = state.dictionaries[row.code];
      row.descEl.textContent = on ? describeDictionary(status) : row.code;
      row.retryEl.hidden = !(on && status === 'failed');
    }
    if (this.activeDescEl) {
      this.activeDescEl.textContent = describeActiveLanguages(state.languages, this.names);
    }
  }

  private filterLanguages(): void {
    const query = this.searchEl?.value ?? '';
    let visible = 0;
    for (const row of this.languageRows) {
      const match = matchesLanguage(row.code, query, this.names);
      row.rowEl.hidden = !match;
      if (match) visible++;
    }
    if (this.languageEmptyEl) this.languageEmptyEl.hidden = visible > 0;
  }

  private renderWords(state: SpellcheckState): void {
    this.wordsEl.replaceChildren();
    if (state.words.length === 0) {
      const empty = this.document.createElement('div');
      empty.className = 'setting-item-description';
      empty.textContent = 'Noch keine eigenen Wörter.';
      this.wordsEl.append(empty);
      return;
    }
    for (const word of state.words) {
      const row = createSettingRow(this.wordsEl, { name: word });
      addButton(row.controlEl, {
        text: 'Entfernen',
        label: `„${word}“ entfernen`,
        onClick: () => this.removeWord(word),
      });
    }
  }

  // --- Aktionen ---

  private showStatus(text: string): void {
    this.statusEl.textContent = text;
    this.statusEl.hidden = text === '';
  }

  private showWordError(text: string): void {
    this.wordErrorEl.textContent = text;
    this.wordErrorEl.hidden = text === '';
  }

  /** Eine Änderung beim Main-Prozess; eine zweite wartet nicht, sondern wird verworfen. */
  private async act(action: () => Promise<unknown>): Promise<boolean> {
    if (this.busy) {
      this.restore();
      return false;
    }
    this.busy = true;
    this.showStatus('');
    try {
      await action();
      return true;
    } catch (error) {
      console.error('Rechtschreibung nicht geändert:', error);
      this.showStatus(`Das hat nicht geklappt: ${describeError(error)}`);
      this.restore();
      return false;
    } finally {
      this.busy = false;
    }
  }

  /** Stellt die Schalter auf den Stand des Dienstes zurück, wenn eine Änderung nicht gilt. */
  private restore(): void {
    const state = this.service.state;
    if (state && this.builtFor === state.mode) this.render(state);
  }

  private toggleLanguage(code: string, on: boolean): void {
    const state = this.service.state;
    if (!state) return;
    if (this.languageErrorEl) {
      this.languageErrorEl.textContent = '';
      this.languageErrorEl.hidden = true;
    }
    const change = changeLanguages(state.languages, code, on);
    if ('error' in change) {
      if (this.languageErrorEl) {
        this.languageErrorEl.textContent = change.error;
        this.languageErrorEl.hidden = false;
      }
      this.restore();
      return;
    }
    void this.act(() => this.service.setLanguages(change.languages));
  }

  private addWord(): void {
    const check = checkWord(this.wordInputEl.value);
    if ('error' in check) {
      this.showWordError(check.error);
      return;
    }
    if (this.service.state?.words.includes(check.word)) {
      this.showWordError(`„${check.word}“ steht schon im Wörterbuch.`);
      return;
    }
    this.showWordError('');
    void this.act(() => this.service.addWord(check.word)).then((ok) => {
      if (!ok) return;
      this.wordInputEl.value = '';
      this.wordInputEl.focus();
    });
  }

  /** Entfernt sofort und bietet „Rückgängig“ an (Leitlinie „Rückgängig statt Rückfrage“). */
  private removeWord(word: string): void {
    void this.act(() => this.service.removeWord(word)).then((ok) => {
      if (!ok) return;
      showNotice(this.document, `„${word}“ ist aus dem Wörterbuch entfernt.`, {
        duration: UNDO_DURATION_MS,
        action: {
          label: 'Rückgängig',
          run: () => {
            this.service.addWord(word).catch((error: unknown) => {
              console.error('Wort nicht wieder aufgenommen:', error);
              showNotice(this.document, `Rückgängig ist gescheitert: ${describeError(error)}`);
            });
          },
        },
      });
    });
  }
}
