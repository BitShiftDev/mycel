import { hasOwnTerms } from './profile-terms';
import { currentLanguage, currentProfile } from './texts';

/** Woran Mycel eine mitgelieferte Vorlage erkennt, in jeder Sprache gleich. */
export type WorkTemplateId = 'minutes' | 'project' | 'decision' | 'guide' | 'onboarding';

/** Eine mitgelieferte Vorlage für den Arbeitsalltag. */
export interface WorkTemplate {
  /** Name in der Auswahl und der Notiz, wenn man die Vorlage in den Vault kopiert. */
  readonly name: string;
  /** Wofür sie da ist, in wenigen Worten. */
  readonly description: string;
  /** Dasselbe für Profile mit eigenen Begriffen, wenn `description` einen der Vorlage nennt. */
  readonly neutralDescription?: string;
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
  const { folder, templates } =
    currentLanguage() === 'de'
      ? (await import('./de/work-templates')).workTemplates
      : (await import('./en/work-templates')).workTemplates;
  if (!hasOwnTerms(currentProfile())) return { folder, templates };
  const { minutes, project } = templates;
  return {
    folder,
    templates: { ...templates, minutes: neutralized(minutes), project: neutralized(project) },
  };
}

function neutralized(template: WorkTemplate): WorkTemplate {
  return { ...template, description: template.neutralDescription ?? template.description };
}
