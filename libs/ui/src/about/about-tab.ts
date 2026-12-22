import {
  addButton,
  addToggle,
  createMascot,
  createSettingRow,
  prefersReducedMotion,
  setMascotPose,
  type SettingTabContribution,
} from '@mycel/api-v2';
import {
  canDownloadUpdate,
  describeSystem,
  formatMegabytes,
  PROJECT_URL,
  type AppInfo,
  type Unsubscribe,
  type UpdateState,
} from '@mycel/core';
import { describeUpdateState } from '../app-update/app-updates';

/** Der Teil von `AppUpdates`, den der Tab braucht. */
export interface AboutTabUpdates {
  status(): Promise<UpdateState | null>;
  checkNow(): Promise<UpdateState | null>;
  setEnabled(enabled: boolean): Promise<UpdateState | null>;
  openRelease(url: string): void;
  download(): Promise<UpdateState | null>;
  cancelDownload(): Promise<UpdateState | null>;
  installNow(): Promise<UpdateState | null>;
  installOnQuit(): Promise<UpdateState | null>;
  onChange(listener: (state: UpdateState) => void): Unsubscribe;
}

export const ABOUT_TAB_ID = 'about';

export interface AboutTabOptions {
  readonly appInfo: () => Promise<AppInfo | null>;
  /** Version der Plugin-API, sobald die Kompatibilitätsschicht läuft. */
  readonly compatVersion: () => string | undefined;
  readonly reportIssue: () => void;
  readonly openUrl: (url: string) => void;
  /** Suche nach neuen Versionen; ohne sie fehlt der Abschnitt. */
  readonly updates?: AboutTabUpdates;
}

/**
 * Tab „Über Mycel“ (Bauplan 9.2, Zeilen 2 und 5): Version, Electron, System und die Version der
 * Plugin-API, mit der Mycel kompatibel ist, dazu die Suche nach neuen Versionen (Zeile 6),
 * „Fehler melden“ und die Projektseite. Reines DOM mit den Strukturklassen der Einstellungen wie
 * die übrigen Tabs.
 */
export class AboutSettingTab implements SettingTabContribution {
  readonly id = ABOUT_TAB_ID;
  readonly name = 'Über Mycel';
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private shown = 0;
  private stopUpdates: Unsubscribe | null = null;

  constructor(
    document: Document,
    private readonly options: AboutTabOptions,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-about-settings';
  }

