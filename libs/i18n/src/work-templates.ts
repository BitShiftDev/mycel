import { currentLanguage } from './texts';

/** Woran Mycel eine mitgelieferte Vorlage erkennt, in jeder Sprache gleich. */
export type WorkTemplateId = 'minutes' | 'project' | 'decision' | 'guide' | 'onboarding';

/** Eine mitgelieferte Vorlage für den Arbeitsalltag. */
export interface WorkTemplate {
  /** Name in der Auswahl und der Notiz, wenn man die Vorlage in den Vault kopiert. */
  readonly name: string;
  /** Wofür sie da ist, in wenigen Worten. */
  readonly description: string;
  /** Beispiel für den Namen einer Notiz daraus. */
  readonly example: string;
  /** Inhalt mit Platzhaltern wie `{{title}}` und `{{date}}`. */
  readonly text: string;
}

export interface WorkTemplates {
  /** Ordner für die Kopien, solange in den Einstellungen keiner steht. */
  readonly folder: string;
  readonly templates: Readonly<Record<WorkTemplateId, WorkTemplate>>;
}

/**
 * Die mitgelieferten Vorlagen in der Sprache der Oberfläche. Sie laden erst bei Bedarf und stehen
 * deshalb nicht bei den übrigen Texten. Einmal in einer Notiz, sind sie Daten wie jede andere.
 */
export async function loadWorkTemplates(): Promise<WorkTemplates> {
  return currentLanguage() === 'de'
    ? (await import('./de/work-templates')).workTemplates
    : (await import('./en/work-templates')).workTemplates;
}
