import { currentWorkbench, workbenchOf } from '../api/app-context';
import type { App } from '../api/app';
import { notSupported } from '../api/not-supported';
import type { Plugin } from '../api/plugin';
import { createElement } from '../dom/create-element';
import { closeDefinitions, refreshDefinitions, renderDefinitions } from './declarative-settings';
import { PLUGIN_UI_CLASS } from './plugin-ui';
import type { SettingDefinitionItem } from './setting-definitions';

/**
 * Ein Tab im Einstellungsdialog. Plugins beschreiben ihn entweder mit `getSettingDefinitions()`
 * (seit API 1.13), dann zeichnet Mycel die Seite, oder sie füllen `containerEl` in `display()`
 * selbst; der Dialog hängt das Element nur ein (Bauplan 4.1, Tabelle).
 */
export class SettingTab {
  app!: App;
  containerEl: HTMLElement;
  icon = 'settings';
  /** Die Definitionen vom letzten `update()`. */
  settingItems: SettingDefinitionItem[] = [];

  /**
   * `obsidian.d.ts` deklariert für `SettingTab` keinen Konstruktor: Plugins rufen auch `super()`
   * und setzen `app` selbst (LaTeX Suite, für Unterseiten).
   */
  constructor(app?: App) {
    const { document } = app ? workbenchOf(app) : currentWorkbench();
    if (app) this.app = app;
    this.containerEl = createElement(document, 'div', `vertical-tab-content ${PLUGIN_UI_CLASS}`);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [];
  }

  /**
   * Holt die Definitionen neu und zeichnet den Tab, wenn er zu sehen ist. Plugins rufen es auch
   * für Tabs mit eigenem `display()` (Meta Bind).
   */
  update(): void {
    loadDefinitions(this);
    if (!this.containerEl.isConnected) return;
    if (this.settingItems.length > 0) renderDefinitions(this);
    else this.display();
  }

  getControlValue(key: string): unknown {
    return this.app.vault.getConfig(key);
  }

  setControlValue(_key: string, _value: unknown): void | Promise<void> {
    notSupported('SettingTab.setControlValue');
  }

  refreshDomState(): void {
    refreshDefinitions(this);
  }

  /** Zeichnet die Definitionen; Tabs ohne sie überschreiben diese Methode. */
  display(): void {
    loadDefinitions(this);
    if (this.settingItems.length > 0) renderDefinitions(this);
  }

  /**
   * Wird beim Verlassen des Tabs aufgerufen. Leert den Inhalt nicht: Plugins rufen erst
   * `super.hide()` und bauen danach ihre Svelte-Oberfläche ab, die ihre Elemente noch im Tab
   * erwartet (Periodic Notes). Das Leeren übernimmt {@link hideSettingTab}.
   */
  hide(): void {}
}

/** Einstellungs-Tab eines Plugins; `addSettingTab()` registriert ihn unter der Plugin-ID. */
export class PluginSettingTab extends SettingTab {
  constructor(app: App, plugin: Plugin) {
    super(app);
    // Inoffiziell (Bauplan 6.2, Stufe 3): `id` und `name` des Tabs; Smart Connections kürzt den
    // Namen. Nur, wo die Unterklasse nichts Eigenes mitbringt.
    const manifest = (plugin as Partial<Plugin> | undefined)?.manifest;
    const target = this as unknown as Record<string, unknown>;
    if (!('id' in target)) target['id'] = manifest?.id ?? '';
    if (!('name' in target)) target['name'] = manifest?.name ?? '';
    // `getControlValue` liest `this.plugin.settings`; nicht jedes Plugin setzt das Feld selbst.
    if (!('plugin' in target)) target['plugin'] = plugin;
  }

  /** Liest aus `plugin.settings`; wer anders speichert, überschreibt beide Methoden. */
  override getControlValue(key: string): unknown {
    return ownerOf(this).settings?.[key];
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    const plugin = ownerOf(this);
    plugin.settings ??= {};
    plugin.settings[key] = value;
    await plugin.saveData(plugin.settings);
  }
}

type SettingsOwner = Plugin & { settings?: Record<string, unknown> };

/** Über eine Funktion, weil Unterklassen `plugin` selbst deklarieren. */
function ownerOf(tab: PluginSettingTab): SettingsOwner {
  return (tab as unknown as { plugin: SettingsOwner }).plugin;
}

/** Holt die Definitionen; Fremdes, das keine Liste ist, zählt als keine. */
export function loadDefinitions(tab: SettingTab): void {
  const definitions = tab.getSettingDefinitions();
  tab.settingItems = Array.isArray(definitions) ? definitions : [];
}

/**
 * Zeigt den Tab im Dialog. Liefert das Plugin Definitionen, wird `display()` nicht gerufen (so
 * beschreibt es `obsidian.d.ts`): Es ist dann nur der Rückfall für ältere Versionen.
 */
export function showSettingTab(tab: SettingTab): void {
  loadDefinitions(tab);
  if (tab.settingItems.length > 0) renderDefinitions(tab);
  else tab.display();
}

/** Verlässt den Tab; räumt auch auf, wenn das Plugin `hide()` ohne `super` überschreibt. */
export function hideSettingTab(tab: SettingTab): void {
  try {
    tab.hide();
  } finally {
    closeDefinitions(tab);
    tab.containerEl.replaceChildren();
  }
}
