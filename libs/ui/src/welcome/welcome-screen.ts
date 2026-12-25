import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { applyDefaultAppearance } from '@mycel/api-v2';
import type { OwnProfile, RecentVault } from '@mycel/core';
import {
  currentLanguage,
  DEFAULT_PROFILE_ID,
  PROFILE_TEMPLATE_IDS,
  profileTerms,
  t,
} from '@mycel/i18n';
import { Icon } from '../icons/icon';
import { MascotImage } from '../mascot/mascot-image';
import { describeRecentVault, pendingVault, type RecentVaultView } from './recent-vault-view';

/**
 * Die vier Argumente im Erststart (Bauplan 9.1, Punkt 8): was Mycel von anderen Notiz-Apps
 * unterscheidet, in einem Satz je Zeile. „Obsidian“ steht nur beschreibend da.
 */
const FACTS = [
  { icon: 'file-markdown', key: 'welcome.factMarkdown' },
  { icon: 'puzzle', key: 'welcome.factPlugins' },
  { icon: 'graph', key: 'welcome.factGraph' },
  { icon: 'hard-drive', key: 'welcome.factLocal' },
] as const;

/** Posen von Myko auf der Startseite. */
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
  imports: [Icon, MascotImage],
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

  /** Kennung des gewählten Profils; gefragt wird nur, wer noch keinen Vault hatte. */
  readonly profile = input<string | null>(null);
  /** Eigene Profile, die auf diesem Gerät als Vorlage gesichert sind. */
  readonly savedProfiles = input<readonly OwnProfile[]>([]);

  /** „Vault öffnen …“: der Nutzer wählt einen Ordner. */
  readonly open = output<void>();
  /** „Neuen Vault anlegen …“, mit der Kennung einer gesicherten Vorlage oder der Wahl oben. */
  readonly create = output<string | undefined>();
  readonly openRecent = output<string>();
  /** Nimmt einen Vault (Pfad) aus der Liste; der Ordner bleibt. */
  readonly forget = output<string>();
  readonly chooseProfile = output<string>();
  /** Die Liste soll neu gelesen werden (das Fenster hat den Fokus bekommen). */
  readonly refresh = output<void>();

  protected readonly appName = 'Mycel';
  protected readonly facts = FACTS;
  protected readonly t = t;

  /** Womit ein Vault beginnen kann: die mitgelieferten Vorlagen, dann die eigenen. */
  protected readonly choices = computed(() => [
    ...PROFILE_TEMPLATE_IDS.map((id) => ({
      id: id as string,
      name: t(`profile.${id}`),
      text: t(`profile.${id}Text`),
    })),
    ...this.savedProfiles().map(({ name, profile }) => {
      const { area, meeting, deadline } = profileTerms(profile, currentLanguage());
      return { id: profile.id, name, text: `${area[1]}, ${meeting[1]}, ${deadline[1]}` };
    }),
  ]);
  /** Die gewählte Vorlage; ist sie inzwischen gelöscht, die Voreinstellung. */
  protected readonly chosenId = computed(() => {
    const id = this.profile();
    return this.choices().some((each) => each.id === id) ? id : DEFAULT_PROFILE_ID;
  });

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
   * geschieht (Rückmeldung statt stiller Fläche). Bei reduzierter Bewegung steht er still
   * (`MascotImage`).
   */
  protected readonly mascot = computed<MascotMood>(() => {
    if (this.starting() || this.opening()) return 'denkt';
    return this.hasRecent() ? 'ruhig' : 'winkt';
  });
  /** Satz für Screenreader; die Region steht immer da, damit Änderungen angesagt werden. */
  protected readonly status = computed(() => {
    const path = this.openingPath();
    if (path === null) return '';
    const name = this.entries().find((vault) => vault.path === path)?.name;
    return name ? t('welcome.openingNamed', { name }) : t('welcome.openingVault');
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
    this.followSystemColors();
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

  /**
   * Die Darstellung gehört zum Vault; die Startseite folgt dem System. Beim Wechsel zwischen zwei
   * Vaults steht sie nur kurz da und behält das Aussehen des alten; scheitert er, gilt ihr eigenes.
   */
  private followSystemColors(): void {
    const { ownerDocument } = this.host.nativeElement;
    // jsdom kennt `matchMedia` nicht.
    const query = ownerDocument.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => applyDefaultAppearance(ownerDocument, query?.matches ?? false);
    effect(() => {
      if (this.starting() || !this.opening()) apply();
    });
    query?.addEventListener('change', apply);
    inject(DestroyRef).onDestroy(() => query?.removeEventListener('change', apply));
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

  private rows(): HTMLElement[] {
    return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.mycel-recent-open'));
  }
}
