import { LANGUAGES, type Language } from './language';
import type { Profile, ProfileTemplateId } from './profile';

/** Einzahl und Mehrzahl, so geschrieben, wie sie in der Oberfläche stehen. */
export type Term = readonly [one: string, many: string];

/** Wie ein Profil die Dinge in der Oberfläche nennt. */
export interface ProfileTerms {
  /** Wozu Termine und Aufgaben gehören, etwa ein Fach oder ein Projekt. */
  readonly area: Term;
  readonly meeting: Term;
  readonly deadline: Term;
  /** Die vier Arten von Unterlagen. */
  readonly script: string;
  readonly notes: string;
  readonly summary: string;
  readonly exercise: string;
}

const TEMPLATE_TERMS: Readonly<
  Record<ProfileTemplateId, Readonly<Record<Language, ProfileTerms>>>
> = {
  study: {
    de: {
      area: ['Fach', 'Fächer'],
      meeting: ['Vorlesung', 'Vorlesungen'],
      deadline: ['Klausur', 'Klausuren'],
      script: 'Skript',
      notes: 'Mitschrift',
      summary: 'Zusammenfassung',
      exercise: 'Übung',
    },
    en: {
      area: ['Course', 'Courses'],
      meeting: ['Lecture', 'Lectures'],
      deadline: ['Exam', 'Exams'],
      script: 'Slides',
      notes: 'Notes',
      summary: 'Summary',
      exercise: 'Exercise',
    },
  },
  work: {
    de: {
      area: ['Projekt', 'Projekte'],
      meeting: ['Besprechung', 'Besprechungen'],
      deadline: ['Frist', 'Fristen'],
      script: 'Präsentation',
      notes: 'Protokoll',
      summary: 'Zusammenfassung',
      exercise: 'Aufgabe',
    },
    en: {
      area: ['Project', 'Projects'],
      meeting: ['Meeting', 'Meetings'],
      deadline: ['Deadline', 'Deadlines'],
      script: 'Presentation',
      notes: 'Minutes',
      summary: 'Summary',
      exercise: 'Task',
    },
  },
  blank: {
    de: {
      area: ['Bereich', 'Bereiche'],
      meeting: ['Treffen', 'Treffen'],
      deadline: ['Stichtag', 'Stichtage'],
      script: 'Material',
      notes: 'Notizen',
      summary: 'Zusammenfassung',
      exercise: 'Aufgabe',
    },
    en: {
      area: ['Area', 'Areas'],
      meeting: ['Meeting', 'Meetings'],
      deadline: ['Deadline', 'Deadlines'],
      script: 'Material',
      notes: 'Notes',
      summary: 'Summary',
      exercise: 'Task',
    },
  },
};

/**
 * Ob ein Profil Begriffe hat, die weder „Studium“ noch „Arbeit“ kennt: eigene oder die der Vorlage
 * „Leer“. Dann gelten die neutralen Sätze.
 */
export function hasOwnTerms({ template, terms }: Profile): boolean {
  return template === 'blank' || (terms !== undefined && Object.keys(terms).length > 0);
}

/**
 * Was zu {@link hasOwnTerms} im Vault stehen kann. Eigene Begriffe sind in jeder Sprache gleich, die
 * der Vorlage „Leer“ nicht; bei ihr ist es deshalb ein Satz je Sprache.
 */
export function ownTerms(profile: Profile): readonly Partial<ProfileTerms>[] {
  if (profile.template !== 'blank') return [profile.terms ?? {}];
  return LANGUAGES.map((language) => profileTerms(profile, language));
}

/** Alle Begriffe eines Profils: die eigenen und für den Rest die der Vorlage in dieser Sprache. */
export function profileTerms({ template, terms }: Profile, language: Language): ProfileTerms {
  return { ...TEMPLATE_TERMS[template][language], ...terms };
}

/** Die Begriffe unter den Namen, mit denen die neutralen Sätze sie einsetzen, etwa `{{areas}}`. */
export function termPlaceholders(terms: ProfileTerms) {
  const { area, meeting, deadline, script, notes, summary, exercise } = terms;
  return {
    area: area[0],
    areas: area[1],
    meeting: meeting[0],
    meetings: meeting[1],
    deadline: deadline[0],
    deadlines: deadline[1],
    script,
    notes,
    summary,
    exercise,
  };
}
