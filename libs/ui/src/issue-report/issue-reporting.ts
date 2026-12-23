import { t } from '@mycel/i18n';
import { DOCUMENT, inject, InjectionToken, Service } from '@angular/core';
import {
  Keymap,
  openIssueReportDialog,
  type IssueReportDialog,
  type IssueReportRequest,
  type Workbench,
} from '@mycel/api-v2';
import {
  APP_CHANNELS,
  buildIssueReport,
  ErrorLog,
  parseAppInfo,
  type AppInfo,
  type IssueReportSection,
  type RedactedFolder,
} from '@mycel/core';
import { VAULT_BRIDGE } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';

/**
 * Die letzten Fehler der Sitzung. Die App legt das Protokoll vor Angular an und füllt es mit
 * `captureErrors`, damit auch Fehler beim Start darin stehen.
 */
export const ERROR_LOG = new InjectionToken<ErrorLog>('ERROR_LOG', {
  factory: () => new ErrorLog(),
});

/** Führt die Beiträge zusammen; spätere überschreiben frühere. */
export function collectIssueReportSections(workbench: Workbench | null): IssueReportSection {
  let section: IssueReportSection = {};
  for (const source of workbench?.issueReports.list() ?? []) {
    try {
      section = { ...section, ...source.collect() };
    } catch (error) {
      console.error(`Beitrag „${source.id}“ zum Fehlerbericht ist gescheitert:`, error);
    }
  }
  return section;
}

/**
 * „Fehler melden“ für die ganze App (Bauplan 9.2, Zeile 5; Bauplan 11): stellt den Bericht aus
 * Versionen, System, den Beiträgen der Workbench (Community-Plugins) und dem Fehlerprotokoll
 * zusammen, entfernt Vault-Pfad, Heimatordner und Namen aus dem Vault und zeigt ihn im Dialog.
 * Funktioniert auch ohne offenen Vault, etwa aus dem Fehlerbanner der Startseite.
 */
@Service()
export class IssueReporting {
  private readonly bridge = inject(VAULT_BRIDGE);
  private readonly session = inject(VaultSession);
  private readonly errors = inject(ERROR_LOG);
  private readonly document = inject(DOCUMENT);
  private info: Promise<AppInfo | null> | null = null;
  private dialog: IssueReportDialog | null = null;

  /** Version und System aus dem Main-Prozess; `null` außerhalb von Electron. */
  appInfo(): Promise<AppInfo | null> {
    this.info ??= this.bridge
      ? this.bridge
          .invoke(APP_CHANNELS.info)
          .then(parseAppInfo)
          .catch((error: unknown) => {
            console.error('Angaben zur App nicht lesbar:', error);
            this.info = null;
            return null;
          })
      : Promise.resolve(null);
    return this.info;
  }

  /** Öffnet den Dialog; ein schon offener schließt vorher. */
  async open(request: IssueReportRequest = {}): Promise<void> {
    const app = await this.appInfo();
    this.dialog?.close();
    const workbench = this.session.workbench();
    const { keymap, release } = this.keymapFor(workbench);
    const window = this.document.defaultView;
    this.dialog = openIssueReportDialog({
      document: workbench?.document ?? this.document,
      keymap,
      kind: request.kind ?? 'bug',
      build: (kind) => this.report(app, workbench, { ...request, kind }),
      copy: async (text) => {
        if (!window?.navigator.clipboard) throw new Error(t('issueReport.noClipboard'));
        await window.navigator.clipboard.writeText(text);
      },
      // Der Main-Prozess öffnet Adressen mit `https:` im Browser des Systems, nie in der App.
      openUrl: (url) => void window?.open(url, '_blank'),
      onClose: () => {
        release();
        this.dialog = null;
      },
    });
  }

  private report(
    app: AppInfo | null,
    workbench: Workbench | null,
    request: IssueReportRequest & Required<Pick<IssueReportRequest, 'kind'>>,
  ): string {
    const vault = this.session.vault();
    const root = this.session.info()?.root;
    const folders: RedactedFolder[] = [];
    if (root) folders.push({ path: root, replacement: '<Vault>' });
    if (app?.homeDir) folders.push({ path: app.homeDir, replacement: '~' });
    return buildIssueReport(
      {
        ...collectIssueReportSections(workbench),
        kind: request.kind,
        app,
        vaultFiles: vault ? vault.files().length : null,
        errors: this.errors.entries(),
        ...(request.message === undefined ? {} : { message: request.message }),
        ...(request.pluginId === undefined ? {} : { pluginId: request.pluginId }),
      },
      { folders, files: vault ? vault.files().map((file) => file.path) : [] },
    );
  }

  /**
   * Ohne Vault gibt es keine Tastenbelegung der Workbench; dann bekommt der Dialog eine eigene,
   * die nur so lange am Dokument hängt, wie er offen ist (Escape schließt).
   */
  private keymapFor(workbench: Workbench | null): { keymap: Keymap; release: () => void } {
    if (workbench) return { keymap: workbench.keymap, release: () => undefined };
    const keymap = new Keymap();
    const attached = keymap.attach(this.document);
    return { keymap, release: () => attached.dispose() };
  }
}
