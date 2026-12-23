import { t } from '@mycel/i18n';
import { LazySettingTab } from '@mycel/api-v2';
import { AppUpdates } from '../app-update/app-updates';
import type { CorePlugin } from '../session/core-plugin';
import { collectIssueReportSections, IssueReporting } from './issue-reporting';

export const REPORT_ISSUE_COMMAND = 'app:report-issue';
export const ABOUT_TAB_ID = 'about';

/**
 * „Fehler melden“ als internes Plugin (Bauplan 9.2, Zeile 5): Befehl, Tab „Über Mycel“ mit Knopf
 * und der Griff `workbench.issueReporter`, über den etwa die Fehlerzeile eines Community-Plugins
 * den Dialog öffnet. Den Bericht baut {@link IssueReporting}, das auch ohne Vault arbeitet.
 */
export const issueReportPlugin: CorePlugin = {
  id: 'issue-report',
  load({ workbench, injector, disposables }) {
    const reporting = injector.get(IssueReporting);
    const open = (request?: Parameters<IssueReporting['open']>[0]) => {
      // Der Dialog liegt sonst hinter dem Einstellungsdialog.
      workbench.settingsDialog?.close();
      void reporting.open(request);
    };
    disposables.add(workbench.provideIssueReporter({ open }));
    disposables.add(
      workbench.commands.register({
        id: REPORT_ISSUE_COMMAND,
        name: t('app.reportError'),
        icon: 'alert-triangle',
        run: () => open(),
      }),
    );
    disposables.add(
      workbench.settingTabs.add(
        new LazySettingTab(workbench.document, {
          id: ABOUT_TAB_ID,
          name: t('about.title'),
          className: 'mycel-about-settings',
          load: async (containerEl) => {
            const { AboutSettingTab } = await import('../about/about-tab');
            return new AboutSettingTab(containerEl, {
              appInfo: () => reporting.appInfo(),
              compatVersion: () => collectIssueReportSections(workbench).compatVersion,
              reportIssue: () => open(),
              openUrl: (url) => void workbench.document.defaultView?.open(url, '_blank'),
              updates: injector.get(AppUpdates),
            });
          },
        }),
      ),
    );
  },
};
