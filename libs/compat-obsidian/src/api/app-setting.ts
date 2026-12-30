import { orderedSettingTabs, type SettingTabContribution, type Workbench } from '@mycel/api-v2';
import { hideSettingTab, showSettingTab, type SettingTab } from '../ui/setting-tab';

interface PluginLabel {
  readonly id: string;
  readonly name: string;
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? value : fallback;
}

/** Der Plugin-Tab hinter jeder Anmeldung im Einstellungsdialog, für `app.setting`. */
const pluginTabs = new Map<string, SettingTab>();

/** Merkt sich den Tab eines Plugins unter dessen ID; liefert das Vergessen. */
export function rememberSettingTab(id: string, tab: SettingTab): () => void {
  pluginTabs.set(id, tab);
  return () => {
    if (pluginTabs.get(id) === tab) pluginTabs.delete(id);
  };
}

/**
 * Inoffiziell, aber verbreitet (Bauplan 6.2, Stufe 3; im Korpus 20 von 100): `app.setting`.
 * Plugins öffnen damit die Einstellungen, meist gleich beim eigenen Tab.
 */
export class AppSetting {
  readonly #added = new Map<SettingTab, () => void>();
  #detachedEl: HTMLElement | null = null;

  constructor(private readonly workbench: Workbench) {}

  /**
   * Der Dialog, solange er offen ist, sonst ein loses Element ohne Eltern; Hotkey Helper erkennt
   * daran, ob die Einstellungen zu sehen sind.
   */
  get containerEl(): HTMLElement {
    const { document, settingsDialog } = this.workbench;
    const modalEl = settingsDialog?.isOpen
      ? document.querySelector<HTMLElement>('.modal.mod-settings')
      : null;
    this.#detachedEl ??= document.createElement('div');
    return modalEl?.closest<HTMLElement>('.modal-container') ?? modalEl ?? this.#detachedEl;
  }

  /** Hängt einen Tab ohne `Plugin.addSettingTab` an; das Plugin entfernt ihn selbst wieder. */
  addSettingTab(tab: SettingTab): void {
    this.removeSettingTab(tab);
    const { settingTabs } = this.workbench;
    const own = tab as { id?: unknown; name?: unknown; plugin?: { manifest?: PluginLabel } };
    const base = textOr(own.id, own.plugin?.manifest?.id ?? 'plugin-tab');
    let id = base;
    for (let n = 2; settingTabs.get(id); n++) id = `${base}:${n}`;
    const forget = rememberSettingTab(id, tab);
    const registration = settingTabs.add({
      id,
      name: textOr(own.name, own.plugin?.manifest?.name ?? base),
      group: 'plugins',
      containerEl: tab.containerEl,
      display: () => showSettingTab(tab),
      hide: () => hideSettingTab(tab),
    });
    this.#added.set(tab, () => {
      registration.dispose();
      forget();
    });
  }

  removeSettingTab(tab: SettingTab): void {
    this.#added.get(tab)?.();
    this.#added.delete(tab);
  }

  open(): void {
    this.workbench.settingsDialog?.open();
  }

  close(): void {
    this.workbench.settingsDialog?.close();
  }

  /**
   * Wechselt zum Tab mit dieser ID, bei Plugins die Plugin-ID; öffnet den Dialog bei Bedarf.
   * Liefert den Tab, `null` bei unbekannter ID (TaskNotes, Homepage).
   */
  openTabById(id: string): SettingTab | SettingTabContribution | null {
    const dialog = this.workbench.settingsDialog;
    if (!dialog) return null;
    if (dialog.isOpen) dialog.openTab(id);
    else dialog.open(id);
    return pluginTabs.get(id) ?? this.workbench.settingTabs.get(id) ?? null;
  }

  /**
   * Alle Tabs des Dialogs in seiner Reihenfolge, für Plugins der eigene `SettingTab`, für Mycels
   * Tabs deren Anmeldung mit `id`, `name` und `containerEl`. Plugins suchen darin nach IDs (Hotkey
   * Helper, Plugins Annotations) oder öffnen den ersten Tab (Settings Management).
   */
  get settingTabs(): (SettingTab | SettingTabContribution)[] {
    return orderedSettingTabs(this.workbench.settingTabs.list()).map(
      (tab) => pluginTabs.get(tab.id) ?? tab,
    );
  }

  /** Öffnet einen Tab aus {@link settingTabs}. */
  openTab(tab: SettingTab | SettingTabContribution): void {
    // Weitere Tabs desselben Plugins sind unter `<id>:2` angemeldet, tragen aber dieselbe `id`.
    const known = [...pluginTabs].find(([, own]) => own === tab)?.[0];
    const id = known ?? (tab as Partial<SettingTabContribution>).id;
    if (id) this.openTabById(id);
  }

  /** Inoffiziell: ID des sichtbaren Tabs; leer, solange der Dialog zu ist. */
  get lastTabId(): string {
    return this.workbench.settingsDialog?.activeTabId ?? '';
  }

  /** Die Tabs der geladenen Plugins. */
  get pluginTabs(): SettingTab[] {
    return this.workbench.settingTabs.list().flatMap((tab) => pluginTabs.get(tab.id) ?? []);
  }

  /** Der sichtbare Tab, falls er einem Plugin gehört. */
  get activeTab(): SettingTab | null {
    const id = this.workbench.settingsDialog?.activeTabId;
    return (id ? pluginTabs.get(id) : undefined) ?? null;
  }
}
