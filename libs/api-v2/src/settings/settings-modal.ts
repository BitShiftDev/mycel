import { DisposableGroup } from '../lifecycle/disposable';
import { ModalFrame } from '../modal/modal-frame';
import type { SettingTabContribution, SettingTabGroup, Workbench } from '../workbench/workbench';

const GROUP_TITLES: Record<SettingTabGroup, string> = {
  app: 'Optionen',
  plugins: 'Plugin-Optionen',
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
 */
export class SettingsModal {
  private readonly frame: ModalFrame;
  private readonly headerEl: HTMLElement;
  private readonly contentContainerEl: HTMLElement;
  private readonly emptyEl: HTMLElement;
  private active: SettingTabContribution | null = null;
  private subscriptions: DisposableGroup | null = null;

  constructor(private readonly workbench: Workbench) {
    const { document } = workbench;
    this.frame = new ModalFrame({
      document,
      keymap: workbench.keymap,
      className: 'modal mod-settings mod-sidebar-layout',
      onCloseRequest: () => this.close(),
    });
    this.frame.modalEl.setAttribute('aria-label', 'Einstellungen');

    const closeEl = document.createElement('div');
    closeEl.className = 'modal-close-button';
    closeEl.setAttribute('role', 'button');
    closeEl.setAttribute('aria-label', 'Schließen');
    closeEl.addEventListener('click', () => this.close());

    const contentEl = document.createElement('div');
    contentEl.className = 'modal-content vertical-tabs-container';
    this.headerEl = document.createElement('div');
    this.headerEl.className = 'vertical-tab-header';
    this.headerEl.setAttribute('role', 'tablist');
    this.headerEl.setAttribute('aria-orientation', 'vertical');
    this.contentContainerEl = document.createElement('div');
    this.contentContainerEl.className = 'vertical-tab-content-container';
    this.emptyEl = document.createElement('div');
    this.emptyEl.className = 'vertical-tab-content mycel-settings-empty';
    this.emptyEl.textContent = 'Keine Einstellungen vorhanden.';
    contentEl.append(this.headerEl, this.contentContainerEl);
    this.frame.modalEl.append(closeEl, contentEl);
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
    }
    const tabs = this.orderedTabs();
    this.select((tabId === undefined ? null : this.workbench.settingTabs.get(tabId)) ?? tabs[0]);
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
    this.subscriptions?.dispose();
    this.subscriptions = null;
    this.frame.close();
  }

  /** Tabs der App zuerst, dann die der Plugins; innerhalb einer Gruppe in Anmeldereihenfolge. */
  private orderedTabs(): SettingTabContribution[] {
    const tabs = this.workbench.settingTabs.list();
    return GROUP_ORDER.flatMap((group) => tabs.filter((tab) => (tab.group ?? 'app') === group));
  }

  private select(tab: SettingTabContribution | undefined): void {
    if (tab === this.active && tab !== undefined) {
      this.renderHeader();
      return;
    }
    this.hideActive();
    this.active = tab ?? null;
    this.renderHeader();
    if (!tab) {
      this.contentContainerEl.replaceChildren(this.emptyEl);
      return;
    }
    tab.containerEl.classList.add('vertical-tab-content');
    this.contentContainerEl.replaceChildren(tab.containerEl);
    try {
      tab.display();
    } catch (error) {
      // Ein fehlerhafter Tab eines Plugins soll den Dialog nicht unbenutzbar machen.
      console.error(`Einstellungs-Tab "${tab.id}" konnte nicht angezeigt werden:`, error);
      const errorEl = this.workbench.document.createElement('div');
      errorEl.className = 'setting-item-error';
      errorEl.textContent = `Dieser Tab konnte nicht angezeigt werden: ${String(error)}`;
      tab.containerEl.append(errorEl);
    }
  }

  private hideActive(): void {
    const tab = this.active;
    if (!tab) return;
    try {
      tab.hide();
    } catch (error) {
      console.error(`Einstellungs-Tab "${tab.id}" ließ sich nicht schließen:`, error);
    }
    tab.containerEl.remove();
  }

  private onTabsChanged(): void {
    const active = this.active;
    if (active && !this.workbench.settingTabs.get(active.id)) {
      // Das Plugin wurde entladen; sein Tab verschwindet samt Inhalt.
      this.hideActive();
      this.active = null;
      this.select(this.orderedTabs()[0]);
      return;
    }
    this.renderHeader();
  }

  private renderHeader(): void {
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
      itemsEl.append(...items.map((tab) => this.navItem(tab)));
      groupEl.append(titleEl, itemsEl);
      return [groupEl];
    });
    this.headerEl.replaceChildren(...groups);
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
