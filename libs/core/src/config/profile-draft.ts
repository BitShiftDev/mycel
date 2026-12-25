import { currentLanguage, PROFILE_TEMPLATES, profileTerms } from '@mycel/i18n';
import {
  entriesOf,
  FEATURES,
  isObject,
  MATERIALS,
  PAIRS,
  readProfile,
  type CheckedProfile,
  type OwnProfile,
} from './profiles';

/*
 * Eigene Profile prüfen und schreiben. Getrennt vom Lesen in `profiles.ts`, das jeder Start braucht;
 * das hier lädt erst mit dem Tab „Profil“.
 */

/**
 * Schlüssel für ein neues Profil oder eine frühere Fassung. Zufällig, damit zwei Geräte nie dasselbe
 * meinen, und mit einem Buchstaben am Anfang, weil JSON reine Zahlen nach vorn sortiert.
 */
export function newProfileKey(): string {
  return `p${crypto.randomUUID().slice(0, 8)}`;
}

/** Schlüssel für eine neue eigene Spalte; aus denselben Gründen zufällig und mit Buchstaben vorn. */
export function newColumnKey(): string {
  return `c${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Prüft einen Entwurf aus dem Editor so, wie Mycel ihn nach dem Speichern liest. Das Ergebnis ist
 * bereinigt, etwa um Leerzeichen am Rand.
 */
export function checkProfile({ name, profile }: OwnProfile): CheckedProfile {
  return readProfile(profile.id, profileToJson(readProfile(profile.id, { ...profile, name })));
}

/**
 * Der Eintrag für `profiles`: nur, was von der Vorlage abweicht. Wer das Wort der Vorlage selbst
 * eintippt, bekommt so weiter ihre Übersetzungen. `stored` ist der bisherige Eintrag; was diese
 * Version darin nicht kennt, bleibt stehen.
 */
export function profileToJson(
  { name, profile }: OwnProfile,
  stored?: unknown,
): Record<string, unknown> {
  const { template, columns = {}, hidden = {}, recognizesMeetings } = profile;
  const base = PROFILE_TEMPLATES[template];
  const {
    terms,
    features,
    columns: _columns,
    hidden: _hidden,
    recognizesMeetings: _recognizes,
    ...rest
  } = isObject(stored) ? stored : {};
  const defaults = profileTerms(base, currentLanguage());
  return {
    ...rest,
    name,
    template,
    ...section('terms', [...PAIRS, ...MATERIALS], profile.terms ?? {}, defaults, terms),
    ...(Object.keys(columns).length > 0 ? { columns } : {}),
    ...(Object.keys(hidden).length > 0 ? { hidden } : {}),
    ...section('features', FEATURES, profile.features, base.features, features),
    ...(recognizesMeetings === base.recognizesMeetings ? {} : { recognizesMeetings }),
  };
}

/** Ein Profil aus einer Datei, die jemand weitergegeben hat. */
export interface ImportedProfile extends OwnProfile {
  /** Der Eintrag aus der Datei; {@link profileToJson} übernimmt daraus, was diese Version nicht kennt. */
  readonly entry: unknown;
}

/** Der Inhalt einer Datei zum Weitergeben: der Eintrag aus `profiles`, wie er dort steht. */
export const profileToFile = (entry: unknown): string => `${JSON.stringify(entry, null, 2)}\n`;

/**
 * Liest eine Datei aus {@link profileToFile}; `null`, wenn darin kein Profil mit bekannter Vorlage
 * steht. Das Profil bekommt eine neue Kennung. Unpassende Begriffe bleiben darin stehen, damit der
 * Editor sie zeigen kann.
 */
export function profileFromFile(text: string): ImportedProfile | null {
  let entry: unknown;
  try {
    entry = JSON.parse(text);
  } catch {
    return null;
  }
  const { name, profile, problems } = readProfile(newProfileKey(), entry);
  const isLost = problems.some(({ field }) => field === 'id' || field === 'template');
  return isLost ? null : { name, profile, entry };
}

/** Ein Abschnitt des Eintrags mit allen abweichenden Werten; ohne solche fehlt er. */
function section<T extends object>(
  name: string,
  known: readonly (keyof T & string)[],
  values: Partial<T>,
  defaults: T,
  stored: unknown,
): Record<string, unknown> {
  const isDefault = (key: keyof T) => JSON.stringify(values[key]) === JSON.stringify(defaults[key]);
  const entries = [
    ...known
      .filter((key) => values[key] !== undefined && !isDefault(key))
      .map((key) => [key, values[key]] as const),
    ...entriesOf(stored).filter(([key]) => !known.some((each) => each === key)),
  ];
  return entries.length > 0 ? { [name]: Object.fromEntries(entries) } : {};
}
