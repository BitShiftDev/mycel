import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
  type OnDestroy,
} from '@angular/core';
import type { HoverParent } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { LinkNavigation } from '../links/link-navigation';
import { VaultSession } from '../session/vault-session';
import { MAP_HOVER_SOURCE, OPEN_MAP_COMMAND } from './map-ids';
import { bentPath, breakable, layoutMiniMap } from './map-layout';
import { MapRelations } from './map-relations';

/** Mehr Namen passen nicht nebeneinander; die übrigen zeigt die große Karte. */
const MAX_AROUND = 6;
const HEIGHT = 190;
/** Ein längeres Wort passt nicht in die Breite; es wird gekürzt statt mitten im Wort umbrochen. */
const LONGEST_WORD = 13;
/** Schlüssel in `localStorage`; die Ansicht gehört zum Gerät, nicht zum Vault. */
export const MINI_MAP_CLOSED_KEY = 'mycel.miniMapClosed';

/**
 * Kleine Karte oben im Umfeld: womit die offene Datei verbunden ist. Ein Klick folgt der Verbindung
 * wie einem Link. Ohne Verbindungen fehlt der ganze Abschnitt.
 */
@Component({
  selector: 'my-mini-map',
  template: `
    @if (total() > 0) {
      <div class="link-pane-header">
        <button
          type="button"
          class="mycel-mini-map-toggle"
          [attr.aria-expanded]="isOpen()"
          (click)="toggle()"
        >
          {{ t('map.connectedTo') }}
        </button>
        <span class="tree-item-flair">{{ total() }}</span>
        <button type="button" class="mycel-mini-map-open" (click)="openMap()">
          {{ t('commands.openMap') }}
        </button>
      </div>
      @if (isOpen()) {
        <div class="mycel-mini-map" #stage [style.height.px]="height">
          @if (width() > 0) {
            <svg aria-hidden="true" [attr.width]="width()" [attr.height]="height">
              @for (thread of threads(); track thread.key) {
                <path [class.mod-lesson]="thread.isLesson" [attr.d]="thread.path" />
              }
            </svg>
            @for (item of nodes(); track item.path) {
              <button
                type="button"
                class="mycel-mini-map-node"
                [class.mod-center]="item.isCenter"
                [class.mod-long-word]="item.hasLongWord"
                [attr.title]="item.path"
                [style.left.px]="item.x"
                [style.top.px]="item.y"
                [style.max-width.px]="item.labelWidth"
                (click)="open(item, $event)"
                (auxclick)="open(item, $event)"
                (mouseover)="hover(item.path, $event)"
              >
                <i aria-hidden="true"></i><span>{{ item.name }}</span>
              </button>
            }
          }
        </div>
        @if (total() > nodes().length - 1) {
          <button type="button" class="mycel-mini-map-more" (click)="openMap()">
            {{ t('map.moreOnMap', { count: total() - nodes().length + 1 }) }}
          </button>
        }
      }
    }
  `,
  styleUrl: './mini-map.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'link-pane' },
})
export class MiniMap implements OnDestroy {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly source = inject(MapRelations);
  private readonly storage = inject(DOCUMENT).defaultView?.localStorage ?? null;
  private readonly hoverParent: HoverParent = { hoverPopover: null };
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  protected readonly t = t;
  protected readonly height = HEIGHT;
  protected readonly width = signal(0);
  protected readonly isOpen = signal(this.storage?.getItem(MINI_MAP_CLOSED_KEY) !== 'true');

  private readonly center = computed(() => this.source.activePath());
  protected readonly total = computed(
    () => this.source.relations().get(this.center() ?? '')?.size ?? 0,
  );

  private readonly layout = computed(() => {
    const center = this.center();
    const { nodes } = center
      ? this.source.around(center, (_path, level) => (level === 0 ? MAX_AROUND : 0))
      : { nodes: [] };
    return layoutMiniMap(nodes, { width: this.width(), height: HEIGHT });
  });
  protected readonly nodes = computed(() =>
    this.layout().nodes.map(({ node, x, y, side, labelWidth }) => {
      const { name } = this.source.label(node.path);
      return {
        path: node.path,
        name: breakable(name),
        hasLongWord: name.split(/[\s_-]+/u).some((word) => word.length > LONGEST_WORD),
        isCenter: side === 'center',
        x,
        y,
        labelWidth,
      };
    }),
  );
  protected readonly threads = computed(() => {
    const [center, ...around] = this.layout().nodes;
    if (!center) return [];
    return around.map((item, index) => ({
      key: item.node.path,
      isLesson: item.node.kind === 'lesson',
      path: bentPath(center, item, index % 2 === 0 ? 0.13 : -0.13),
    }));
  });

  constructor() {
    let observer: ResizeObserver | null = null;
    afterRenderEffect(() => {
      const element = this.stage()?.nativeElement;
      observer?.disconnect();
      if (!element) return;
      this.width.set(element.clientWidth);
      const Observer = element.ownerDocument.defaultView?.ResizeObserver;
      if (!Observer) return;
      observer = new Observer(() => this.width.set(element.clientWidth));
      observer.observe(element);
    });
    inject(DestroyRef).onDestroy(() => observer?.disconnect());
  }

  ngOnDestroy(): void {
    this.hoverParent.hoverPopover?.hide();
  }

  protected toggle(): void {
    this.isOpen.update((open) => !open);
    this.storage?.setItem(MINI_MAP_CLOSED_KEY, String(!this.isOpen()));
  }

  protected openMap(): void {
    this.session.workbench()?.commands.execute(OPEN_MAP_COMMAND);
  }

  protected open(item: { path: string; isCenter: boolean }, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    if (item.isCenter && event.type === 'click') this.openMap();
    else this.navigation.followFile(item.path, event);
  }

  protected hover(path: string, event: MouseEvent): void {
    if (path !== this.center()) {
      this.navigation.hover(event, MAP_HOVER_SOURCE, this.hoverParent, path);
    }
  }
}
