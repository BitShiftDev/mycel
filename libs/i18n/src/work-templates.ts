import { hasOwnTerms, profileTerms, type ProfileTerms } from './profile-terms';
import { currentLanguage, currentProfile, knownProfiles } from './texts';

/** Woran Mycel eine mitgelieferte Vorlage erkennt, in jeder Sprache gleich. */
export type WorkTemplateId = 'minutes' | 'project' | 'decision' | 'guide' | 'onboarding';

/** Eine mitgelieferte Vorlage für den Arbeitsalltag, mit den Wörtern der Vorlage „Arbeit“. */
interface WorkTemplateText {
  /** Name in der Auswahl und der Notiz, wenn man die Vorlage in den Vault kopiert. */
  readonly name: string;
  /** Wofür sie da ist, in wenigen Worten. */
  readonly description: string;
  /** Beispiel für den Namen einer Notiz daraus. */
  readonly example: string;
  /** Inhalt mit Platzhaltern wie `{{title}}` und `{{date}}`. */
  readonly text: string;
}

export interface WorkTemplate extends WorkTemplateText {
  /**
   * Wie sie in anderen Profilen oder mit früheren Begriffen heißt. Eine Kopie im Vault behält ihren
   * Namen, wenn sich ein Begriff ändert, und bleibt trotzdem diese Vorlage.
   */
  readonly otherNames: readonly string[];
}

/** So steht eine Vorlage in den Textdateien der Sprachen. */
export interface WorkTemplateSource extends WorkTemplateText {
  /** Für Profile mit anderen Wörtern, wenn Beschreibung oder Inhalt eins von „Arbeit“ nennen. */
  readonly neutral?: {
    readonly description?: string;
    /** Eine Stelle im Inhalt und was stattdessen dort steht. */
    readonly wording?: readonly [from: string, to: string];
  };
}

interface WorkTemplatesOf<T> {
  /** Ordner für die Kopien, solange in den Einstellungen keiner steht. */
  readonly folder: string;
  readonly templates: Readonly<Record<WorkTemplateId, T>>;
}

export type WorkTemplates = WorkTemplatesOf<WorkTemplate>;
export type WorkTemplateSources = WorkTemplatesOf<WorkTemplateSource>;

/**
 * Die mitgelieferten Vorlagen in der Sprache der Oberfläche und mit den Begriffen des Profils. Sie
 * laden erst bei Bedarf und stehen deshalb nicht bei den übrigen Texten. Einmal in einer Notiz, sind
 * sie Daten wie jede andere.
 */
export async function loadWorkTemplates(): Promise<WorkTemplates> {
  const { folder, templates } =
    currentLanguage() === 'de'
      ? (await import('./de/work-templates')).workTemplates
      : (await import('./en/work-templates')).workTemplates;
  const { minutes, project, decision, guide, onboarding } = templates;
  // Zwei Vorlagen mit demselben Namen gingen beim Kopieren in dieselbe Notiz.
  const taken = [decision, guide, onboarding].map(({ name }) => name);
  const minutesNames = namesIn(({ notes }) => notes, taken);
  const projectNames = namesIn(({ area }) => area[0], [...taken, ...minutesNames]);
  return {
    folder,
    templates: {
      minutes: adapted(minutes, minutesNames),
      project: adapted(project, projectNames),
      decision: adapted(decision),
      guide: adapted(guide),
      onboarding: adapted(onboarding),
    },
  };
}

/**
 * Wie eine Vorlage heißt, die nach einem Begriff benannt ist: zuerst im geltenden Profil, dann in
 * allen anderen, aus denen eine Kopie im Vault stammen kann.
 */
function namesIn(term: (terms: ProfileTerms) => string, taken: readonly string[]): string[] {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  return knownProfiles()
    .filter((each) => each === currentProfile() || hasOwnTerms(each) || each.features.noteTemplates)
    .map((each) => term(profileTerms(each, currentLanguage())))
    .filter((name) => {
      const isNew = !used.has(name.toLowerCase());
      used.add(name.toLowerCase());
      return isNew;
    });
}

function adapted(source: WorkTemplateSource, names: readonly string[] = []): WorkTemplate {
  const { neutral, ...template } = source;
  const [name = template.name, ...otherNames] = names;
  const profile = currentProfile();
  const example = template.example.replace(template.name, () => name);
  const named = { ...template, name, example, otherNames };
  if (!neutral || (profile.template === 'work' && !hasOwnTerms(profile))) return named;
  const { description = template.description, wording } = neutral;
  const text = wording ? template.text.replace(wording[0], () => wording[1]) : template.text;
  return { ...named, description, text };
}
