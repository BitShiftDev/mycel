import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import type { RecentVault } from '@mycel/core';
import { Icon } from '../icons/icon';
import {
  describeRecentVault,
  MISSING_FOLDER_MESSAGE,
  pendingVault,
  type RecentVaultView,
} from './recent-vault-view';

/**
 * Die vier Argumente im Erststart (Bauplan 9.1, Punkt 8): was Mycel von anderen Notiz-Apps
 * unterscheidet, in einem Satz je Zeile. „Obsidian“ steht nur beschreibend da.
 */
const FACTS = [
  { icon: 'file-markdown', text: 'Reines Markdown, die Dateien bleiben deine' },
  { icon: 'puzzle', text: 'Kompatibel mit Obsidian-Plugins' },
  { icon: 'graph', text: 'Graph und Canvas eingebaut' },
  { icon: 'hard-drive', text: 'Läuft lokal, auch ohne Netz' },
] as const;

/** Posen von Myko auf der Startseite; jede ist eine Datei `mascot/myko-<pose>-animiert.svg`. */
type MascotMood = 'winkt' | 'ruhig' | 'denkt';

/**
 * Startseite ohne Vault: Einstiege zum Öffnen und Anlegen und die Liste „Zuletzt geöffnet“. Wer
 * schon Vaults hatte, sieht den zuletzt geöffneten als große Karte und die übrigen als Zeilen;
 * wer neu ist, bekommt die Einstiege mit einer Erklärung (Bauplan 9.1, Punkt 8).
 *
 * Reine Darstellung: Die Komponente öffnet nichts selbst, sondern meldet, was der Nutzer will.
 * Die Klassen `workspace-split mod-root` am Host halten Themes und Tests, die den Hauptbereich
 * kennen, bei der Stange; `mycel-welcome` macht die Fläche zur Ziehfläche des Fensters
 * (`window-chrome.css`). Weil dies nicht das DOM ist, das ein Plugin bekommt, darf Angular es
 * zeichnen (Bauplan 4.1, Regel 3).
 */
@Component({
  selector: 'my-welcome-screen',
  imports: [Icon],
  templateUrl: './welcome-screen.html',
  styleUrls: ['./welcome-screen.css', './welcome-recent.css'],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'workspace-split mod-vertical mod-root mycel-welcome',
    // Ein Ordner kann zwischendurch verschwinden oder zurückkehren; neu gelesen wird beim
    // Fokus, nicht im Takt (Bauplan 9.1, Punkt 8).
    '(window:focus)': 'refreshOnFocus()',
  },
})
export class WelcomeScreen {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  /** Die zuletzt geöffneten Vaults, neueste zuerst. */
  readonly recent = input.required<readonly RecentVault[]>();
  /** Ein Vault wird gerade geöffnet; die Knöpfe sind dann gesperrt. */
  readonly opening = input(false);
  /** Ordner des Vaults, der gerade aufgeht; seine Karte zeigt „Wird geöffnet …“. */
  readonly openingPath = input<string | null>(null);
  /**
   * Der letzte Vault geht beim Start noch auf. Die Seite zeigt dann nur Titel und die Karte dieses
   * Vaults, nicht die ganze Liste, die gleich wieder verschwände.
   */
  readonly starting = input(false);
  /** Ob die App Vaults öffnen kann (nur in Electron). */
  readonly canOpen = input(false);
  /** Heimatordner, damit Pfade mit `~` beginnen können; leer, solange unbekannt. */
  readonly homeDir = input('');

  /** „Vault öffnen …“: der Nutzer wählt einen Ordner. */
  readonly open = output<void>();
  /** „Neuen Vault anlegen …“. */
  readonly create = output<void>();
  readonly openRecent = output<string>();
  /** Nimmt einen Vault (Pfad) aus der Liste; der Ordner bleibt. */
  readonly forget = output<string>();
  /** Die Liste soll neu gelesen werden (das Fenster hat den Fokus bekommen). */
  readonly refresh = output<void>();

  protected readonly appName = 'Mycel';
  protected readonly facts = FACTS;
  protected readonly missingMessage = MISSING_FOLDER_MESSAGE;

