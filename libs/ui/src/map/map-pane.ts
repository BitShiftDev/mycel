import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  viewChild,
  ViewEncapsulation,
  type OnDestroy,
} from '@angular/core';
import { Keymap, type HoverParent } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import { Icon } from '../icons/icon';
import { LinkNavigation } from '../links/link-navigation';
import { MascotImage } from '../mascot/mascot-image';
import { VaultSession } from '../session/vault-session';
import type { MapNode } from './map-content';
import { MAP_HOVER_SOURCE } from './map-ids';
import {
  bentPath,
  breakable,
  CENTER_WIDTH,
  layoutMap,
  ROOMY_ROW,
  threadPath,
  type MapSize,
  type PlacedNode,
} from './map-layout';
import { MapRelations, type MapLabel } from './map-relations';

/** So viele Verbindungen zeigt die Mitte, der Rest kommt mit „+12“. */
const CENTER_LIMIT = 24;
/** So viele zeigt jeder Knoten bei „Einen Schritt weiter“. */
const BRANCH_LIMIT = 5;
/** So viele kommen mit einem Klick auf „+12“ dazu. */
const EXPAND_STEP = 12;

export type MapDepth = 1 | 2;

interface MapThread {
  readonly key: string;
  readonly path: string;
  readonly className: string;
}

interface ShownNode extends PlacedNode {
  readonly label: MapLabel;
  readonly hint: string;
}

/**
 * Inhalt der Karte: die aktuelle Notiz in der Mitte, darum, was mit ihr verbunden ist. Ein Klick
 * rückt einen Knoten in die Mitte, „+3“ klappt seine übrigen Verbindungen aus. Alles ist normales
 * DOM statt eines Canvas: Namen bleiben lesbar, und die Karte lässt sich mit der Tastatur bedienen.
 */
@Component({
  selector: 'my-map-pane',
  imports: [Icon, MascotImage],
  templateUrl: './map-pane.html',
  styleUrl: './map-pane.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'mycel-map' },
})
export class MapPane implements OnDestroy {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly source = inject(MapRelations);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hoverParent: HoverParent = { hoverPopover: null };
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');

  private readonly size = signal<MapSize>({ width: 0, height: 0 });
  /** Was der Nutzer je Knoten zusätzlich ausgeklappt hat; beginnt mit jeder Mitte neu. */
  private readonly expanded = signal<ReadonlyMap<string, number>>(new Map());
  /** Frühere Mitten, zu denen „Zurück“ führt. */
  protected readonly trail = linkedSignal<string | null, readonly string[]>({
    source: () => this.source.activePath(),
    computation: () => [],
  });
  protected readonly t = t;
  protected readonly breakable = breakable;
  protected readonly depth = signal<MapDepth>(1);
  protected readonly hovered = signal<string | null>(null);

  /**
   * Die Datei in der Mitte. Wechselt der Nutzer die Notiz, folgt die Karte; dazwischen kann er sich
   * auf ihr weiterbewegen.
   */
  private readonly chosen = linkedSignal<string | null, string | null>({
    source: () => this.source.activePath(),
    computation: (active, previous) => active ?? previous?.value ?? null,
  });
  readonly center = computed(() => {
    this.session.treeVersion();
    const path = this.chosen();
    // Gelöscht oder umbenannt, während sie in der Mitte stand: zurück zur aktuellen Notiz.
    return (path && this.session.vault()?.getFile(path)?.path) || this.source.activePath();
  });

  private readonly data = computed(() => {
    const center = this.center();
    if (!center) return null;
    const expanded = this.expanded();
    const perBranch = this.depth() === 2 ? BRANCH_LIMIT : 0;
    return this.source.around(center, (path, level) => {
      const initial = level === 0 ? CENTER_LIMIT : level === 1 ? perBranch : 0;
      return initial + (expanded.get(path) ?? 0);
    });
  });

  protected readonly layout = computed(() => layoutMap(this.data()?.nodes ?? [], this.size()));

  protected readonly nodes = computed<readonly ShownNode[]>(() =>
    this.layout().nodes.map((placed) => ({
      ...placed,
      label: this.source.label(placed.node.path),
      hint: hintFor(placed.node),
    })),
  );

  /** Genug Platz zwischen den Zeilen, lange Namen dürfen umbrechen. */
  protected readonly isRoomy = computed(() => this.layout().row >= ROOMY_ROW);

  protected readonly title = computed(() => {
    const center = this.center();
    return center ? this.source.label(center).name : t('views.map');
  });

