import {
  afterNextRender,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { deviceKind } from '@mycel/core';
import { t } from '@mycel/i18n';
import {
  AppUpdates,
  IssueReporting,
  MascotImage,
  PopoutWindows,
  Sidedock,
  SplitPane,
  VaultSession,
  WindowChrome,
} from '@mycel/ui';
import { MobileShell } from '@mycel/ui/mobile';
import { WelcomeScreen } from '@mycel/ui/welcome';

/** Breite der Ribbon-Leiste (`.workspace-ribbon`), wenn die linke Seitenleiste zu ist. */
const RIBBON_WIDTH = 44;

/**
 * App-Shell: Ribbon, Seitenleisten, Hauptbereich, Statusleiste.
 *
 * Die Strukturklassen (`workspace`, `workspace-ribbon`, `status-bar` …) sind Schnittstelle für
 * Themes und Plugins (Bauplan 6.3). Deshalb keine emulierte View-Kapselung (Bauplan 4.1, Regel 5).
 * Inhalte von Tabs sind reines DOM aus dem Workspace; dieses Template zeichnet nur den Rahmen.
 */
@Component({
  selector: 'my-root',
  imports: [MascotImage, MobileShell, Sidedock, SplitPane, WelcomeScreen],
  templateUrl: './app.html',
  styleUrl: './app.css',
  encapsulation: ViewEncapsulation.None,
})
export class App {
  protected readonly t = t;
  protected readonly session = inject(VaultSession);
  /** Öffnet und schließt die Popout-Fenster passend zum Layout (Bauplan 5, P1). */
  private readonly popouts = inject(PopoutWindows);
  /** Fensterknöpfe, Plattformklassen und Farben der Kopfzeile (Bauplan 9.1, Punkt 4). */
  private readonly chrome = inject(WindowChrome);
  /** „Fehler melden“ direkt an der Meldung (Bauplan 9.2, Zeile 5). */
  private readonly issues = inject(IssueReporting);
  /** Hinweis auf neue Versionen (Bauplan 9.2, Zeile 6). */
  private readonly updates = inject(AppUpdates);

  private readonly ribbon = viewChild.required<ElementRef<HTMLElement>>('ribbon');
  private readonly statusBar = viewChild.required<ElementRef<HTMLElement>>('statusBar');

  /**
   * Solange der letzte Vault noch aufgeht, zeigt die Startseite nur Titel und die Karte dieses
   * Vaults („Wird geöffnet …“); sonst blitzt die ganze Seite beim Start kurz auf, obwohl gleich
   * der Vault erscheint (Bauplan 9.1, Punkt 8).
   */
  protected readonly starting = signal(this.session.canOpen);
  /**
   * Breite der Navigation, damit die Statusleiste in der neuen Oberfläche erst daneben beginnt
   * (design.css).
   */
  protected readonly navWidth = computed(() => {
    const left = this.session.layout()?.left;
    if (!left) return 0;
    return left.collapsed ? RIBBON_WIDTH : left.size;
  });
  /** Heimatordner für die Pfade der Startseite („~/Notizen“); leer, bis der Main-Prozess ihn nennt. */
  protected readonly homeDir = signal('');

  protected readonly deviceKind = deviceKind();

  constructor() {
    if (this.deviceKind !== 'desktop') {
      // Wie bei Obsidian: Plugins und Themes richten sich nach diesen Klassen.
      inject(DOCUMENT).body.classList.add('is-mobile', `is-${this.deviceKind}`);
    }
    afterNextRender(() => void this.openLastVault());
    void this.issues.appInfo().then((info) => this.homeDir.set(info?.homeDir ?? ''));
  }

  protected openVault(): void {
    void this.session.open(this.shell());
  }

  protected createVault(profile?: string): void {
    void this.session.create(this.shell(), profile);
  }

  protected openRecent(path: string): void {
    void this.session.open(this.shell(), path);
  }

  protected forgetRecent(path: string): void {
    void this.session.forgetRecent(path);
  }

  protected refreshRecent(): void {
    void this.session.refreshRecent();
  }

  protected reportError(message: string): void {
    void this.issues.open({ message });
  }

  protected dismissError(): void {
    this.session.error.set(null);
  }

  private async openLastVault(): Promise<void> {
    try {
      await this.session.openLast(this.shell());
    } finally {
      if (!this.session.info()) this.chrome.useDefaultLook();
      this.starting.set(false);
      // Erst nach dem Öffnen: Der Hinweis soll nicht über einer halb aufgebauten Oberfläche stehen.
      void this.updates.checkOnStart();
    }
  }

  private shell() {
    return {
      ribbonEl: this.ribbon().nativeElement,
      statusBarEl: this.statusBar().nativeElement,
    };
  }
}
