import { currentLanguage, t } from '@mycel/i18n';
import type { SettingTabContribution } from '../workbench/workbench';
import { readSettingRows, type SettingRowText } from './setting-rows';

/** So viele Treffer zeigt jeder Tab; der Rest steht im Tab selbst, etwa bei den Tastenkürzeln. */
const MAX_PER_TAB = 6;
/** Manche Tabs holen ihren Inhalt erst; so oft und so lange wartet die Suche darauf. */
const WAIT_TRIES = 20;
const WAIT_MS = 25;
const FOUND_MS = 2400;

export interface SettingsSearchOptions {
  readonly document: Document;
  /** Alle Tabs in der Reihenfolge der Liste. */
  readonly tabs: () => readonly SettingTabContribution[];
  /** Ob der Tab gerade offen ist; dann gehört sein Inhalt dem Dialog. */
  readonly isOpen: (tab: SettingTabContribution) => boolean;
  /** Zeilen eines Plugin-Tabs, den der Nutzer schon offen hatte. */
  readonly seen: (tab: SettingTabContribution) => readonly SettingRowText[] | undefined;
  /** Öffnet einen Tab; das Versprechen löst sich, wenn sein Inhalt steht. */
  readonly openTab: (tab: SettingTabContribution) => Promise<void>;
}

interface IndexedTab {
  readonly tab: SettingTabContribution;
  readonly rows: readonly SettingRowText[];
  /** Tab eines Plugins, dessen Inhalt noch niemand gesehen hat. */
  readonly isUnread: boolean;
}

interface Hit {
  readonly row: SettingRowText;
  readonly score: number;
}

export interface TabHits {
  readonly tab: SettingTabContribution;
  readonly score: number;
  readonly hits: readonly SettingRowText[];
}

const normalize = (text: string) => text.toLocaleLowerCase(currentLanguage()).normalize('NFC');

/** Kleiner ist besser; `null`, wenn ein Wort fehlt. Der Name des Tabs darf Wörter beisteuern. */
function scoreRow(row: SettingRowText, tabName: string, words: readonly string[]): number | null {
  const name = normalize(row.name);
  const rest = normalize(`${row.desc} ${row.extra}`);
  const tab = normalize(tabName);
  let own = false;
  let score = 0;
  for (const word of words) {
    if (name.startsWith(word)) score += 0;
    else if (name.includes(` ${word}`)) score += 1;
    else if (name.includes(word)) score += 2;
    else if (rest.includes(word)) score += 4;
    else if (tab.includes(word)) {
      score += 1;
      continue;
    } else return null;
    own = true;
  }
  return own ? score : null;
}

/** Treffer je Tab, die besten zuerst; bei Gleichstand gilt die Reihenfolge der Liste. */
export function findSettings(
  tabs: readonly Pick<IndexedTab, 'tab' | 'rows'>[],
  query: string,
): TabHits[] {
  const words = normalize(query).split(/\s+/u).filter(Boolean);
  if (words.length === 0) return [];
  return tabs
    .flatMap(({ tab, rows }): TabHits[] => {
      const hits = rows
        .filter(({ name }) => name !== tab.name)
        .flatMap((row): Hit[] => {
          const score = scoreRow(row, tab.name, words);
          return score === null ? [] : [{ row, score }];
        })
        .sort((a, b) => a.score - b.score);
      const isTab = words.every((word) => normalize(tab.name).includes(word));
      if (!isTab && hits.length === 0) return [];
      return [{ tab, score: isTab ? -1 : (hits[0]?.score ?? 0), hits: hits.map(({ row }) => row) }];
    })
    .sort((a, b) => a.score - b.score);
}

/**
 * Suche über alle Einstellungen. Die Tabs beschreiben sich nicht selbst, deshalb baut die Suche die
 * Tabs von Mycel einmal unsichtbar auf und liest ihre Zeilen. Tabs von Plugins zeigt sie nie
 * ungefragt an: Was `display()` dort auslöst, weiß nur das Plugin. Von ihnen kennt sie den Namen und,
 * sobald der Nutzer sie einmal offen hatte, die Zeilen.
 */
export class SettingsSearch {
  readonly containerEl: HTMLElement;
  private index: Promise<readonly IndexedTab[]> | null = null;
  private shown = '';
  /** Ob der Name des ersten Tabs selbst passt, nicht nur eine Zeile darin. */
  private startsWithTab = false;

  constructor(private readonly options: SettingsSearchOptions) {
    this.containerEl = options.document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-settings-results';
    this.containerEl.addEventListener('keydown', (event) => this.onKeydown(event));
  }

  /** Vergisst, was gelesen wurde: Tabs kamen hinzu, fielen weg, oder der Dialog ging zu. */
  reset(): void {
    this.index = null;
    this.shown = '';
    this.containerEl.replaceChildren();
  }