  /**
   * Was als Karten dasteht. Beim Start nur der Vault, der aufgeht, und zwar mit dem Namen aus der
   * Liste; kennt die Seite ihn noch nicht (der Main-Prozess hat die Liste noch nicht geliefert),
   * bleibt die Liste leer und {@link waiting} zeigt einen ruhigen Platzhalter derselben Größe,
   * der erst nach einer Viertelsekunde einblendet. So steht nie ein falscher Name da, und bei
   * den üblichen Millisekunden entsteht kein Flackern. Ein Ordner, den der Nutzer im Dialog
   * gewählt hat und der nicht in der Liste steht, bekommt eine Karte aus seinem Pfad.
   */
  protected readonly entries = computed<readonly RecentVault[]>(() => {
    const list = this.recent();
    const path = this.openingPath();
    const known = path === null ? undefined : list.find((vault) => vault.path === path);
    const pending = path !== null && !known ? pendingVault(path) : null;
    if (this.starting()) return known ? [known] : pending ? [pending] : [];
    return pending ? [pending, ...list] : list;
  });
  protected readonly vaults = computed(() => {
    const context = { now: Date.now(), home: this.homeDir() };
    return this.entries().map((vault) => describeRecentVault(vault, context));
  });
  protected readonly hasRecent = computed(() => this.entries().length > 0);
  /** Beim Start, solange noch kein Vault feststeht: Platzhalter statt Liste. */
  protected readonly waiting = computed(() => this.starting() && !this.hasRecent());
  /** Gleiches Raster beim Warten und mit Liste, damit die Seite beim Wechsel nicht springt. */
  protected readonly listLayout = computed(() => this.hasRecent() || this.starting());
  /**
   * Myko, das Maskottchen (`build/mascot/`, `docs/maskottchen/README.md`), steht im Kopf statt
   * des App-Icons, das Fenster und Taskleiste schon zeigen. Er winkt beim Erststart, blinzelt
   * neben der Liste und denkt, solange ein Vault aufgeht: Das zeigt, dass gerade etwas
   * geschieht (Rückmeldung statt stiller Fläche).
   */
  protected readonly mascot = computed<MascotMood>(() => {
    if (this.starting() || this.opening()) return 'denkt';
    return this.hasRecent() ? 'ruhig' : 'winkt';
  });
  /**
   * Bei reduzierter Bewegung die stehende Pose. Das animierte SVG hält zwar selbst an, aber als
   * `<img>` erreicht es die Einstellung nicht sicher (mit emulierter Einstellung in Electron lief
   * es weiter); die Seite entscheidet deshalb selbst.
   */
  private readonly reducedMotion = this.watchReducedMotion();
  protected readonly mascotSrc = computed(() =>
    this.reducedMotion()
      ? `mascot/myko-${this.mascot()}.svg`
      : `mascot/myko-${this.mascot()}-animiert.svg`,
  );
  /** Satz für Screenreader; die Region steht immer da, damit Änderungen angesagt werden. */
  protected readonly status = computed(() => {
    const path = this.openingPath();
    if (path === null) return '';
    const name = this.entries().find((vault) => vault.path === path)?.name;
    return name ? `„${name}“ wird geöffnet …` : 'Vault wird geöffnet …';
  });

  /** Zeile mit dem Fokus der Pfeiltasten (Roving Tabindex: nur sie ist per Tab erreichbar). */
  protected readonly activeRow = signal(0);
  protected readonly activeIndex = computed(() =>
    Math.max(0, Math.min(this.activeRow(), this.entries().length - 1)),
  );

  /** Nach dem Entfernen: wohin der Fokus wandert, sobald die Zeile aus der Liste ist. */
  private pendingFocus: { readonly gone: string; readonly next: string | null } | null = null;
  private focusedOnStart = false;

  constructor() {
    // Beim Start liegt der Fokus auf dem zuletzt geöffneten Vault: Eingabe öffnet ihn.
    afterRenderEffect(() => {
      if (this.starting() || this.opening() || this.focusedOnStart) return;
      if (this.entries().length === 0) return;
      // Ein Vault ohne Ordner nimmt keine Eingabe an; der Fokus gehört dem ersten, der aufgeht.
      const rows = this.rows();
      const latest = rows.find((row) => row.getAttribute('aria-disabled') !== 'true') ?? rows[0];
      if (!latest) return;
      this.focusedOnStart = true;
      latest.focus();
    });
    afterRenderEffect(() => {
      const vaults = this.entries();
      const pending = this.pendingFocus;
      if (!pending || vaults.some((vault) => vault.path === pending.gone)) return;
      this.pendingFocus = null;
      this.rows()
        .find((row) => row.dataset['path'] === pending.next)
        ?.focus();
    });
  }

  /** „Öffnen“ einer Karte; ein fehlender Ordner nimmt es nicht an (die Karte sagt warum). */
  protected launch(vault: RecentVaultView): void {
    if (vault.missing || this.opening()) return;
    this.openRecent.emit(vault.path);
  }

  protected refreshOnFocus(): void {
    if (!this.opening() && !this.starting()) this.refresh.emit();
  }

  /** Entfernen per Knopf oder Taste; der Fokus geht an den Nachbarn, statt verloren zu gehen. */
  protected drop(index: number): void {
    const vaults = this.entries();
    const gone = vaults[index];
    if (!gone) return;
    const neighbour = vaults[index + 1] ?? vaults[index - 1];
    this.pendingFocus = { gone: gone.path, next: neighbour?.path ?? null };
    this.forget.emit(gone.path);
  }

  /**
   * Tastatur in der Liste: Pfeile hoch und runter, Pos1 und Ende wandern durch die Vaults, Pfeil
   * rechts erreicht „Entfernen“ der Zeile und Pfeil links kommt zurück, Entf (und Rücktaste auf
   * dem Vault) entfernt.
   */
  protected navigate(event: KeyboardEvent, index: number): void {
    const rows = this.rows();
    const onForget = (event.target as HTMLElement).classList.contains('mycel-recent-forget');
    const moveTo = (target: number): void => {
      event.preventDefault();
      rows[Math.max(0, Math.min(target, rows.length - 1))]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        return moveTo(index + 1);
      case 'ArrowUp':
        return moveTo(index - 1);
      case 'Home':
        return moveTo(0);
      case 'End':
        return moveTo(rows.length - 1);
      case 'ArrowRight':
        if (onForget) return;
        event.preventDefault();
        rows[index]?.parentElement?.querySelector<HTMLElement>('.mycel-recent-forget')?.focus();
        return;
      case 'ArrowLeft':
        if (!onForget) return;
        return moveTo(index);
      case 'Delete':
      case 'Backspace':
        if (event.key === 'Backspace' && onForget) return;
        event.preventDefault();
        this.drop(index);
        return;
    }
  }

  private watchReducedMotion() {
    const query = this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    const reduced = signal(query?.matches ?? false);
    if (query) {
      const update = (event: MediaQueryListEvent): void => reduced.set(event.matches);
      query.addEventListener('change', update);
      this.destroyRef.onDestroy(() => query.removeEventListener('change', update));
    }
    return reduced.asReadonly();
  }

  private rows(): HTMLElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.mycel-recent-open'));
  }
}
