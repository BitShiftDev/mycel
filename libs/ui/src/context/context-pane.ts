import { t } from '@mycel/i18n';
import { Component, computed, inject, ViewEncapsulation } from '@angular/core';
import { BacklinkPane } from '../backlinks/backlink-pane';
import { FootnotesPane } from '../footnotes/footnotes-pane';
import { OutgoingLinkPane } from '../outgoing-links/outgoing-link-pane';
import { OutlinePane } from '../outline/outline-pane';
import { MiniMap } from '../map/mini-map';
import { VaultSession } from '../session/vault-session';

/**
 * Inhalt der View „Umfeld“: alles zur offenen Datei in einer Spalte zum Durchscrollen, statt auf
 * vier Tabs verteilt. Zusammengesetzt aus den einzelnen Ansichten, damit sich Klicks, Vorschau und
 * Kontextmenüs überall gleich verhalten; Abschnitte ohne Inhalt fehlen.
 */
@Component({
  selector: 'my-context-pane',
  imports: [BacklinkPane, FootnotesPane, MiniMap, OutgoingLinkPane, OutlinePane],
  template: `
    @if (hasFile()) {
      <my-mini-map />
      <my-outline-pane embedded />
      <my-backlink-pane embedded />
      <my-outgoing-link-pane embedded />
      <my-footnotes-pane embedded />
    } @else {
      <p class="mycel-context-empty">
        {{ t('navigation.contextEmpty') }}
      </p>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-context' },
})
export class ContextPane {
  protected readonly t = t;
  private readonly session = inject(VaultSession);

  protected readonly hasFile = computed(() => {
    this.session.treeVersion();
    const path = this.session.layout()?.activeFile;
    return Boolean(path && this.session.vault()?.getFile(path));
  });
}
