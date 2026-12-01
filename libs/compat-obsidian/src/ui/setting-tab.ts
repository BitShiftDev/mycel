import { workbenchOf } from '../api/app-context';
import type { App } from '../api/app';
import type { Plugin } from '../api/plugin';
import { createElement } from '../dom/create-element';

/**
 * Ein Tab im Einstellungsdialog. Plugins füllen `containerEl` in `display()` selbst; der Dialog
 * hängt das Element nur ein (Bauplan 4.1, Tabelle).
 */
export abstract class SettingTab {
  app: App;
  containerEl: HTMLElement;
  icon = 'settings';

  constructor(app: App) {
    this.app = app;
    this.containerEl = createElement(workbenchOf(app).document, 'div', 'vertical-tab-content');
  }

  abstract display(): void;

  /** Wird beim Verlassen des Tabs aufgerufen; leert den Inhalt. */
  hide(): void {
    this.containerEl.replaceChildren();
  }
}

/** Einstellungs-Tab eines Plugins; `addSettingTab()` registriert ihn unter der Plugin-ID. */
export abstract class PluginSettingTab extends SettingTab {
  // `plugin` gehört laut API zur Signatur; Plugins speichern es selbst in einem eigenen Feld.
  constructor(app: App, _plugin: Plugin) {
    super(app);
  }
}