  protected readonly summary = computed(() => {
    const data = this.data();
    if (!data) return '';
    const center = data.nodes[0];
    const direct = this.source.relations().get(center?.path ?? '')?.size ?? 0;
    if (direct === 0) return '';
    return t('map.connectedWith', { count: direct });
  });
  /** Erst wenn der Index steht, heißt „keine Verbindungen“ wirklich keine. */
  protected readonly isLonely = computed(
    () => this.data()?.nodes.length === 1 && !this.session.indexing(),
  );

  protected readonly threads = computed<readonly MapThread[]>(() => {
    const placed = new Map(this.layout().nodes.map((item) => [item.node.path, item]));
    return [...placed.values()].flatMap(({ node, x, y }) => {
      const from = node.parent === null ? undefined : placed.get(node.parent);
      if (!from) return [];
      const classes = ['mycel-map-thread'];
      if (node.level > 1) classes.push('mod-far');
      if (node.kind === 'lesson') classes.push('mod-lesson');
      const start =
        from.side === 'center'
          ? { x: from.x + (Math.sign(x - from.x) * CENTER_WIDTH) / 2, y: from.y }
          : from;
      return [{ key: node.path, path: threadPath(start, { x, y }), className: classes.join(' ') }];
    });
  });

  /**
   * Verbindungen zwischen den Nachbarn erscheinen nur für den Knoten unter dem Zeiger. Bei einer
   * Übersichtsseite hängt fast alles mit allem zusammen, dauerhaft gezeichnet wäre das ein Knäuel.
   */
  protected readonly crossings = computed<readonly MapThread[]>(() => {
    const path = this.hovered();
    if (!path) return [];
    const placed = new Map(this.layout().nodes.map((item) => [item.node.path, item]));
    return (this.data()?.crossings ?? []).flatMap(({ from, to }) => {
      const a = placed.get(from);
      const b = placed.get(to);
      if ((from !== path && to !== path) || !a || !b) return [];
      return [
        { key: `${from}|${to}`, path: bentPath(a, b, 0.12), className: 'mycel-map-crossing' },
      ];
    });
  });

  constructor() {
    afterNextRender(() => {
      const element = this.stage().nativeElement;
      const measure = () => {
        this.size.set({ width: element.clientWidth, height: element.clientHeight });
        this.showCenter();
      };
      measure();
      const Observer = element.ownerDocument.defaultView?.ResizeObserver;
      if (!Observer) return;
      const observer = new Observer(measure);
      observer.observe(element);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  ngOnDestroy(): void {
    this.hoverParent.hoverPopover?.hide();
  }

  /** Rückt eine Datei in die Mitte und beginnt dort neu. */
  startAt(path: string): void {
    this.chosen.set(path);
    this.trail.set([]);
    this.expanded.set(new Map());
    this.showCenter();
  }

  protected setDepth(depth: MapDepth): void {
    this.depth.set(depth);
    this.expanded.set(new Map());
    this.showCenter();
  }

  /** Klick auf einen Knoten: in die Mitte, die Mitte selbst öffnet. Mit Strg öffnet jeder. */
  protected choose(node: MapNode, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    if (node.parent === null || Keymap.isModEvent(event) !== false) {
      this.open(node.path, event);
      return;
    }
    this.hoverParent.hoverPopover?.hide();
    const center = this.center();
    if (center) this.trail.update((trail) => [...trail, center]);
    this.moveTo(node.path);
  }

  protected goBack(): void {
    const trail = this.trail();
    const previous = trail.at(-1);
    if (!previous) return;
    this.trail.set(trail.slice(0, -1));
    this.moveTo(previous);
  }

  protected open(path: string, event: MouseEvent): void {
    if (event.type === 'auxclick' && event.button !== 1) return;
    this.navigation.followFile(path, event);
  }

  protected expand(node: MapNode): void {
    this.expanded.update((expanded) =>
      new Map(expanded).set(node.path, (expanded.get(node.path) ?? 0) + EXPAND_STEP),
    );
  }

  protected hover(node: MapNode, event: MouseEvent): void {
    this.hovered.set(node.path);
    this.navigation.hover(event, MAP_HOVER_SOURCE, this.hoverParent, node.path);
  }

  private moveTo(path: string): void {
    this.hovered.set(null);
    this.expanded.set(new Map());
    this.chosen.set(path);
    this.showCenter();
  }

  /** Ist die Karte größer als die Ansicht, beginnt sie mit der Mitte. */
  private showCenter(): void {
    afterNextRender(
      () => {
        const element = this.stage().nativeElement;
        const center = this.layout().nodes[0]?.x ?? 0;
        element.scrollLeft = center - element.clientWidth / 2;
        element.scrollTop = (element.scrollHeight - element.clientHeight) / 2;
      },
      { injector: this.injector },
    );
  }
}

function hintFor(node: MapNode): string {
  if (node.parent === null) return t('map.openHint');
  return node.kind === 'lesson' ? t('map.lessonHint') : t('map.centerHint');
}
