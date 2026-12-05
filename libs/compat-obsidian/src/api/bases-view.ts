import { Component } from './component';

/**
 * Basis eigener Ansichten für Bases (`BasesView` in `obsidian.d.ts`). Mycel erzeugt noch keine:
 * `registerBasesView` antwortet mit `false`. Die Klasse gibt es, weil Plugins schon beim Laden
 * davon erben und sonst gar nicht starten (Media Extended).
 */
export abstract class BasesView extends Component {
  abstract type: string;
  abstract onDataUpdated(): void;
}
