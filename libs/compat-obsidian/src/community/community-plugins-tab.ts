import type { Disposable, SettingTabContribution, Workbench } from '@mycel/api-v2';
import { createChild } from '../dom/create-element';
import { Setting } from '../ui/setting';
import type { CommunityPluginInfo, CommunityPlugins } from './community-plugins';
import { CAPABILITY_LABELS } from './plugin-analysis';

export const COMMUNITY_PLUGINS_TAB_ID = 'community-plugins';

/**
 * Tab „Community-Plugins“ im Einstellungsdialog: eingeschränkter Modus, installierte Plugins zum
 * Ein- und Ausschalten, Ladefortschritt, Ladefehler und fehlende Schnittstellen (Bauplan 6.4,
 * Bauplan 11).
 *
 * Reines DOM mit {@link Setting}, damit Themes ihn wie die Tabs der Plugins darstellen. Solange er
 * sichtbar ist, zeichnet er sich bei jeder Änderung der Verwaltung neu.
 */
export class CommunityPluginsTab implements SettingTabContribution {
  readonly id = COMMUNITY_PLUGINS_TAB_ID;
  readonly name = 'Community-Plugins';
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private subscription: Disposable | null = null;

  /**
   * @param confirmTrust fragt vor dem Ausschalten des eingeschränkten Modus nach; Mycel nutzt
   *   dafür {@link confirmCommunityPlugins}.
   */
  constructor(
    workbench: Workbench,
    private readonly plugins: CommunityPlugins,
    private readonly confirmTrust: () => Promise<boolean>,
  ) {
    this.containerEl = workbench.document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-community-plugins';
  }

  display(): void {
    this.subscription ??= this.plugins.onChange(() => this.render());
    this.render();
    // Neu einlesen, damit Plugins erscheinen, die seit dem Öffnen des Vaults installiert wurden.
    void this.plugins.refresh().catch((error: unknown) => console.error(error));
  }

  hide(): void {
    this.subscription?.dispose();
    this.subscription = null;
    this.containerEl.replaceChildren();
  }

  private render(): void {
    const { containerEl, plugins } = this;
    containerEl.replaceChildren();

    new Setting(containerEl)
      .setName('Eingeschränkter Modus')
      .setDesc(
        'Ist er an, lädt Mycel keine Community-Plugins. Plugins laufen sonst mit vollem Zugriff auf Dateien, Netzwerk und andere Programme.',
      )
      .addToggle((toggle) =>
        toggle
          .setValue(plugins.restricted)
          .setTooltip('Eingeschränkter Modus')
          .onChange(async (restricted) => {
            if (!restricted && !(await this.confirmTrust())) {
              toggle.setValue(true);
              return;
            }
            await plugins.setRestricted(restricted);
          }),
      );

    const installed = plugins.plugins();
    new Setting(containerEl)
      .setName('Installierte Plugins')
      .setDesc(
        installed.length === 0
          ? 'Im Ordner .obsidian/plugins liegen keine Plugins.'
          : `${installed.length} im Ordner .obsidian/plugins`,
      )
      .setHeading()
      .addExtraButton((button) =>
        button
          .setIcon('refresh-cw')
          .setTooltip('Neu einlesen')
          .onClick(() => void plugins.refresh()),
      );

    for (const plugin of installed) this.renderPlugin(plugin);

    const missing = plugins.missingSymbols();
    if (missing.length > 0) {
      new Setting(containerEl)
        .setName('Fehlende Schnittstellen')
        .setDesc(
          `Plugins haben diese Teile der Plugin-API abgefragt, die Mycel noch nicht kennt: ${missing.join(', ')}`,
        )
        .setClass('mycel-missing-symbols');
    }
  }

  private renderPlugin(plugin: CommunityPluginInfo): void {
    const { manifest } = plugin;
    const setting = new Setting(this.containerEl)
      .setName(manifest?.name ?? plugin.folder)
      .setClass('mycel-community-plugin');
    setting.settingEl.dataset['pluginId'] = plugin.id;

    if (manifest) {
      const author = manifest.author ? ` · ${manifest.author}` : '';
      createChild(setting.descEl, 'div', { text: `Version ${manifest.version}${author}` });
      if (manifest.description) createChild(setting.descEl, 'div', { text: manifest.description });
      const capabilitiesEl = createChild(setting.descEl, 'div', 'mycel-plugin-capabilities');
      void this.plugins.capabilities(plugin.id).then((capabilities) => {
        if (capabilities.length === 0) return;
        capabilitiesEl.textContent = `Code-Analyse: ${capabilities
          .map((capability) => CAPABILITY_LABELS[capability])
          .join(', ')}`;
      });
    }
    if (plugin.enabled && !plugin.loaded && this.plugins.restricted && !plugin.error) {
      createChild(setting.descEl, 'div', {
        cls: 'mycel-plugin-status',
        text: 'Aktiviert, aber im eingeschränkten Modus nicht geladen.',
      });
    }
    if (plugin.loading) {
      createChild(setting.descEl, 'div', {
        cls: 'mycel-plugin-status',
        text: 'Startet noch. Zum Abbrechen deaktivieren.',
      });
    }
    setting.setErrorMessage(plugin.error);

    setting.addToggle((toggle) =>
      toggle
        .setValue(plugin.enabled)
        .setTooltip(plugin.enabled ? 'Deaktivieren' : 'Aktivieren')
        .setDisabled(manifest === null)
        .onChange((enabled) => this.plugins.setEnabled(plugin.id, enabled)),
    );
  }
}
