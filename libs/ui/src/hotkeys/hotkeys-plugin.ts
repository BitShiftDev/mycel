import { t } from '@mycel/i18n';
import { deviceKind, type SettingTabContribution, type Workbench } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

export const HOTKEYS_TAB_ID = 'hotkeys';
/** Öffnet die Einstellungen auf diesem Tab, damit der Weg auch über die Befehlspalette geht. */
export const OPEN_HOTKEYS_COMMAND = 'app:open-hotkeys';

/**
 * Der Tab „Tastenkürzel“, solange sein Inhalt noch nicht geladen ist: Er meldet sich sofort an,
 * holt die Ansicht aber erst beim ersten Öffnen per `import()`, weil das Startbundle keinen Platz
 * dafür hat (siehe „Startbundle“ in den Entwicklernotizen).
 */
class LazyHotkeysTab implements SettingTabContribution {
  readonly id = HOTKEYS_TAB_ID;
  readonly name = t('hotkeys.title');
  readonly containerEl: HTMLElement;
  private view: import('./hotkeys-tab').HotkeysTabView | null = null;
  private shown = 0;

  constructor(private readonly workbench: Workbench) {
    this.containerEl = workbench.document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-hotkey-settings';
  }

  async display(): Promise<void> {
    const shown = ++this.shown;
    const { HotkeysTabView } = await import('./hotkeys-tab');
    if (shown !== this.shown) return;
    this.view ??= new HotkeysTabView(this.containerEl, this.workbench);
    this.view.show();
  }

  hide(): void {
    this.shown++;
    this.view?.hide();
  }
}

/**
 * Eigene Tastenkürzel als internes Plugin (Bauplan 6.2, Stufe 3): Die Kürzel selbst liest
 * `VaultConfig` aus `hotkeys.json`, und die `CommandRegistry` wendet sie an; hier stehen nur der
 * Tab in den Einstellungen und ein Befehl, der ihn öffnet.
 */
export const hotkeysPlugin: CorePlugin = {
  id: 'hotkeys',
  load({ workbench, disposables }) {
    if (deviceKind() === 'phone') return;
    disposables.add(workbench.settingTabs.add(new LazyHotkeysTab(workbench)));
    disposables.add(
      workbench.commands.register({
        id: OPEN_HOTKEYS_COMMAND,
        name: t('commands.editHotkeys'),
        icon: 'keyboard',
        run: () => workbench.settingsDialog?.open(HOTKEYS_TAB_ID),
      }),
    );
  },
};
