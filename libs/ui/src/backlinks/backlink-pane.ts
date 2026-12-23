import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
  ViewEncapsulation,
  type OnDestroy,
} from '@angular/core';
import type { HoverParent, VaultFile } from '@mycel/api-v2';
import { t, textComparer } from '@mycel/i18n';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { backlinkContext, type BacklinkMatch } from './backlink-matches';
import { BACKLINK_HOVER_SOURCE } from './backlink-ids';

/** Eine Quelle in der Liste, fertig zum Anzeigen. */
interface BacklinkItem {
  readonly path: string;
  readonly name: string;
  readonly folder: string;
  readonly matches: readonly BacklinkMatch[];
  readonly properties: readonly string[];
}

const compareNames = textComparer();

/**
 * Inhalt der View „Backlinks“ (Bauplan 5, P2): welche Notizen auf die aktive Notiz verweisen, mit
 * der Textstelle jedes Verweises. Klassen wie in der Theme-Doku (`search-result`,
 * `search-result-file-title`, `search-result-file-matched-text` …), damit Themes greifen.
 * Unverknüpfte Erwähnungen fehlen noch; sie lassen sich auf der Volltextsuche bauen.
 */
@Component({
  selector: 'my-backlink-pane',
  templateUrl: './backlink-pane.html',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'backlink-pane link-pane' },
})
export class BacklinkPane implements OnDestroy {
  protected readonly t = t;
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly hoverParent: HoverParent = { hoverPopover: null };

  /** Teil von „Umfeld“: eigene Überschrift, ohne Hinweise für den leeren Zustand. */
  readonly embedded = input(false, { transform: booleanAttribute });

  private readonly collapsed = signal<ReadonlySet<string>>(new Set());

  protected readonly activeFile = computed<VaultFile | null>(() => {
    this.session.treeVersion();
    const path = this.session.layout()?.activeFile;
    return (path && this.session.vault()?.getFile(path)) || null;
  });

  private readonly backlinks = computed(() => {
    this.session.metadataVersion();
    const file = this.activeFile();
    const index = this.session.metadataCache();
    return file && index ? index.getBacklinksForFile(file) : null;
  });

  private readonly items = resource({
    params: () => {
      const backlinks = this.backlinks();
      const vault = this.session.vault();
      return backlinks && vault ? { backlinks, vault } : undefined;
    },
    loader: async ({ params: { backlinks, vault } }) => {
      const items: BacklinkItem[] = [];
      for (const [path, references] of backlinks) {
        const file = vault.getFile(path);
        if (!file) continue;
        const context = backlinkContext(await vault.cachedRead(file), references);
        const slash = path.lastIndexOf('/');
        items.push({
          path,
          name: file.basename,
          folder: slash === -1 ? '' : path.slice(0, slash),
          ...context,
        });
      }
      return items.sort((a, b) => compareNames(a.name, b.name));
    },
  });

  protected readonly results = computed(() =>
    this.items.hasValue() && this.activeFile() ? this.items.value() : [],
  );
  protected readonly total = computed(() =>
    this.results().reduce((sum, item) => sum + item.matches.length + item.properties.length, 0),
  );

  ngOnDestroy(): void {
    this.hoverParent.hoverPopover?.hide();
  }

  protected isCollapsed(item: BacklinkItem): boolean {
    return this.collapsed().has(item.path);
  }

  protected toggle(item: BacklinkItem): void {
    this.collapsed.update((current) => {
      const next = new Set(current);
      if (!next.delete(item.path)) next.add(item.path);
      return next;
    });
  }

  protected openSource(item: BacklinkItem, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.followFile(item.path, event);
  }

  protected revealMatch(item: BacklinkItem, match: BacklinkMatch, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    void this.navigation.revealRange(item.path, match.from, match.to, event, { follow: true });
  }

  protected previewSource(item: BacklinkItem, event: MouseEvent): void {
    this.navigation.hover(event, BACKLINK_HOVER_SOURCE, this.hoverParent, item.path);
  }
}
