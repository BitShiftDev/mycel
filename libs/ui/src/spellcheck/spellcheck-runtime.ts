import {
  showNotice,
  type DisposableGroup,
  type SettingTabContribution,
  type Workbench,
} from '@mycel/api-v2';
import { showError } from '../workspace/offer-undo';
import { addWordWithUndo } from './add-word-with-undo';
import type { SpellcheckBridge } from './spellcheck-bridge';
import { SpellcheckService } from './spellcheck-service';

export const TOGGLE_SPELLCHECK_COMMAND = 'editor:toggle-spellcheck';

export const SPELLCHECK_TAB_ID = 'spellcheck';

/**
 * Der Tab „Rechtschreibung“, solange sein Inhalt noch nicht geladen ist: Er meldet sich sofort im
 * Einstellungsdialog an, holt den Inhalt aber erst beim ersten Öffnen per `import()` (Bauplan 9.1,
 * Schritt 4; das Startbundle hat keinen Platz dafür).
 *
 * Er steht deshalb hinter allen Tabs, die synchron laden: Die Verwaltung kommt erst nach dem
 * Nachladen. Ihn hinter „Dateibaum“ zu setzen kostet rund 200 Byte im Startbundle (ein
 * synchron angemeldeter Stub in `spellcheck-plugin.ts`), die es nicht gibt.
 */
class LazySpellcheckTab implements SettingTabContribution {
  readonly id = SPELLCHECK_TAB_ID;
  readonly name = 'Rechtschreibung';
  readonly group = 'app' as const;
  readonly containerEl: HTMLElement;
  private view: import('./spellcheck-tab').SpellcheckTabView | null = null;
  private shown = 0;

  constructor(
    document: Document,
    private readonly service: SpellcheckService,
  ) {
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'vertical-tab-content mycel-spellcheck-settings';
  }

  display(): void {
    const shown = ++this.shown;
    void import('./spellcheck-tab').then(({ SpellcheckTabView }) => {
      if (shown !== this.shown) return;
      this.view ??= new SpellcheckTabView(this.containerEl, this.service);
      this.view.show();
    });
  }

  hide(): void {
    this.shown++;
    this.view?.hide();
  }
}

/**
 * Alles an der Rechtschreibung, was nicht beim Start da sein muss: der Dienst, der den Schalter an
 * die Editoren verteilt, der Befehl zum Umschalten, „Einschalten“ im Kontextmenü, „Zum Wörterbuch
 * hinzufügen“ und der Einstellungs-Tab. `spellcheck-plugin.ts` lädt es per `import()` nach.
 */
export async function startSpellcheckRuntime(options: {
  readonly workbench: Workbench;
  readonly bridge: SpellcheckBridge;
  readonly disposables: DisposableGroup;
}): Promise<SpellcheckService> {
  const { workbench, bridge, disposables } = options;
  const control = await bridge.control();
  const service = new SpellcheckService(control);
  disposables.add(() => service.dispose());

  // Rechtsklick: Der Main-Prozess meldet Wort und Vorschläge, der Editor zeigt das Menü.
  disposables.add(
    control.onContextMenu((request) => {
      workbench.editorContextMenu
        .request(request)
        .catch((error: unknown) => console.error('Editor-Menü nicht gezeigt:', error));
    }),
  );

  disposables.add(
    workbench.editorContextMenu.provideSpellActions({
      addWord: (word, document) => addWordWithUndo(control, word, document),
      enable: async (document) => {
        try {
          await service.setEnabled(true);
          showNotice(document, 'Rechtschreibprüfung ist eingeschaltet.');
        } catch (error) {
          showError(document, 'Die Rechtschreibprüfung ließ sich nicht einschalten', error);
        }
      },
    }),
  );
  disposables.add(
    workbench.commands.register({
      id: TOGGLE_SPELLCHECK_COMMAND,
      name: 'Rechtschreibprüfung umschalten',
      icon: 'check',
      run: async () => {
        try {
          const enabled = await service.toggle();
          showNotice(
            workbench.document,
            enabled
              ? 'Rechtschreibprüfung ist eingeschaltet.'
              : 'Rechtschreibprüfung ist ausgeschaltet.',
          );
        } catch (error) {
          showError(
            workbench.document,
            'Die Rechtschreibprüfung ließ sich nicht umschalten',
            error,
          );
        }
      },
    }),
  );
  disposables.add(workbench.settingTabs.add(new LazySpellcheckTab(workbench.document, service)));

  // Den Stand zuletzt holen: Editoren, die schon offen sind, ziehen dann nach.
  await service.start().catch((error: unknown) => {
    console.error('Stand der Rechtschreibprüfung nicht gelesen:', error);
  });
  return service;
}
