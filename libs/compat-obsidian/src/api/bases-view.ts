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

/** Art einer Eigenschaft in Bases, wie `BasesPropertyType` in `obsidian.d.ts`. */
export type BasesPropertyType = 'note' | 'formula' | 'file';

/** Zerlegte Eigenschafts-ID (`BasesProperty`). */
export interface BasesProperty {
  type: BasesPropertyType;
  name: string;
}

/**
 * Zerlegt eine Eigenschafts-ID aus einer `.base`-Datei: `file.name` → Datei-Eigenschaft `name`,
 * `formula.preis` → Formel, `note.status` und `status` ohne Vorsatz → Eigenschaft der Notiz.
 */
export function parsePropertyId(propertyId: string): BasesProperty {
  // Dieselbe Regel wie beim Lesen von `.base`-Dateien in @mycel/core/bases; hier eigens, damit
  // die Plugin-API den Bases-Kern nicht in den Start der App zieht.
  const match = /^(note|file|formula)\.(.+)$/s.exec(propertyId);
  return match
    ? { type: match[1] as BasesPropertyType, name: match[2] as string }
    : { type: 'note', name: propertyId };
}
