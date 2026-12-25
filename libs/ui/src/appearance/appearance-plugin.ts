import { currentProfile, t } from '@mycel/i18n';
import { appearanceSettingTab, MascotSetting, showNotice } from '@mycel/api-v2';
import { LANGUAGE_CHANNELS, type IpcInvoke, type LanguageState } from '@mycel/core';
import { offerNewDesign } from './design-offer';
import { VAULT_BRIDGE } from '../session/vault-bridge';
import { ownProfileChoices, saveVaultProfile } from '../session/vault-profile';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';
import { SHOW_COLOR_ROLES_COMMAND } from '../color-roles/color-roles-ids';
import type { LanguageControl, NoticeHandle, ProfileControl, Workbench } from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';

/** IDs wie die gleichnamigen Befehle, die Plugins per `executeCommandById` aufrufen. */
export const TOGGLE_THEME_COMMAND = 'theme:toggle-light-dark';
export const USE_DARK_COMMAND = 'theme:use-dark';
export const USE_LIGHT_COMMAND = 'theme:use-light';
export const TOGGLE_DESIGN_COMMAND = 'mycel:toggle-design';

/** So lange wie bei gelöschten Dateien (`offerUndo`). */
const UNDO_DURATION_MS = 12_000;

function report(action: Promise<void>): void {
  action.catch((error: unknown) =>
    console.error('Darstellung konnte nicht gespeichert werden:', error),
  );
}

function languageControl(invoke: IpcInvoke): LanguageControl {
  return {
    status: async () => (await invoke(LANGUAGE_CHANNELS.status)) as LanguageState,
    choose: async (choice) => (await invoke(LANGUAGE_CHANNELS.choose, choice)) as LanguageState,
    restart: async () => void (await invoke(LANGUAGE_CHANNELS.restart)),
  };
}

function profileControl(workbench: Workbench, session: VaultSession): ProfileControl {
  return {
    profile: currentProfile().id,
    own: () => ownProfileChoices(workbench.config),
    choose: (id) =>
      void saveVaultProfile(workbench.config, id).then(
        () => {
          workbench.settingsDialog?.close();
          return session.reopen();
        },
        (error: unknown) => showError(workbench.document, t('profile.saveFailed'), error),
      ),
  };
}

/** Gesetzt in `load`; das Angebot kommt erst, wenn die Oberfläche steht. */
let current: Workbench | null = null;
let offer: NoticeHandle | null = null;

/**
 * Darstellung als internes Plugin (Bauplan 5, P3): Tab „Darstellung“ in den Einstellungen und
 * Befehle für hell und dunkel sowie die neue und die klassische Oberfläche, dazu das einmalige
 * Angebot der neuen Oberfläche. Die Arbeit macht `workbench.appearance`; `VaultSession` startet sie
 * vor dem ersten Rendern.
 */
export const appearancePlugin: CorePlugin = {
  id: 'appearance',
  load({ workbench, disposables, injector }) {
    const { appearance } = workbench;
    const bridge = injector.get(VAULT_BRIDGE);
    current = workbench;
    disposables.add(() => {
      offer?.hide();
      offer = null;
      current = null;
    });
    // Wer anderswo wählt (Einstellungen, Befehl), hat die Frage beantwortet.
    disposables.add(
      appearance.onCssChange(() => {
        if (appearance.config.designDecided) offer?.hide();
      }),
    );
    disposables.add(
      workbench.settingTabs.add(
        appearanceSettingTab(workbench.document, appearance, {
          showColorRoles: () => {
            // Der Dialog sperrt die Arbeitsfläche, die Vorschau öffnet dahinter.
            workbench.settingsDialog?.close();
            workbench.commands.execute(SHOW_COLOR_ROLES_COMMAND);
          },
          mascot: new MascotSetting(
            workbench.document,
            workbench.document.defaultView?.localStorage ?? null,
          ),
          offerUndo: (message, undo) =>
            showNotice(workbench.document, message, {
              duration: UNDO_DURATION_MS,
              action: { label: t('app.undo'), run: () => report(undo()) },
            }),
          language: bridge ? languageControl(bridge.invoke) : null,
          profile: profileControl(workbench, injector.get(VaultSession)),
        }),
      ),
    );
    disposables.add(
      workbench.commands.register({
        id: TOGGLE_THEME_COMMAND,
        name: t('commands.toggleLightDark'),
        icon: 'palette',
        run: () => report(appearance.setMode(appearance.isDark ? 'light' : 'dark')),
      }),
    );
    disposables.add(
      workbench.commands.register({
        id: USE_DARK_COMMAND,
        name: t('commands.useDark'),
        run: () => report(appearance.setMode('dark')),
      }),
    );
    disposables.add(
      workbench.commands.register({
        id: USE_LIGHT_COMMAND,
        name: t('commands.useLight'),
        run: () => report(appearance.setMode('light')),
      }),
    );
    disposables.add(
      workbench.commands.register({
        id: TOGGLE_DESIGN_COMMAND,
        name: t('commands.toggleDesign'),
        icon: 'paintbrush',
        run: () =>
          report(
            appearance.setDesign(appearance.settings.design === 'mycel' ? 'classic' : 'mycel'),
          ),
      }),
    );
  },
  onLayoutReady() {
    if (current) offer = offerNewDesign(current);
  },
};
