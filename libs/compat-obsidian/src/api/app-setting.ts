import type { Workbench } from '@mycel/api-v2';
import type { SettingTab } from '../ui/setting-tab';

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
  constructor(private readonly workbench: Workbench) {}

  open(): void {
    this.workbench.settingsDialog?.open();
  }

  close(): void {
    this.workbench.settingsDialog?.close();
  }

  /** Wechselt zum Tab mit dieser ID, bei Plugins die Plugin-ID; öffnet den Dialog bei Bedarf. */
  openTabById(id: string): void {
    const dialog = this.workbench.settingsDialog;
    if (!dialog) return;
    if (dialog.isOpen) dialog.openTab(id);
    else dialog.open(id);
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
