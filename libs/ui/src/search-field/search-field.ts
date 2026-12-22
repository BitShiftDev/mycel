import { inject, Injector, Service } from '@angular/core';
import { describeError } from '@mycel/core';
import { VaultSession } from '../session/vault-session';
import type { SearchFilter } from './search-field-items';

type ModalModule = typeof import('./search-field-modal');

/**
 * Das gemeinsame Suchfeld der neuen Oberfläche für Dateien, Ordner, Befehle und Text. Der Dialog
 * kommt erst nach dem Start dazu, damit das Startbundle klein bleibt.
 */
@Service()
export class SearchField {
  private readonly injector = inject(Injector);
  private readonly session = inject(VaultSession);
  private modal: ModalModule | null = null;

  /** Lädt den Dialog vor, damit das erste Öffnen keine Eingabe verpasst. */
  async preload(): Promise<ModalModule> {
    this.modal ??= await import('./search-field-modal');
    return this.modal;
  }

  /** Öffnet das Suchfeld; `filter` stellt nur vor und lässt sich dort ändern. */
  open(filter: SearchFilter = 'all'): void {
    if (this.modal) this.show(this.modal, filter);
    else {
      this.preload().then(
        (modal) => this.show(modal, filter),
        (error: unknown) => this.session.error.set(describeError(error)),
      );
    }
  }

  private show({ createSearchFieldModal }: ModalModule, filter: SearchFilter): void {
    void createSearchFieldModal(this.injector, filter)?.open();
  }
}
