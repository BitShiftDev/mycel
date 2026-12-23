import type { SettingTabContribution } from '../workbench/workbench';

/** Der Inhalt eines Tabs; er zeichnet in das `containerEl`, das er beim Laden bekommt. */
export type SettingTabView = Pick<SettingTabContribution, 'display' | 'hide'>;

export interface LazySettingTabOptions {
  readonly id: string;
  readonly name: string;
  /** Eigene Klasse am `containerEl`, für das CSS des Tabs. */
  readonly className: string;
  /** Holt den Inhalt per `import()`; läuft höchstens einmal mit Erfolg. */
  readonly load: (containerEl: HTMLElement) => Promise<SettingTabView>;
}

/**
 * Tab der App, der sich sofort anmeldet, seinen Inhalt aber erst beim ersten Öffnen lädt: Die
 * Einstellungen braucht beim Start niemand, und das Startbundle hat dafür keinen Platz.
 */
export class LazySettingTab implements SettingTabContribution {
  readonly id: string;
  readonly name: string;
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private view: SettingTabView | null = null;
  private loading: Promise<SettingTabView> | null = null;
  private shown = 0;

  constructor(
    document: Document,
    private readonly options: LazySettingTabOptions,
  ) {
    this.id = options.id;
    this.name = options.name;
    this.containerEl = document.createElement('div');
    this.containerEl.className = `vertical-tab-content ${options.className}`;
  }

  async display(): Promise<void> {
    const shown = ++this.shown;
    this.view ??= await this.load();
    // Inzwischen verlassen oder noch einmal geöffnet: Dann zeichnet der spätere Aufruf.
    if (shown === this.shown) await this.view.display();
  }

  hide(): void {
    this.shown++;
    this.view?.hide();
  }

  private load(): Promise<SettingTabView> {
    this.loading ??= this.options.load(this.containerEl).catch((error: unknown) => {
      this.loading = null;
      throw error;
    });
    return this.loading;
  }
}
