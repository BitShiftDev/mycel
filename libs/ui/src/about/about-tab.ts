import { addButton, createSettingRow, type SettingTabContribution } from '@mycel/api-v2';
import { describeSystem, PROJECT_URL, type AppInfo } from '@mycel/core';

export const ABOUT_TAB_ID = 'about';

export interface AboutTabOptions {
  readonly appInfo: () => Promise<AppInfo | null>;
  /** Version der Plugin-API, sobald die Kompatibilitätsschicht läuft. */
  readonly compatVersion: () => string | undefined;
  readonly reportIssue: () => void;
  readonly openUrl: (url: string) => void;
}

/**
 * Tab „Über Mycel“ (Bauplan 9.2, Zeilen 2 und 5): Version, Electron, System und die Version der
 * Plugin-API, mit der Mycel kompatibel ist, dazu „Fehler melden“ und die Projektseite. Reines DOM
 * mit den Strukturklassen der Einstellungen wie die übrigen Tabs.
 */
export class AboutSettingTab implements SettingTabContribution {
  readonly id = ABOUT_TAB_ID;
  readonly name = 'Über Mycel';
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private shown = 0;

  constructor(
    document: Document,
    private readonly options: AboutTabOptions,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-about-settings';
  }

  display(): void {
    const shown = ++this.shown;
    this.containerEl.replaceChildren();
    const version = this.row('Version', 'Wird gelesen …');
    const electron = this.row('Electron', 'Wird gelesen …');
    const system = this.row('System', 'Wird gelesen …');
    const compat = this.options.compatVersion();
    this.row(
      'Kompatibilität',
      compat
        ? `Community-Plugins für die Plugin-API ${compat}`
        : 'Die Community-Plugins laden noch oder sind nicht verfügbar.',
    );
    void this.options.appInfo().then((info) => {
      if (shown !== this.shown) return;
      version.textContent = info?.version ?? 'unbekannt';
      electron.textContent = info
        ? `${info.electron} (Chromium ${info.chrome}, Node ${info.node})`
        : 'unbekannt';
      system.textContent = info ? describeSystem(info) : 'unbekannt';
    });

    const report = createSettingRow(this.containerEl, {
      name: 'Fehler melden',
      desc: 'Stellt einen Bericht mit Versionen, Plugins und den letzten Fehlern zusammen. Du siehst ihn vor dem Teilen; Mycel sendet nichts selbst.',
    });
    addButton(report.controlEl, {
      text: 'Fehler melden …',
      onClick: () => this.options.reportIssue(),
    });
    const project = createSettingRow(this.containerEl, {
      name: 'Projektseite',
      desc: 'Quelltext, bekannte Fehler und neue Versionen auf GitHub. Lizenz: MPL-2.0.',
    });
    addButton(project.controlEl, {
      text: 'Auf GitHub öffnen',
      onClick: () => this.options.openUrl(PROJECT_URL),
    });
  }

  hide(): void {
    this.shown++;
    this.containerEl.replaceChildren();
  }

  /** Zeile mit einem Wert, der sich markieren und kopieren lässt. */
  private row(name: string, value: string): HTMLElement {
    const row = createSettingRow(this.containerEl, { name });
    const valueEl = this.containerEl.ownerDocument.createElement('span');
    valueEl.className = 'mycel-about-value';
    valueEl.textContent = value;
    row.controlEl.append(valueEl);
    return valueEl;
  }
}
