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

  /**
   * Zeichnet den sichtbaren Tab neu. Die deklarativen Einstellungen, für die `update()` gedacht
   * ist, fehlen noch; Plugins rufen es auch für Tabs mit eigenem `display()` (Meta Bind).
   */
  update(): void {
    if (this.containerEl.isConnected) this.display();
  }

  /** Wird beim Verlassen des Tabs aufgerufen; leert den Inhalt. */
  hide(): void {
    this.containerEl.replaceChildren();
  }
}

/** Einstellungs-Tab eines Plugins; `addSettingTab()` registriert ihn unter der Plugin-ID. */
export abstract class PluginSettingTab extends SettingTab {
  // `plugin` gehört laut API zur Signatur; Plugins speichern es selbst in einem eigenen Feld.
  constructor(app: App, plugin: Plugin) {
    super(app);
    // Inoffiziell (Bauplan 6.2, Stufe 3): `id` und `name` des Tabs; Smart Connections kürzt den
    // Namen. Nur, wo die Unterklasse nichts Eigenes mitbringt.
    const manifest = (plugin as Partial<Plugin> | undefined)?.manifest;
    const target = this as unknown as Record<string, unknown>;
    if (!('id' in target)) target['id'] = manifest?.id ?? '';
    if (!('name' in target)) target['name'] = manifest?.name ?? '';
  }
}
