import { Component, ViewEncapsulation } from '@angular/core';

/**
 * App-Shell: Ribbon, Seitenleisten, Hauptbereich, Statusleiste.
 *
 * Die Strukturklassen (`workspace`, `workspace-ribbon`, `status-bar` …) sind Schnittstelle für
 * Themes und Plugins (Bauplan 6.3). Deshalb keine emulierte View-Kapselung (Bauplan 4.1, Regel 5).
 * Inhalte von Tabs füllt später das Layout-System als reines DOM, nie dieses Template.
 */
@Component({
  selector: 'my-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
  encapsulation: ViewEncapsulation.None,
})
export class App {
  protected readonly appName = 'Mycel';
}
