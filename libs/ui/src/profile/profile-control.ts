import { PROFILE_TAB_ID, showNotice, type NoticeHandle, type ProfileControl } from '@mycel/api-v2';
import { profileFromFile, profileToFile, type VaultConfig } from '@mycel/core';
import { currentProfile, t, type TranslateProfileEditor } from '@mycel/i18n';
import type { CorePluginContext } from '../session/core-plugin';
import { removeOwnProfile, saveOwnProfile } from '../session/own-profiles';
import { profileEntries, saveVaultProfile, storedProfiles } from '../session/vault-profile';
import { VaultSession } from '../session/vault-session';
import { showError } from '../workspace/offer-undo';

/** So lange wie bei gelöschten Dateien (`offerUndo`). */
const UNDO_DURATION_MS = 12_000;

/**
 * Was der Tab „Profil“ mit dem offenen Vault und den Vorlagen auf diesem Gerät tun kann. Ändert sich
 * dabei das geltende Profil, lädt der Vault neu, damit überall die neuen Begriffe stehen; Workbench
 * und Konfiguration sind danach andere. Lädt erst mit dem Tab.
 */
export function profileControl(
  { info, workbench, disposables, injector }: CorePluginContext,
  texts: TranslateProfileEditor,
): ProfileControl {
  const { document, config } = workbench;
  const session = injector.get(VaultSession);
  const { device } = session;
  const listeners = new Set<() => void>();
  let draftNotice: NoticeHandle | null = null;
  // Ein Entwurf gehört zu diesem Vault und seinem Dialog.
  disposables.add(() => draftNotice?.hide());

  const attempt = async (
    action: () => Promise<void>,
    failure = texts('profileEditor.saveFailed'),
  ) => {
    try {
      await action();
    } catch (error) {
      showError(document, failure, error);
    }
  };
  /** Lädt den Vault neu, falls jetzt ein anderes Profil gilt als das, mit dem er offen ist. */
  const refresh = async (now: VaultConfig) => {
    const { current } = session.profilesOf(now);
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

  /** Sichert oder löscht eine Vorlage auf diesem Gerät und bietet an, das zurückzunehmen. */
  const saveTemplate = (id: string, entry: unknown, message: string) =>
    attempt(async () => {
      const undo = device.save(id, entry);
      const changed = () => listeners.forEach((listener) => listener());
      changed();
      showNotice(document, message, {
        duration: UNDO_DURATION_MS,
        action: {
          label: t('app.undo'),
          run: () => {
            undo();
            changed();
          },
        },
      });
    });

  /** Der Eintrag eines Profils in der Datei; ein Sync kann es eben gelöscht haben. */
  const entryOf = (id: string) => profileEntries(config).find(([key]) => key === id)?.[1];

  return {
    current: currentProfile().id,
    stored: () => storedProfiles(config),
    templates: () => device.saved(),
    entry: entryOf,
    templateEntry: (id) => device.entries()[id],
    onChange: (listener) => {
      listeners.add(listener);
      const unsubscribe = config.onPluginOptions((id) => {
        if (id === 'profile') listener();
      });
      return () => {
        listeners.delete(listener);
        unsubscribe();
      };
    },
    choose: (id) =>
      attempt(async () => {
        await saveVaultProfile(config, id);
        await refresh(config);
      }),
    save: (profile, isNew, onSaved, source) =>
      attempt(async () => {
        await saveOwnProfile(config, profile, isNew, source);
        onSaved();
        await refresh(config);
      }),
    remove: (id, name) =>
      attempt(async () => {
        const undo = await removeOwnProfile(config, id, id === currentProfile().id);
        await refresh(config);
        showNotice(document, texts('profileEditor.deleted', { name }), {
          duration: UNDO_DURATION_MS,
          action: { label: t('app.undo'), run: () => void undoRemoval(undo) },
        });
      }),
    saveTemplate: (id, name) => {
      const entry = entryOf(id);
      if (entry === undefined) return Promise.resolve();
      return saveTemplate(id, entry, texts('profileEditor.templateSaved', { name }));
    },
    removeTemplate: (id, name) =>
      saveTemplate(id, undefined, texts('profileEditor.templateDeleted', { name })),
    exportFile: (id, name) => {
      const entry = entryOf(id);
      if (entry === undefined) return;
      const linkEl = document.createElement('a');
      linkEl.href = `data:application/json;charset=utf-8,${encodeURIComponent(profileToFile(entry))}`;
      // Zeichen, die in Dateinamen nicht gehen, ersetzt Chromium.
      linkEl.download = `${texts('profileEditor.fileName', { name })}.json`;
      linkEl.click();
    },
    importFile: (onRead) => {
      const inputEl = document.createElement('input');
      inputEl.type = 'file';
      inputEl.accept = '.json';
      inputEl.addEventListener('change', () => {
        const file = inputEl.files?.[0];
        if (!file) return;
        void attempt(async () => {
          const imported = profileFromFile(await file.text());
          if (imported) onRead(imported);
          else showNotice(document, texts('profileEditor.importUnknown', { file: file.name }));
        }, texts('profileEditor.importFailed'));
      });
      inputEl.click();
    },
    offerDraft: (name, resume) => {
      draftNotice?.hide();
      draftNotice = showNotice(document, texts('profileEditor.discarded', { name }), {
        duration: UNDO_DURATION_MS,
        action: { label: texts('profileEditor.resume'), run: resume },
      });
    },
    show: () => workbench.settingsDialog?.open(PROFILE_TAB_ID),
  };
}
