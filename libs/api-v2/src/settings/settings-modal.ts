import { deviceKind } from '@mycel/core';
import { t } from '@mycel/i18n';
import { DisposableGroup } from '../lifecycle/disposable';
import { ModalFrame } from '../modal/modal-frame';
import type { SettingTabContribution, SettingTabGroup, Workbench } from '../workbench/workbench';
import { readSettingRows, type SettingRowText } from './setting-rows';
import type { SettingsSearch } from './settings-search';

const GROUP_TITLES: Record<SettingTabGroup, string> = {
  app: t('settings.groupApp'),
  plugins: t('settings.groupPlugins'),
};
const GROUP_ORDER: readonly SettingTabGroup[] = ['app', 'plugins'];

/**
 * Der Einstellungsdialog: links die Tabs aus `workbench.settingTabs`, rechts der Inhalt des
 * aktiven Tabs. Reines DOM mit den Strukturklassen, die Themes kennen (`mod-settings`,
 * `vertical-tab-nav-item`, `vertical-tab-content-container`; Bauplan 6.3).
 *
 * Den Inhalt eines Tabs füllt sein Beitragender selbst in `display()`, bei Plugins also deren
 * eigenes DOM (Bauplan 4.1, Tabelle). Der Dialog hängt nur `containerEl` ein und ruft beim Wechsel
 * `hide()`. Kommen Tabs hinzu oder fallen weg, während der Dialog offen ist, zeichnet er die
 * Liste neu.
 *
 * Über der Liste steht das Suchfeld. Solange etwas darin steht, zeigt die rechte Seite Treffer aus
 * allen Tabs statt eines Tabs; die Suche selbst lädt erst mit dem ersten Buchstaben.
 *
 * Auf dem Handy ist für beides nebeneinander kein Platz: Erst kommt die Liste, ein Tab daraus
 * nimmt den ganzen Dialog ein (`mod-page`), und „Zurück“ führt zur Liste.
 */
export class SettingsModal {
  private readonly frame: ModalFrame;
  private readonly headerEl: HTMLElement;
  private readonly contentContainerEl: HTMLElement;
  private readonly emptyEl: HTMLElement;
  private readonly searchEl: HTMLInputElement;
  private active: SettingTabContribution | null = null;
  /** Tab vor der Suche; ein leeres Suchfeld führt dorthin zurück. */
  private beforeSearch: SettingTabContribution | null = null;
  private search: SettingsSearch | null = null;
  /** Zeilen der Plugin-Tabs, die schon offen waren; beim Verlassen leeren sie sich. */
  private readonly seen = new WeakMap<SettingTabContribution, readonly SettingRowText[]>();
  private subscriptions: DisposableGroup | null = null;
  private readonly isPhone = deviceKind() === 'phone';
  /** Name des Tabs über seinem Inhalt, nur auf dem Handy. */
  private readonly pageTitleEl: HTMLElement;

