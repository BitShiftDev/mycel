import { showNotice, type Workspace } from '@mycel/api-v2';
import type { Unsubscribe, Vault } from '@mycel/core';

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
    showNotice(
      document,
      `„${file.basename}“ wurde außerhalb von Mycel gelöscht, während du darin geschrieben hast. ` +
        'Mycel hat die Notiz mit deinem Text wieder angelegt.',
      { duration: 0 },
    );
  });
  const stopConflicts = vault.onConflict(({ file, copy }) => {
    showNotice(
      document,
      `„${file.basename}“ wurde auch außerhalb von Mycel geändert, an derselben Stelle wie hier. ` +
        `Deine Fassung bleibt, die andere liegt daneben als „${copy.basename}“.`,
      {
        duration: 0,
        action: {
          label: 'Daneben öffnen',
          run: () => void workspace.openFileOrSystem(copy.path, 'split').catch(onError),
        },
      },
    );
  });
  return () => {
    stopRestored();
    stopConflicts();
  };
}
