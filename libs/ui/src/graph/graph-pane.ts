import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
  type OnDestroy,
} from '@angular/core';
import { showNotice, type HoverParent, type MascotPose } from '@mycel/api-v2';
import {
  DEFAULT_GRAPH_OPTIONS,
  DEFAULT_LOCAL_GRAPH_OPTIONS,
  forcesFromOptions,
  getAllTags,
  graphOptionsFromJson,
  localGraphOptionsFromJson,
  type GraphColorGroup,
  type GraphForces,
  type GraphOptions,
  type LocalGraphOptions,
  type MetadataCache,
  type Vault,
} from '@mycel/core';
import { buildGraph, EMPTY_GRAPH, localGraph, type GraphData } from '@mycel/core/graph';
import { Icon } from '../icons/icon';
import { LinkNavigation } from '../links/link-navigation';
import { MascotImage } from '../mascot/mascot-image';
import { GlobalSearch } from '../search/global-search';
import { VaultSession } from '../session/vault-session';
import { GraphCanvas } from './graph-canvas';
import { GRAPH_HOVER_SOURCE, GRAPH_ID, type GraphMode } from './graph-ids';
import {
  colorToHex,
  DISPLAY_SLIDERS,
  DISPLAY_TOGGLES,
  FILTER_TOGGLES,
  FORCE_SLIDERS,
  hexToRgb,
  LOCAL_DEPTH,
  LOCAL_TOGGLES,
  nextGroupColor,
  RESETTABLE_KEYS,
  type SectionKey,
  type SliderControl,
  type ToggleControl,
} from './graph-controls';
import { GRAPH_LAYOUT_FACTORY } from './graph-layout-factory';
import { readGraphPalette } from './graph-palette';
import { GraphQueries, type GraphQueryResult } from './graph-queries';
import { GRAPH_RENDERER_FACTORY } from './graph-renderer';
import type { GraphPalette } from './graph-scene';

/** Verzögerung, bevor Änderungen im Index den Graph neu aufbauen; fasst Tipp-Serien zusammen. */
const REBUILD_DELAY_MS = 300;
const SAVE_DELAY_MS = 400;

type Matches = ReadonlySet<string> | null | 'pending';

interface GraphInput {
  readonly vault: Vault | null;
  readonly metadataCache: MetadataCache | null;
  readonly version: number;
  readonly mode: GraphMode;
  readonly options: LocalGraphOptions;
  readonly matches: Matches;
  readonly center: string | null;
}

