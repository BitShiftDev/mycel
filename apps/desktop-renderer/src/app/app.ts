import { Component, ElementRef, inject, viewChild, ViewEncapsulation } from '@angular/core';
import { PopoutWindows, Sidedock, SplitPane, VaultSession } from '@mycel/ui';

/**
 * App-Shell: Ribbon, Seitenleisten, Hauptbereich, Statusleiste.
 *
 * Die Strukturklassen (`workspace`, `workspace-ribbon`, `status-bar` …) sind Schnittstelle für
 * Themes und Plugins (Bauplan 6.3). Deshalb keine emulierte View-Kapselung (Bauplan 4.1, Regel 5).
 * Inhalte von Tabs sind reines DOM aus dem Workspace; dieses Template zeichnet nur den Rahmen.
 */
@Component({
  selector: 'my-root',
  imports: [Sidedock, SplitPane],
  templateUrl: './app.html',
  styleUrl: './app.css',
  encapsulation: ViewEncapsulation.None,
})
export class App {
  protected readonly session = inject(VaultSession);
  /** Öffnet und schließt die Popout-Fenster passend zum Layout (Bauplan 5, P1). */
  private readonly popouts = inject(PopoutWindows);

  private readonly ribbon = viewChild.required<ElementRef<HTMLElement>>('ribbon');
  private readonly statusBar = viewChild.required<ElementRef<HTMLElement>>('statusBar');

  protected readonly appName = 'Mycel';

  protected openVault(): void {
    void this.session.open({
      ribbonEl: this.ribbon().nativeElement,
      statusBarEl: this.statusBar().nativeElement,
    });
  }
}
