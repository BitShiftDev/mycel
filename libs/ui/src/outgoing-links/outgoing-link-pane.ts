import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
  type OnDestroy,
} from '@angular/core';
import type { HoverParent, OutgoingLink, VaultFile } from '@mycel/api-v2';
import { t, textComparer } from '@mycel/i18n';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { OUTGOING_LINK_HOVER_SOURCE } from './outgoing-link-ids';

/** Ein Ziel in der Liste, fertig zum Anzeigen. */
interface OutgoingItem {
  readonly key: string;
  readonly name: string;
  readonly folder: string;
  readonly link: OutgoingLink;
}

const compareNames = textComparer();

function toItem(link: OutgoingLink): OutgoingItem {
  const target = link.target;
  if (!target) return { key: `missing:${link.linkpath}`, name: link.linkpath, folder: '', link };
  const slash = target.path.lastIndexOf('/');
  return {
    key: `file:${target.path}`,
    name: target.extension === 'md' ? target.basename : target.name,
    folder: slash === -1 ? '' : target.path.slice(0, slash),
    link,
  };
}

/**
 * Inhalt der View „Ausgehende Links“ (Bauplan 5, P2): worauf die aktive Notiz verweist, getrennt
 * nach vorhandenen und noch nicht angelegten Zielen. Ein Klick auf ein fehlendes Ziel legt die
 * Notiz an, wie ein Klick auf den Link in der Leseansicht.
 */
@Component({
  selector: 'my-outgoing-link-pane',
  imports: [NgTemplateOutlet],
  templateUrl: './outgoing-link-pane.html',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'outgoing-link-pane link-pane' },
})
export class OutgoingLinkPane implements OnDestroy {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly hoverParent: HoverParent = { hoverPopover: null };

  /** Teil von „Umfeld“: eigene Überschrift, ohne Hinweise für den leeren Zustand. */
  readonly embedded = input(false, { transform: booleanAttribute });

  protected readonly activeFile = computed<VaultFile | null>(() => {
    this.session.treeVersion();
    const path = this.session.layout()?.activeFile;
    return (path && this.session.vault()?.getFile(path)) || null;
  });

  private readonly links = computed(() => {
    this.session.metadataVersion();
    const file = this.activeFile();
    const index = this.session.metadataCache();
    const items = file && index ? index.getOutgoingLinks(file).map(toItem) : [];
    return items.sort((a, b) => compareNames(a.name, b.name));
  });

  protected readonly resolved = computed(() => this.links().filter((item) => item.link.target));
  protected readonly unresolved = computed(() => this.links().filter((item) => !item.link.target));

  ngOnDestroy(): void {
    this.hoverParent.hoverPopover?.hide();
  }

  protected openTarget(item: OutgoingItem, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const target = item.link.target;
    if (target) {
      this.navigation.followFile(target.path, event);
      return;
    }
    const source = this.activeFile();
    if (source) this.navigation.openLinktext(item.link.linkpath, source.path, event);
  }

  protected previewTarget(item: OutgoingItem, event: MouseEvent): void {
    const target = item.link.target;
    if (target) {
      this.navigation.hover(event, OUTGOING_LINK_HOVER_SOURCE, this.hoverParent, target.path);
    }
  }
}