  display(): void {
    const shown = ++this.shown;
    this.stopUpdates?.();
    this.containerEl.replaceChildren();
    const mascot = this.hero();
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

    if (this.options.updates) this.displayUpdates(this.options.updates, shown, mascot);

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

  /**
   * Schalter und Stand der Suche nach neuen Versionen. Der Schalter steht sichtbar hier, weil
   * Mycel sonst nur beim Installieren und Aktualisieren von Plugins einen fremden Server anfragt
   * (Bauplan 9.2, Zeile 6).
   */
  private displayUpdates(updates: AboutTabUpdates, shown: number, mascot: HTMLImageElement): void {
    const toggle = createSettingRow(this.containerEl, {
      name: 'Beim Start nach neuen Versionen suchen',
      desc: 'Fragt höchstens einmal am Tag die öffentliche Liste der Releases auf GitHub ab, ohne Anmeldung. Von einer neuen Version lädt Mycel nur die signierte Update-Datei und prüft sie, dann zeigt es einen Hinweis. Die Version selbst lädt es erst auf deinen Klick. Mycel sendet nichts über dich oder deinen Vault.',
    });
    const status = createSettingRow(this.containerEl, {
      name: 'Neue Versionen',
      desc: 'Wird gelesen …',
    });
    const progressEl = this.containerEl.ownerDocument.createElement('div');
    progressEl.className = 'mycel-update-progress';
    progressEl.setAttribute('role', 'progressbar');
    progressEl.setAttribute('aria-label', 'Download der neuen Version');
    const progressBarEl = this.containerEl.ownerDocument.createElement('span');
    progressEl.append(progressBarEl);
    progressEl.hidden = true;
    status.descEl.after(progressEl);

    let current: UpdateState | null = null;
    const button = (text: string, run: () => void): HTMLButtonElement => {
      const buttonEl = addButton(status.controlEl, { text, onClick: run });
      buttonEl.hidden = true;
      return buttonEl;
    };
    const release = button('Release ansehen', () => {
      if (current?.available) updates.openRelease(current.available.url);
    });
    const cancel = button('Abbrechen', () => void updates.cancelDownload().then(show));
    const onQuit = button('Beim Beenden aktualisieren', () => {
      void updates.installOnQuit().then(show);
    });
    const check = button('Jetzt suchen', () => {
      check.disabled = true;
      check.textContent = 'Sucht …';
      void updates.checkNow().then(show);
    });
    const download = button('Herunterladen', () => void updates.download().then(show));
    const install = button('Neu starten und aktualisieren', () => {
      void updates.installNow().then(show);
    });
    for (const primary of [download, install]) primary.classList.add('mod-cta');

    const show = (state: UpdateState | null) => {
      if (shown !== this.shown) return;
      current = state;
      status.descEl.textContent = state
        ? describeUpdateState(state)
        : 'Nur in der Desktop-App verfügbar.';
      const phase = state?.install.phase ?? 'unavailable';
      const isLoading = phase === 'checking' || phase === 'downloading';
      const focused = status.controlEl.contains(this.containerEl.ownerDocument.activeElement);

      release.hidden = !state?.available || isLoading || phase === 'ready';
      release.textContent = phase === 'unavailable' ? 'Release ansehen' : 'Was ist neu';
      cancel.hidden = !isLoading;
      onQuit.hidden = state?.install.phase !== 'ready' || state.install.onQuit;
      install.hidden = phase !== 'ready';
      download.hidden = !state || !canDownloadUpdate(state);
      if (state && canDownloadUpdate(state)) {
        download.textContent = `Herunterladen (${formatMegabytes(state.available.size)})`;
      }
      check.hidden = isLoading || phase === 'ready';
      check.disabled = !state;
      check.textContent = 'Jetzt suchen';
      // Der geklickte Knopf kann verschwunden sein; per Tastatur geht es sonst von vorn los.
      const visible = [cancel, install, download, check].find((buttonEl) => !buttonEl.hidden);
      if (focused && (this.containerEl.ownerDocument.activeElement as HTMLElement).hidden) {
        visible?.focus();
      }

      progressEl.hidden = state?.install.phase !== 'downloading';
      if (state?.install.phase === 'downloading') {
        const percent = Math.floor((state.install.received / state.install.total) * 100);
        progressEl.setAttribute('aria-valuenow', String(percent));
        progressBarEl.style.width = `${percent}%`;
      }
      // Myko schaut auf die neue Version, sonst blinzelt er ruhig. Nur beim Wechsel umstellen, sonst
      // beginnt sein Blinzeln mit jeder Meldung zum Fortschritt von vorn.
      const pose = state?.available ? 'schaut' : 'ruhig';
      if (mascot.dataset['pose'] === pose) return;
      const animate = !prefersReducedMotion(mascot.ownerDocument);
      setMascotPose(mascot, { pose, scale: 3, animate });
    };
    this.stopUpdates = updates.onChange(show);

    void updates.status().then((state) => {
      if (shown !== this.shown) return;
      show(state);
      if (!state) return;
      addToggle(toggle.controlEl, {
        value: state.enabled,
        label: 'Beim Start nach neuen Versionen suchen',
        onChange: (enabled) => void updates.setEnabled(enabled).then(show),
      });
    });
  }

  hide(): void {
    this.shown++;
    this.stopUpdates?.();
    this.stopUpdates = null;
    this.containerEl.replaceChildren();
  }

  /**
   * Kopf des Tabs mit Myko, Name und einem Satz (`docs/maskottchen/README.md`): Hier stellt sich
   * die App vor, Myko gehört dazu. Gibt das Bild zurück, damit die Suche nach neuen Versionen
   * seine Pose umstellen kann.
   */
  private hero(): HTMLImageElement {
    const document = this.containerEl.ownerDocument;
    const heroEl = document.createElement('div');
    heroEl.className = 'mycel-about-hero';
    const mascot = createMascot(document, { pose: 'ruhig', scale: 3 });
    const textEl = document.createElement('div');
    const nameEl = document.createElement('div');
    nameEl.className = 'mycel-about-name';
    nameEl.textContent = 'Mycel';
    const taglineEl = document.createElement('div');
    taglineEl.className = 'mycel-about-tagline';
    taglineEl.textContent = 'Notizen als Markdown-Dateien, kompatibel mit Obsidian-Plugins.';
    textEl.append(nameEl, taglineEl);
    heroEl.append(mascot, textEl);
    this.containerEl.append(heroEl);
    return mascot;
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