  /** Zeichnet die Treffer und nennt ihre Tabs; `null`, wenn inzwischen eine andere Suche läuft. */
  async show(query: string): Promise<SettingTabContribution[] | null> {
    this.shown = query;
    this.index ??= Promise.all(this.options.tabs().map((tab) => this.read(tab)));
    const index = await this.index;
    // Inzwischen weitergetippt oder geschlossen: Der spätere Aufruf zeichnet.
    return this.shown === query ? this.render(query, index) : null;
  }

  /** Eingabetaste im Suchfeld: der beste Treffer. Pfeil nach unten: in die Liste. */
  openFirst(): void {
    const [tab, ...rest] = this.results();
    (this.startsWithTab ? tab : (rest[0] ?? tab))?.click();
  }

  focusFirst(): void {
    this.results()[0]?.focus();
  }

  private async read(tab: SettingTabContribution): Promise<IndexedTab> {
    if (tab.group === 'plugins') {
      const rows = this.options.seen(tab);
      return { tab, rows: rows ?? [], isUnread: rows === undefined };
    }
    let rows: readonly SettingRowText[] = [];
    try {
      await tab.display();
      rows = readSettingRows(tab.containerEl);
      for (let tries = 0; rows.length === 0 && tries < WAIT_TRIES; tries++) {
        await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
        rows = readSettingRows(tab.containerEl);
      }
    } catch (error) {
      console.error(`Einstellungs-Tab "${tab.id}" ließ sich nicht durchsuchen:`, error);
    }
    if (!this.options.isOpen(tab)) tab.hide();
    return { tab, rows, isUnread: false };
  }

  private render(query: string, index: readonly IndexedTab[]): SettingTabContribution[] {
    const found = findSettings(index, query);
    this.startsWithTab = (found[0]?.score ?? 0) < 0;
    const groups = found.map(({ tab, hits }) => {
      const groupEl = this.element('section', 'mycel-settings-results-tab');
      groupEl.append(this.result(tab.name, '', tab, null));
      groupEl.append(
        ...hits.slice(0, MAX_PER_TAB).map((row) => this.result(row.name, row.desc, tab, row)),
      );
      const more = hits.length - MAX_PER_TAB;
      if (more > 0) {
        groupEl.append(
          this.element('p', 'mycel-settings-results-more', t('settings.moreHits', { count: more })),
        );
      }
      return groupEl;
    });

    const statusEl = this.element('p', 'mycel-settings-results-status');
    statusEl.setAttribute('role', 'status');
    statusEl.textContent = found.length === 0 ? t('settings.noHits', { query }) : '';
    this.containerEl.replaceChildren(statusEl, ...groups);
    if (index.some(({ isUnread }) => isUnread)) {
      this.containerEl.append(
        this.element('p', 'mycel-settings-results-more', t('settings.unreadTabs')),
      );
    }
    return found.map(({ tab }) => tab);
  }

  /** Der Tab selbst als Überschrift oder eine Zeile daraus. */
  private result(
    name: string,
    desc: string,
    tab: SettingTabContribution,
    row: SettingRowText | null,
  ): HTMLButtonElement {
    const buttonEl = this.element('button', 'mycel-settings-result');
    buttonEl.type = 'button';
    if (!row) buttonEl.classList.add('mod-tab');
    buttonEl.append(this.element('span', 'setting-item-name', name));
    if (desc) buttonEl.append(this.element('span', 'setting-item-description', desc));
    buttonEl.addEventListener('click', () => {
      void this.options.openTab(tab).then(() => {
        if (row) this.reveal(tab, row);
      });
    });
    return buttonEl;
  }

  /** Rollt zur Zeile und hebt sie kurz hervor; der Inhalt mancher Tabs folgt erst nach. */
  private reveal(tab: SettingTabContribution, row: SettingRowText, tries = 0): void {
    if (!this.options.isOpen(tab)) return;
    const rowEl = [...tab.containerEl.querySelectorAll<HTMLElement>('.setting-item')].find(
      (el) => el.querySelector('.setting-item-name')?.textContent?.trim() === row.name,
    );
    if (!rowEl) {
      if (tries < WAIT_TRIES) setTimeout(() => this.reveal(tab, row, tries + 1), WAIT_MS);
      return;
    }
    rowEl.scrollIntoView?.({ block: 'center' });
    rowEl
      .querySelector<HTMLElement>(
        '.setting-item-control :is(button, input, select, textarea, [tabindex="0"])',
      )
      ?.focus({ preventScroll: true });
    rowEl.classList.add('mycel-setting-found');
    setTimeout(() => rowEl.classList.remove('mycel-setting-found'), FOUND_MS);
  }

  private results(): HTMLElement[] {
    return [...this.containerEl.querySelectorAll<HTMLElement>('.mycel-settings-result')];
  }

  private onKeydown(event: KeyboardEvent): void {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    const results = this.results();
    const next = results[results.indexOf(event.target as HTMLElement) + step];
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  private element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text = '',
  ): HTMLElementTagNameMap[K] {
    const el = this.options.document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  }
}
