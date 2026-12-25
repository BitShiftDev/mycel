import type { Language } from './language';
import type { ProfileTerms } from './profile-terms';
import { BLANK_WORDS, STUDY_WORDS, WORK_WORDS, type VaultWords } from './profile-words';

/** Mitgelieferte Vorlagen für Profile; so heißen sie auch in `.mycel/profile.json`. */
export const PROFILE_TEMPLATE_IDS = ['study', 'work', 'blank'] as const;

export type ProfileTemplateId = (typeof PROFILE_TEMPLATE_IDS)[number];

/** Bausteine, die ein Profil einzeln an- oder ausschaltet. */
export interface ProfileFeatures {
  /** „Heute lernen“ aus dem Lernplan und Karteikarten. */
  readonly studyPlan: boolean;
  /** Zuständige für Aufgaben: Vorschläge nach `@` und der Filter nach Personen. */
  readonly assignees: boolean;
  /** Aufgaben auf „Heute“ je Projekt statt nach Fälligkeit. */
  readonly tasksByProject: boolean;
  /** Auf „Heute“ auch Termine, die zu keinem Fach oder Projekt gehören. */
  readonly allEventsToday: boolean;
  /** Mitgelieferte Vorlagen für Notizen, etwa „Protokoll“ und „Projekt“. */
  readonly noteTemplates: boolean;
}

/**
 * Wofür jemand einen Vault nutzt. Das Profil bestimmt, wie Mycel die Dinge nennt (Vorlesung oder
 * Besprechung), welche Bausteine es zeigt und welche Wörter es erkennt, nicht, was es lesen kann.
 * Der Code fragt nach dem, was er wissen will, etwa `features.assignees`, nie nach einem
 * bestimmten Profil.
 */
export interface Profile {
  /** Frühere Fassungen eines Profils behalten seine Kennung, siehe `useProfile()`. */
  readonly id: string;
  /** Vorlage, aus der die Texte der Oberfläche kommen. */
  readonly template: ProfileTemplateId;
  /**
   * Eigene Begriffe für Oberfläche und Vault, in jeder Sprache gleich. Sobald einer da ist, zeigt
   * Mycel neutrale Sätze, in die jedes Wort passt; was fehlt, heißt wie in der Vorlage.
   */
  readonly terms?: Partial<ProfileTerms>;
  /**
   * Eigene Spalten für Unterlagen neben den vier in {@link ProfileTerms}: je Schlüssel ihr Name, in
   * jeder Sprache gleich. Der Schlüssel bleibt beim Umbenennen.
   */
  readonly columns?: Readonly<Record<string, string>>;
  /**
   * Ausgeblendete Spalten für Unterlagen: die vier unter ihrem Schlüssel aus {@link ProfileTerms},
   * eigene als `own:` und ihr Schlüssel aus {@link columns}. Gelesen werden sie trotzdem.
   */
  readonly hidden?: Readonly<Record<string, true>>;
  /** Wörter der Vorlage für den Vault; `vaultWords()` setzt die eigenen Begriffe ein. */
  readonly words: Readonly<Record<Language, VaultWords>>;
  readonly features: ProfileFeatures;
  /**
   * Ob Wörter wie „Besprechung“, „Präsentation“ und „Meilenstein“ in Dateinamen und Kalendern die
   * Art nennen. Anderswo gehören sie meist zum Thema.
   */
  readonly recognizesMeetings: boolean;
}

export const PROFILE_TEMPLATES: Readonly<Record<ProfileTemplateId, Profile>> = {
  study: {
    id: 'study',
    template: 'study',
    words: STUDY_WORDS,
    features: {
      studyPlan: true,
      assignees: false,
      tasksByProject: false,
      allEventsToday: false,
      noteTemplates: false,
    },
    recognizesMeetings: false,
  },
  work: {
    id: 'work',
    template: 'work',
    words: WORK_WORDS,
    features: {
      studyPlan: false,
      assignees: true,
      tasksByProject: true,
      allEventsToday: true,
      noteTemplates: true,
    },
    recognizesMeetings: true,
  },
  /** „Leer“ nennt alles neutral, etwa Bereiche und Treffen, und zeigt neutrale Sätze. */
  blank: {
    id: 'blank',
    template: 'blank',
    words: BLANK_WORDS,
    features: {
      studyPlan: false,
      assignees: false,
      tasksByProject: false,
      allEventsToday: true,
      noteTemplates: false,
    },
    recognizesMeetings: false,
  },
};

/**
 * Profile, deren Wörter in jedem Vault stehen können, siehe `knownProfiles()`. „Leer“ gehört nicht
 * dazu: Seine Wörter, etwa eine Spalte „Material“, liest Mycel nur, wo es im Einsatz ist oder war.
 * Sonst bekämen Tabellen aus der Zeit davor eine neue Bedeutung.
 */
export const PROFILES: readonly Profile[] = [PROFILE_TEMPLATES.study, PROFILE_TEMPLATES.work];

/** Gilt ohne Wahl; so sah Mycel aus, bevor es Profile gab. */
export const DEFAULT_PROFILE_ID: ProfileTemplateId = 'study';
export const DEFAULT_PROFILE: Profile = PROFILE_TEMPLATES[DEFAULT_PROFILE_ID];

/** Ein gespeicherter Wert als Profil; `null`, wenn keins gewählt oder der Wert unbekannt ist. */
export function parseProfileId(value: unknown): ProfileTemplateId | null {
  return PROFILE_TEMPLATE_IDS.find((id) => id === value) ?? null;
}