  constructor(private readonly workbench: Workbench) {
    const { document } = workbench;
    this.frame = new ModalFrame({
      document,
      keymap: workbench.keymap,
      className: 'modal mod-settings mod-sidebar-layout',
      onCloseRequest: () => this.goBack(),
    });
    this.frame.modalEl.setAttribute('aria-label', t('common.settings'));

    const closeEl = document.createElement('div');
    closeEl.className = 'modal-close-button';
    closeEl.setAttribute('role', 'button');
    closeEl.setAttribute('aria-label', t('common.close'));
    closeEl.addEventListener('click', () => this.close());

    const contentEl = document.createElement('div');
    contentEl.className = 'modal-content vertical-tabs-container';
    this.headerEl = document.createElement('div');
    this.headerEl.className = 'vertical-tab-header';
    this.searchEl = document.createElement('input');
    this.searchEl.type = 'search';
    this.searchEl.className = 'mycel-settings-search';
    this.searchEl.placeholder = t('settings.search');
    this.searchEl.spellcheck = false;
    this.searchEl.setAttribute('aria-label', t('settings.searchLabel'));
    this.searchEl.addEventListener('input', () => void this.onSearch());
    this.searchEl.addEventListener('keydown', (event) => this.onSearchKeydown(event));
    this.headerEl.append(this.searchEl);
    this.contentContainerEl = document.createElement('div');
    this.contentContainerEl.className = 'vertical-tab-content-container';
    this.emptyEl = document.createElement('div');
    this.emptyEl.className = 'vertical-tab-content mycel-settings-empty';
    this.emptyEl.textContent = t('settings.empty');
    this.pageTitleEl = document.createElement('div');
    contentEl.append(this.headerEl, this.contentContainerEl);
    this.frame.modalEl.append(closeEl, contentEl);
    if (this.isPhone) this.frame.modalEl.prepend(this.pageHeader());
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  /** ID des sichtbaren Tabs; `null`, solange keiner offen ist. */
  get activeTabId(): string | null {
    return this.active?.id ?? null;
  }

  /** Öffnet den Dialog mit dem Tab `tabId` oder dem ersten Tab. */
  open(tabId?: string): void {
    if (!this.frame.isOpen) {
      this.subscriptions = new DisposableGroup();
      this.subscriptions.add(this.workbench.settingTabs.onChange(() => this.onTabsChanged()));
      this.frame.open();
      // Auf dem Handy klappte damit die Tastatur über der halben Liste auf.
      if (!this.isPhone) this.searchEl.focus();
    }
    const first = this.isPhone ? undefined : this.orderedTabs()[0];
    this.select((tabId === undefined ? null : this.workbench.settingTabs.get(tabId)) ?? first);
  }

  /** Escape und Zurück-Taste: auf dem Handy erst vom Tab oder den Treffern zur Liste. */
  private goBack(): void {
    if (this.isPhone && (this.active || this.searchEl.value)) this.select(undefined);
    else this.close();
  }

  private pageHeader(): HTMLElement {
    const { document, icons } = this.workbench;
    const backEl = document.createElement('button');
    backEl.type = 'button';
    backEl.className = 'clickable-icon mycel-settings-back';
    backEl.setAttribute('aria-label', t('common.back'));
    const icon = icons.createElement(document, 'chevron-left');
    if (icon) backEl.append(icon);
    backEl.addEventListener('click', () => this.goBack());
    this.pageTitleEl.className = 'mycel-settings-page-title';
    const headerEl = document.createElement('div');
    headerEl.className = 'mycel-settings-page-header';
    headerEl.append(backEl, this.pageTitleEl);
    return headerEl;
  }

  /** Wechselt zum Tab mit dieser ID, falls es ihn gibt. */
  openTab(tabId: string): void {
    const tab = this.workbench.settingTabs.get(tabId);
    if (tab && this.frame.isOpen) this.select(tab);
  }

  close(): void {
    if (!this.frame.isOpen) return;
    this.hideActive();
    this.active = null;
    this.clearSearch();
    this.search?.reset();
    this.subscriptions?.dispose();
    this.subscriptions = null;
    this.frame.close();
  }

  /** Tabs der App zuerst, dann die der Plugins; innerhalb einer Gruppe in Anmeldereihenfolge. */
  private orderedTabs(): SettingTabContribution[] {
    const tabs = this.workbench.settingTabs.list();
    return GROUP_ORDER.flatMap((group) => tabs.filter((tab) => (tab.group ?? 'app') === group));
  }

  private select(tab: SettingTabContribution | undefined): void | Promise<void> {
    this.clearSearch();
    if (tab === this.active && tab !== undefined) {
      this.renderHeader();
      return;
    }
    this.hideActive();
    this.active = tab ?? null;
    this.renderHeader();
    if (!tab) {
      this.contentContainerEl.replaceChildren(...(this.isPhone ? [] : [this.emptyEl]));
      return;
    }
    tab.containerEl.classList.add('vertical-tab-content');
    this.contentContainerEl.replaceChildren(tab.containerEl);
    this.contentContainerEl.scrollTop = 0;
    try {
      return tab.display();
    } catch (error) {
      // Ein fehlerhafter Tab eines Plugins soll den Dialog nicht unbenutzbar machen.
      console.error(`Einstellungs-Tab "${tab.id}" konnte nicht angezeigt werden:`, error);
      const errorEl = this.workbench.document.createElement('div');
      errorEl.className = 'setting-item-error';
      errorEl.textContent = t('settings.tabFailed', { reason: String(error) });
      tab.containerEl.append(errorEl);
    }
  }

  private hideActive(): void {
    const tab = this.active;
    if (!tab) return;
    if (tab.group === 'plugins') this.seen.set(tab, readSettingRows(tab.containerEl));
    try {
      tab.hide();
    } catch (error) {
      console.error(`Einstellungs-Tab "${tab.id}" ließ sich nicht schließen:`, error);
    }
    tab.containerEl.remove();
  }

  // --- Suche ---

  private clearSearch(): void {
    this.searchEl.value = '';
    this.beforeSearch = null;
  }

  private async onSearch(): Promise<void> {
    const query = this.searchEl.value.trim();
    if (!query) {
      if (this.isPhone) this.select(undefined);
      else if (this.beforeSearch) this.select(this.beforeSearch);
      return;
    }
    const { SettingsSearch } = await import('./settings-search');
    // Während des Nachladens geleert, weitergetippt oder geschlossen.
    if (!this.isOpen || this.searchEl.value.trim() !== query) return;
    this.search ??= new SettingsSearch({
      document: this.workbench.document,
      tabs: () => this.orderedTabs(),
      isOpen: (tab) => tab === this.active,
      seen: (tab) => this.seen.get(tab),
      openTab: async (tab) => this.select(tab),
    });
    if (this.active) {
      this.beforeSearch = this.active;
      this.hideActive();
      this.active = null;
      this.renderHeader();
    }
    this.contentContainerEl.replaceChildren(this.search.containerEl);
    this.showPage();
    await this.search.show(query);
  }

  private onSearchKeydown(event: KeyboardEvent): void {
    if (!this.searchEl.value) return;
    if (event.key === 'Escape') {
      // Erst die Suche leeren, der nächste Druck schließt den Dialog.
      event.stopPropagation();
      event.preventDefault();
      this.searchEl.value = '';
      void this.onSearch();
    } else if (event.key === 'Enter') {
      this.search?.openFirst();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.search?.focusFirst();
    }
  }

  private onTabsChanged(): void {
    this.search?.reset();
    if (this.searchEl.value) void this.onSearch();
    const active = this.active;
    if (active && !this.workbench.settingTabs.get(active.id)) {
      // Das Plugin wurde entladen; sein Tab verschwindet samt Inhalt.
      this.hideActive();
      this.active = null;
      this.select(this.isPhone ? undefined : this.orderedTabs()[0]);
      return;
    }
    this.renderHeader();
  }

  /** Was der Dialog auf dem Handy zeigt: Liste, Treffer oder einen Tab. */
  private showPage(): void {
    if (!this.isPhone) return;
    const { classList } = this.frame.modalEl;
    classList.toggle('mod-page', this.active !== null);
    classList.toggle('mod-results', this.active === null && this.searchEl.value !== '');
    this.pageTitleEl.textContent = this.active?.name ?? t('common.settings');
  }

  private renderHeader(): void {
    this.showPage();
    const { document } = this.workbench;
    const tabs = this.orderedTabs();
    const groups = GROUP_ORDER.flatMap((group) => {
      const items = tabs.filter((tab) => (tab.group ?? 'app') === group);
      if (items.length === 0) return [];

      const groupEl = document.createElement('div');
      groupEl.className = 'vertical-tab-header-group';
      const titleEl = document.createElement('div');
      titleEl.className = 'vertical-tab-header-group-title';
      titleEl.textContent = GROUP_TITLES[group];
      const itemsEl = document.createElement('div');
      itemsEl.className = 'vertical-tab-header-group-items';
      itemsEl.setAttribute('role', 'tablist');
      itemsEl.setAttribute('aria-orientation', 'vertical');
      itemsEl.setAttribute('aria-label', GROUP_TITLES[group]);
      itemsEl.append(...items.map((tab) => this.navItem(tab)));
      groupEl.append(titleEl, itemsEl);
      return [groupEl];
    });
    // Das Suchfeld bleibt im Dokument, sonst verlöre es beim Tippen den Fokus.
    while (this.searchEl.nextSibling) this.searchEl.nextSibling.remove();
    this.headerEl.append(...groups);
  }

  private navItem(tab: SettingTabContribution): HTMLElement {
    const itemEl = this.workbench.document.createElement('div');
    const active = tab === this.active;
    itemEl.className = active ? 'vertical-tab-nav-item is-active' : 'vertical-tab-nav-item';
    itemEl.setAttribute('role', 'tab');
    itemEl.setAttribute('aria-selected', String(active));
    itemEl.tabIndex = 0;
    itemEl.dataset['settingTab'] = tab.id;
    itemEl.textContent = tab.name;
    itemEl.addEventListener('click', () => this.select(tab));
    itemEl.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      this.select(tab);
    });
    return itemEl;
  }
}
