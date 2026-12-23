import { showNotice, type Workspace } from '@mycel/api-v2';
import type { Unsubscribe, Vault } from '@mycel/core';
import { t } from '@mycel/i18n';
import { showConflicts } from '../sync/show-conflicts';

/**
 * Sagt Bescheid, wenn beim Speichern eine Konfliktkopie entstanden ist oder eine gelöschte Notiz
 * wieder da ist. Der Hinweis bleibt, bis man
 * ihn wegklickt: Wer gerade tippt, übersähe ihn sonst und wüsste nichts von der zweiten Fassung.
 */
export function conflictNotices(
  vault: Vault,
  workspace: Workspace,
  document: Document,
  onError: (error: unknown) => void,
): Unsubscribe {
  const stopRestored = vault.onRestore((file) => {
    showNotice(document, t('session.restored', { name: file.basename }), { duration: 0 });
  });
  const stopConflicts = vault.onConflict(({ file, copy }) => {
    showNotice(document, t('session.conflict', { name: file.basename, copy: copy.basename }), {
      duration: 0,
      action: {
        label: t('session.compare'),
        run: () => void showConflicts(workspace, copy.path).catch(onError),
      },
    });
  });
  return () => {
    stopRestored();
    stopConflicts();
  };
}
