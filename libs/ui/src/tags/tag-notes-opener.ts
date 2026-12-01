import { inject, Service } from '@angular/core';
import { VaultSession } from '../session/vault-session';
import { TagNotesModal } from './tag-notes-modal';

/**
 * Öffnet den Dialog „Notizen mit #tag“ für den offenen Vault; aus der Tag-Übersicht und für
 * Klicks auf Tags in der Leseansicht.
 */
@Service()
export class TagNotesOpener {
  private readonly session = inject(VaultSession);

  open(tag: string): void {
    const workbench = this.session.workbench();
    const vault = this.session.vault();
    const metadataCache = this.session.metadataCache();
    const workspace = this.session.workspace();
    if (!workbench || !vault || !metadataCache || !workspace) return;
    const modal = new TagNotesModal(
      {
        workbench,
        vault,
        metadataCache,
        open: (file, mode) =>
          workspace
            .openFile(file.path, mode)
            .catch((error: unknown) => this.session.error.set(String(error))),
      },
      tag,
    );
    void modal.open();
  }
}