function sameStrings(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function sameForces(a: GraphForces, b: GraphForces): boolean {
  return (
    a.centerStrength === b.centerStrength &&
    a.repelStrength === b.repelStrength &&
    a.linkStrength === b.linkStrength &&
    a.linkDistance === b.linkDistance
  );
}

/** Graph aus Vault und Index, für den lokalen Graph um den Mittelpunkt. */
function computeGraph(input: GraphInput): GraphData {
  const { vault, metadataCache, options, center } = input;
  if (!vault || !metadataCache || input.matches === 'pending') return EMPTY_GRAPH;
  if (input.mode === 'local' && !center) return EMPTY_GRAPH;
  const data = buildGraph(
    {
      files: vault.files(),
      resolvedLinks: metadataCache.resolvedLinks,
      unresolvedLinks: metadataCache.unresolvedLinks,
      tagsOf: (path) => {
        const cache = metadataCache.getCache(path);
        return cache ? getAllTags(cache) : null;
      },
    },
    {
      showTags: options.showTags,
      showAttachments: options.showAttachments,
      hideUnresolved: options.hideUnresolved,
      // Im lokalen Graph zählt der Mittelpunkt auch ohne Links.
      showOrphans: input.mode === 'local' || options.showOrphans,
      matches: input.matches,
    },
  );
  return input.mode === 'local' && center ? localGraph(data, center, options) : data;
}

/**
 * Inhalt der Graph-Ansicht (Bauplan 5, P4: Graph), global als Tab und lokal in der Seitenleiste.
 * Gezeichnet wird mit PixiJS in ein Canvas, das Layout rechnet ein Worker (`GraphCanvas`).
 *
 * Bewusst anders als das Vorbild: Werkzeuge (Einpassen, Zoom, Neu anordnen, Steuerung) stehen
 * sichtbar am Rand statt hinter einem kleinen Zahnrad; die Kamera folgt dem wachsenden Layout,
 * bis man selbst verschiebt; neue Notizen erscheinen bei ihren Nachbarn statt das Bild neu zu
 * mischen; Suchfehler und leere Ergebnisse stehen in Klartext im Bild.
 */
@Component({
  selector: 'my-graph-pane',
  templateUrl: './graph-pane.html',
  imports: [Icon, MascotImage, NgTemplateOutlet],
  encapsulation: ViewEncapsulation.None,
  host: { class: 'graph-pane', '[class.is-controls-open]': 'controlsOpen()' },
})
export class GraphPane implements OnDestroy {
  private readonly session = inject(VaultSession);
  private readonly navigation = inject(LinkNavigation);
  private readonly globalSearch = inject(GlobalSearch);
  private readonly createRenderer = inject(GRAPH_RENDERER_FACTORY);
  private readonly createLayout = inject(GRAPH_LAYOUT_FACTORY, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly mode = input<GraphMode>('global');

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  /** Einstellungen des lokalen Graphen; die View speichert sie im Zustand ihres Tabs. */
  readonly localOptions = signal<LocalGraphOptions>(DEFAULT_LOCAL_GRAPH_OPTIONS);
  private readonly globalOptions = signal<GraphOptions>(DEFAULT_GRAPH_OPTIONS);
  private pendingSave: Record<string, unknown> = {};
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly options = computed<LocalGraphOptions>(() =>
    this.mode() === 'local'
      ? this.localOptions()
      : { ...DEFAULT_LOCAL_GRAPH_OPTIONS, ...this.globalOptions() },
  );
  protected readonly controlsOpen = signal(false);
  protected readonly running = signal(false);
  protected readonly renderError = signal<string | null>(null);
  protected readonly available = this.createLayout !== null;

  protected readonly filterToggles = FILTER_TOGGLES;
  protected readonly localToggles = LOCAL_TOGGLES;
  protected readonly localDepth = LOCAL_DEPTH;
  protected readonly displayToggles = DISPLAY_TOGGLES;
  protected readonly displaySliders = DISPLAY_SLIDERS;
  protected readonly forceSliders = FORCE_SLIDERS;
  protected readonly colorToHex = colorToHex;

  private readonly queries = new GraphQueries(() => {
    const search = this.session.search();
    return search ? (query) => search.search(query, { maxExcerpts: 0 }) : null;
  });
  private readonly sourceVersion = signal(0);
  private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly canvas = signal<GraphCanvas | null>(null);
  private readonly palette = signal<{ palette: GraphPalette; fontFamily: string } | null>(null);
  private readonly hoverParent: HoverParent = { hoverPopover: null };
  private readonly cleanup: (() => void)[] = [];

  /**
   * Pfad der Notiz im aktiven Inhalts-Tab. Ist der Graph selbst der aktive Tab, hat dieser keine
   * Notiz; dann gilt die zuletzt aktive, solange es sie gibt, damit der Fokusknoten sich auch im
   * Graph-Tab abhebt (Bauplan 9.1, Punkt 3, Befund 7).
   */
  private readonly activePath = computed(() => {
    this.session.treeVersion();
    const path = this.session.layout()?.activeFile ?? this.session.lastActiveFile();
    return (path && this.session.vault()?.getFile(path)?.path) || null;
  });

  private readonly filterQuery = computed(() => this.options().search.trim());
  private readonly groupQueries = computed(
    () => this.options().colorGroups.map((group) => group.query.trim()),
    { equal: sameStrings },
  );
  private readonly forces = computed(() => forcesFromOptions(this.options()), {
    equal: sameForces,
  });

  protected readonly filterResult = computed<GraphQueryResult | null>(() => {
    const query = this.filterQuery();
    return query ? (this.queries.results().get(query) ?? null) : null;
  });

  private readonly matches = computed<Matches>(() => {
    if (!this.filterQuery()) return null;
    const result = this.filterResult();
    if (!result) return 'pending';
    // Eine fehlerhafte Abfrage filtert nicht; der Fehler steht unter dem Suchfeld.
    return 'paths' in result ? result.paths : null;
  });

  /** Neu gebaut bei Änderungen; solange eine neue Suche läuft, bleibt der letzte Stand. */
  protected readonly graph = linkedSignal<GraphInput, GraphData>({
    source: () => ({
      vault: this.session.vault(),
      metadataCache: this.session.metadataCache(),
      version: this.sourceVersion(),
      mode: this.mode(),
      options: this.options(),
      matches: this.matches(),
      center: this.mode() === 'local' ? this.activePath() : null,
    }),
    computation: (input, previous) =>
      input.matches === 'pending' && previous ? previous.value : computeGraph(input),
  });

  protected readonly groupResults = computed(() =>
    this.options().colorGroups.map((group) => {
      const query = group.query.trim();
      return query ? (this.queries.results().get(query) ?? null) : null;
    }),
  );

  protected readonly emptyMessage = computed<string | null>(
    () => this.emptyState()?.message ?? null,
  );

  /**
   * Myko zum leeren Bild, nur im großen Graphen im Hauptbereich (`docs/maskottchen/README.md`);
   * der lokale Graph steht in der Seitenleiste, wo „keine Notiz“ oft gleichzeitig in mehreren
   * Ansichten stünde.
   */
  protected readonly emptyPose = computed<MascotPose | null>(() =>
    this.mode() === 'global' ? (this.emptyState()?.pose ?? null) : null,
  );
  protected readonly errorPose = computed<MascotPose | null>(() =>
    this.mode() === 'global' ? 'traurig' : null,
  );

  private readonly emptyState = computed<{
    readonly message: string;
    readonly pose: MascotPose | null;
  } | null>(() => {
    if (!this.session.vault()) return { message: 'Kein Vault geöffnet.', pose: null };
    if (this.mode() === 'local' && !this.activePath()) {
      return { message: 'Öffne eine Notiz, um ihre Verbindungen zu sehen.', pose: null };
    }
    if (this.graph().nodes.length > 0) return null;
    if (this.session.indexing()) return { message: 'Der Index wird aufgebaut …', pose: 'denkt' };
    if (this.filterQuery()) return { message: 'Keine Notiz passt zum Filter.', pose: 'staunt' };
    return this.mode() === 'local'
      ? { message: 'Die aktive Notiz passt nicht zum Filter.', pose: 'staunt' }
      : { message: 'Im Vault gibt es noch keine Notizen.', pose: 'schlaeft' };
  });

  protected readonly summary = computed(() => {
    const { nodes, links } = this.graph();
    const count = (n: number, one: string, many: string) =>
      `${n.toLocaleString('de')} ${n === 1 ? one : many}`;
    return `${count(nodes.length, 'Knoten', 'Knoten')} · ${count(links.length, 'Verbindung', 'Verbindungen')}`;
  });

  protected readonly canvasLabel = computed(
    () =>
      `${this.mode() === 'local' ? 'Lokaler Graph' : 'Graph'}: ${this.summary()}. ` +
      'Pfeiltasten verschieben, Plus und Minus zoomen, 0 passt ein, Eingabe öffnet die aktive Notiz.',
  );

  constructor() {
    this.followConfig();
    this.followIndex();
    effect(() => {
      const queries = [this.filterQuery(), ...this.groupQueries()];
      // Nach Änderungen im Index neu suchen; die Ergebnisse könnten sich geändert haben.
      this.sourceVersion();
      untracked(() => this.queries.update(queries, true));
    });
    effect(() =>
      this.canvas()?.setGraph(
        this.graph(),
        untracked(() => this.forces()),
      ),
    );
    effect(() => this.canvas()?.setForces(this.forces()));
    effect(() => this.pushStyle());
    // Neuer Mittelpunkt im lokalen Graph: wieder alles einpassen.
    effect(() => {
      this.activePath();
      if (this.mode() === 'local') untracked(() => this.canvas()?.fit());
    });
    afterNextRender(() => this.startCanvas());
  }

  ngOnDestroy(): void {
    this.flushSave();
    this.queries.dispose();
    if (this.rebuildTimer) clearTimeout(this.rebuildTimer);
    this.hoverParent.hoverPopover?.hide();
    for (const stop of this.cleanup.splice(0)) stop();
  }

  /** Übernimmt gespeicherte Einstellungen des lokalen Graphen, etwa aus dem Layout. */
  setLocalOptions(json: Record<string, unknown>): void {
    this.localOptions.set(localGraphOptionsFromJson(json));
  }

  protected fit(): void {
    this.canvas()?.fit();
  }

  protected zoom(factor: number): void {
    this.canvas()?.zoom(factor);
  }

  protected reheat(): void {
    this.canvas()?.reheat();
  }

  protected toggleControls(): void {
    this.controlsOpen.update((open) => !open);
  }

  protected toggleSection(key: SectionKey): void {
    this.updateOptions({ [key]: !this.options()[key] });
  }

  protected toggleOption(control: ToggleControl): void {
    this.updateOptions({ [control.key]: !this.options()[control.key] });
  }

  protected setSlider(control: SliderControl, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) this.updateOptions({ [control.key]: value });
  }

  protected setSearch(event: Event): void {
    this.updateOptions({ search: (event.target as HTMLInputElement).value });
  }

  protected clearSearch(): void {
    this.updateOptions({ search: '' });
  }

  protected addGroup(): void {
    const groups = this.options().colorGroups;
    const query = this.filterQuery();
    this.updateOptions({
      colorGroups: [...groups, { query, color: nextGroupColor(groups.length) }],
      'collapse-color-groups': false,
    });
  }

  protected setGroupQuery(index: number, event: Event): void {
    const query = (event.target as HTMLInputElement).value;
    this.updateGroup(index, (group) => ({ ...group, query }));
  }

  protected setGroupColor(index: number, event: Event): void {
    const rgb = hexToRgb((event.target as HTMLInputElement).value);
    if (rgb !== null)
      this.updateGroup(index, (group) => ({ ...group, color: { ...group.color, rgb } }));
  }

  protected moveGroup(index: number, offset: -1 | 1): void {
    const groups = [...this.options().colorGroups];
    const target = index + offset;
    const [group] = groups.splice(index, 1);
    if (!group || target < 0 || target > groups.length) return;
    groups.splice(target, 0, group);
    this.updateOptions({ colorGroups: groups });
  }

  /** Entfernt sofort und bietet Rückgängig an (Leitlinie „Rückgängig statt Rückfrage“). */
  protected removeGroup(index: number): void {
    const before = this.options().colorGroups;
    this.updateOptions({ colorGroups: before.filter((_group, i) => i !== index) });
    this.notify('Farbgruppe entfernt.', () => this.updateOptions({ colorGroups: before }));
  }

  protected resetDisplay(): void {
    const before = this.options();
    const defaults: Record<string, unknown> = {};
    for (const key of RESETTABLE_KEYS) defaults[key] = DEFAULT_LOCAL_GRAPH_OPTIONS[key];
    this.updateOptions(defaults);
    const undo: Record<string, unknown> = {};
    for (const key of RESETTABLE_KEYS) undo[key] = before[key];
    this.notify('Darstellung und Kräfte zurückgesetzt.', () => this.updateOptions(undo));
  }

  protected groupMatchLabel(result: GraphQueryResult | null): string {
    if (!result) return '';
    if ('error' in result) return result.error;
    const count = result.paths.size;
    return count === 1 ? '1 Notiz' : `${count.toLocaleString('de')} Notizen`;
  }

  private updateGroup(index: number, change: (group: GraphColorGroup) => GraphColorGroup): void {
    this.updateOptions({
      colorGroups: this.options().colorGroups.map((group, i) =>
        i === index ? change(group) : group,
      ),
    });
  }

  /** Wirkt sofort; der globale Graph speichert gesammelt nach kurzer Ruhe in `graph.json`. */
  private updateOptions(patch: Record<string, unknown>): void {
    if (this.mode() === 'local') {
      this.localOptions.update((options) =>
        localGraphOptionsFromJson({ ...options, ...patch } as Record<string, unknown>),
      );
      return;
    }
    this.globalOptions.update((options) =>
      graphOptionsFromJson({ ...options, ...patch } as Record<string, unknown>),
    );
    this.pendingSave = { ...this.pendingSave, ...patch };
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSave(), SAVE_DELAY_MS);
  }

  private flushSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const patch = this.pendingSave;
    this.pendingSave = {};
    const config = this.session.workbench()?.config;
    if (!config || Object.keys(patch).length === 0) return;
    void config
      .updatePluginOptions(GRAPH_ID, patch)
      .catch((error: unknown) =>
        this.report('Graph-Einstellungen ließen sich nicht speichern', error),
      );
  }

  /** Einstellungen aus `graph.json`; noch nicht gespeicherte Änderungen bleiben obenauf. */
  private followConfig(): void {
    effect((onCleanup) => {
      const config = this.session.workbench()?.config;
      if (!config) return;
      const read = () =>
        this.globalOptions.set(
          graphOptionsFromJson({ ...config.pluginOptions(GRAPH_ID), ...this.pendingSave }),
        );
      untracked(read);
      onCleanup(
        config.onPluginOptions((id) => {
          if (id === GRAPH_ID) read();
        }),
      );
    });
  }

  /** Index und Dateibaum ändern sich oft am Stück; neu gebaut wird nach kurzer Ruhe. */
  private followIndex(): void {
    effect(() => {
      this.session.metadataVersion();
      this.session.treeVersion();
      untracked(() => {
        if (this.rebuildTimer) return;
        this.rebuildTimer = setTimeout(() => {
          this.rebuildTimer = null;
          this.sourceVersion.update((version) => version + 1);
        }, REBUILD_DELAY_MS);
      });
    });
  }

  private startCanvas(): void {
    const createLayout = this.createLayout;
    if (!createLayout) return;
    const canvasEl = this.canvasRef().nativeElement;
    const view = canvasEl.ownerDocument.defaultView;
    const reducedMotion = view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const canvas = new GraphCanvas({
      canvas: canvasEl,
      createRenderer: this.createRenderer,
      createLayout,
      animate: !reducedMotion,
      onActivate: (index, data, event) => this.activate(data, index, event),
      onHover: (index, data, event) => this.hover(data, index, event),
      onRunning: (running) => this.running.set(running),
      onError: (error) =>
        this.renderError.set(
          `Der Graph lässt sich nicht zeichnen (${error instanceof Error ? error.message : String(error)}). ` +
            'Prüfe, ob die Hardwarebeschleunigung in Electron aktiv ist, und öffne die Ansicht neu.',
        ),
    });
    this.readPalette();
    this.canvas.set(canvas);

    const container = canvasEl.parentElement ?? canvasEl;
    const Observer = view?.ResizeObserver;
    const observer = Observer
      ? new Observer(([entry]) => {
          if (entry) canvas.resize(entry.contentRect.width, entry.contentRect.height);
        })
      : null;
    observer?.observe(container);
    // Ohne ResizeObserver (Testumgebung) zählt die Größe beim Öffnen.
    if (!observer) canvas.resize(container.clientWidth, container.clientHeight);
    const stopCss = this.session.workbench()?.appearance.onCssChange(() => this.readPalette());
    this.cleanup.push(() => {
      observer?.disconnect();
      stopCss?.dispose();
      canvas.destroy();
    });
  }

  private readPalette(): void {
    const host = this.host.nativeElement;
    const view = host.ownerDocument.defaultView;
    this.palette.set({
      palette: readGraphPalette(host),
      fontFamily: view?.getComputedStyle(host).fontFamily || 'sans-serif',
    });
  }

  private pushStyle(): void {
    const canvas = this.canvas();
    const colors = this.palette();
    if (!canvas || !colors) return;
    const options = this.options();
    canvas.setStyle({
      palette: colors.palette,
      fontFamily: colors.fontFamily,
      display: {
        showArrow: options.showArrow,
        textFadeMultiplier: options.textFadeMultiplier,
        nodeSizeMultiplier: options.nodeSizeMultiplier,
        lineSizeMultiplier: options.lineSizeMultiplier,
      },
      groupMatches: this.groupResults().map((result) =>
        result && 'paths' in result ? result.paths : null,
      ),
      groupColors: options.colorGroups.map((group) => group.color),
      focusedId: this.activePath(),
    });
  }

  private activate(data: GraphData, index: number, event: MouseEvent | KeyboardEvent): void {
    const node = data.nodes[index];
    if (!node) return;
    this.hoverParent.hoverPopover?.hide();
    switch (node.kind) {
      case 'note':
      case 'attachment':
        this.navigation.followFile(node.target, event);
        return;
      case 'unresolved':
        this.navigation.openLinktext(node.target, '', event);
        return;
      case 'tag':
        void this.globalSearch.open(`tag:${node.target}`);
        return;
    }
  }

  private hover(data: GraphData, index: number, event: PointerEvent): void {
    const node = data.nodes[index];
    if (!node || (node.kind !== 'note' && node.kind !== 'attachment')) return;
    // Ohne Element hängt die Vorschau an der Mausposition, also am Knoten.
    this.session.workbench()?.hoverLinks.trigger({
      event,
      source: GRAPH_HOVER_SOURCE,
      hoverParent: this.hoverParent,
      targetEl: null,
      linktext: node.target,
      sourcePath: '',
    });
  }

  private notify(message: string, undo: () => void): void {
    showNotice(this.host.nativeElement.ownerDocument, message, {
      action: { label: 'Rückgängig', run: undo },
    });
  }

  private report(context: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.session.error.set(`${context}: ${message}`);
  }
}
