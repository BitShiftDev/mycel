import type { VaultConfig } from '@mycel/core';
import { currentProfile, t } from '@mycel/i18n';
import {
  PROFILE_TAB_ID,
  profileSettingTab,
  showNotice,
  type NoticeHandle,
  type ProfileControl,
} from '@mycel/api-v2';
import type { CorePlugin } from '../session/core-plugin';
import { saveVaultProfile, storedProfiles, vaultProfiles } from '../session/vault-profile';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';

/** So lange wie bei gelöschten Dateien (`offerUndo`). */
const UNDO_DURATION_MS = 12_000;

/**
 * Tab „Profil“ in den Einstellungen. Ändert sich dabei das geltende Profil, lädt der Vault neu, damit
 * überall die neuen Begriffe stehen; Workbench und Konfiguration sind danach andere.
 */
export const profilePlugin: CorePlugin = {
  id: 'profile',
  load({ info, workbench, disposables, injector }) {
    const { document, config } = workbench;
    const session = injector.get(VaultSession);
    let draftNotice: NoticeHandle | null = null;
    // Ein Entwurf gehört zu diesem Vault und seinem Dialog.
    disposables.add(() => draftNotice?.hide());

    const attempt = async (action: () => Promise<void>) => {
      try {
        await action();
      } catch (error) {
        showError(document, t('profile.saveFailed'), error);
      }
    };
    /** Lädt den Vault neu, falls jetzt ein anderes Profil gilt als das, mit dem er offen ist. */
    const refresh = async (now: VaultConfig) => {
      const { current } = vaultProfiles(now, session.deviceProfile());
      if (JSON.stringify(current) === JSON.stringify(currentProfile())) return;
      session.workbench()?.settingsDialog?.close();
      await session.reopen();
    };
    const undoRemoval = (undo: (now: VaultConfig) => Promise<void>) =>
      attempt(async () => {
        const now = session.workbench()?.config;
        // Inzwischen kann ein anderer Vault offen sein.
        if (!now || session.info()?.root !== info.root) return;
        await undo(now);
        await refresh(now);
      });

    const control: ProfileControl = {
      current: currentProfile().id,
      stored: () => storedProfiles(config),
      onChange: (listener) =>
        config.onPluginOptions((id) => {
          if (id === 'profile') listener();
        }),
      choose: (id) =>
        attempt(async () => {
          await saveVaultProfile(config, id);
          await refresh(config);
        }),
      save: (profile, isNew, onSaved) =>
        attempt(async () => {
          const { saveOwnProfile } = await import('../session/own-profiles');
          await saveOwnProfile(config, profile, isNew);
          onSaved();
          await refresh(config);
        }),
      remove: (id, name) =>
        attempt(async () => {
          const { removeOwnProfile } = await import('../session/own-profiles');
          const undo = await removeOwnProfile(config, id);
          await refresh(config);
          showNotice(document, t('profile.deleted', { name }), {
            duration: UNDO_DURATION_MS,
            action: { label: t('app.undo'), run: () => void undoRemoval(undo) },
          });
        }),
      offerDraft: (name, resume) => {
        draftNotice?.hide();
        draftNotice = showNotice(document, t('profile.discarded', { name }), {
          duration: UNDO_DURATION_MS,
          action: { label: t('profile.resume'), run: resume },
        });
      },
      show: () => workbench.settingsDialog?.open(PROFILE_TAB_ID),
    };
    disposables.add(workbench.settingTabs.add(profileSettingTab(document, control)));
  },
};
