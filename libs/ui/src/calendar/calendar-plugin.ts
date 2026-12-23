import { t } from '@mycel/i18n';
import type { EnvironmentInjector } from '@angular/core';
import { CALENDAR_VIEW_TYPE, type Workspace, type WorkspaceLeaf } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { AngularView } from '../workspace/angular-view';
import { showError } from '../workspace/offer-undo';
import { openSingleTab } from '../workspace/open-single-tab';
import { addRibbonAction } from '../workspace/ribbon-action';
import type { CalendarPane } from './calendar-pane';

export const OPEN_CALENDAR_COMMAND = 'mycel-calendar:open';

class CalendarView extends AngularView<CalendarPane> {
  constructor(leaf: WorkspaceLeaf, injector: EnvironmentInjector) {
    super(
      leaf,
      { load: () => import('./calendar-pane').then((module) => module.CalendarPane) },
      injector,
    );
  }

  getViewType(): string {
    return CALENDAR_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.calendar');
  }

  override getIcon(): string {
    return 'calendar-days';
  }
}

/**
 * Der Kalender als internes Plugin: zeigt die Termine aus den Kalenderdateien im Ordner „Kalender“.
 * In der neuen Oberfläche ist er eine Seite wie „Heute“, klassisch ein Tab wie der Graph.
 */
export const calendarPlugin: CorePlugin = (() => {
  let workspace: Workspace | null = null;
  let startSubscriptions: () => void = () => {};

  return {
    id: CALENDAR_VIEW_TYPE,
    load({ workbench, injector, disposables }) {
      workspace = null;
      disposables.add(() => (workspace = null));
      startSubscriptions = () =>
        void import('./calendar-subscriptions')
          .then(({ CalendarSubscriptions }) => {
            if (!disposables.isDisposed) {
              disposables.add(injector.get(CalendarSubscriptions).start());
            }
          })
          .catch((error: unknown) => console.error('Kalender-Abos starten nicht:', error));
      const open = () => {
        if (!workspace) return;
        const opened = workbench.appearance.usesNewDesign
          ? workspace.showCalendar()
          : openSingleTab(workspace, CALENDAR_VIEW_TYPE);
        void opened.catch((error: unknown) =>
          showError(workbench.document, t('views.calendarFailed'), error),
        );
      };
      disposables.add(
        workbench.views.register(CALENDAR_VIEW_TYPE, (leaf) => new CalendarView(leaf, injector)),
      );
      disposables.add(
        workbench.commands.register({
          id: OPEN_CALENDAR_COMMAND,
          name: t('commands.openCalendar'),
          icon: 'calendar-days',
          isEnabled: () => workspace !== null,
          run: open,
        }),
      );
      disposables.add(
        addRibbonAction(workbench, {
          icon: 'calendar-days',
          label: t('commands.openCalendar'),
          commandId: OPEN_CALENDAR_COMMAND,
          // In der neuen Oberfläche steht „Kalender“ schon oben in der Navigation.
          className: 'mycel-ribbon-calendar',
          run: open,
        }),
      );
    },
    onLayoutReady(current) {
      workspace = current;
      startSubscriptions();
    },
  };
})();
