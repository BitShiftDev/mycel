import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from '@angular/core';
import type { VaultFile } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { VaultSession } from '../session/vault-session';
import { footnoteList, nextReference, type FootnoteEntry } from './footnote-list';

/**
 * Inhalt der View „Fußnoten“ (Bauplan 5, P4: footnotes): Fußnoten der Notiz im aktiven Editor mit
 * Nummer, Text und Zahl der Verweise. Ein Klick springt zur Definition, der Zähler zum nächsten
 * Verweis. Verweise ohne Definition und Definitionen ohne Verweis zeigt die Liste eigens an,
 * weil sie in der Leseansicht still verschwinden.
 */
@Component({
  selector: 'my-footnotes-pane',
  templateUrl: './footnotes-pane.html',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'footnotes link-pane' },
})
export class FootnotesPane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);

  /** Teil von „Umfeld“: eigene Überschrift, ohne Hinweise für den leeren Zustand. */
  readonly embedded = input(false, { transform: booleanAttribute });

  protected readonly file = computed<VaultFile | null>(() => {
    this.session.editorVersion();
    return this.session.workbench()?.activeEditor.view?.file ?? null;
  });

  protected readonly list = computed(() => {
    this.session.editorVersion();
    const active = this.session.workbench()?.activeEditor;
    return footnoteList(active?.metadata() ?? null, active?.text() ?? '');
  });

  protected revealDefinition(entry: FootnoteEntry): void {
    this.session.workbench()?.activeEditor.reveal(entry.offset);
  }

  protected revealReference(references: readonly number[]): void {
    const active = this.session.workbench()?.activeEditor;
    const target = nextReference(references, active?.cursor() ?? null);
    if (active && target !== null) active.reveal(target);
  }

  protected referenceLabel(count: number): string {
    return t('links.goToReference', { count });
  }
}
