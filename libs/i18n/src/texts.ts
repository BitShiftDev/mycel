import type { de } from './de';
import { DEFAULT_LANGUAGE, type Language } from './language';
import { DEFAULT_PROFILE, PROFILES, type Profile } from './profile';
import { hasOwnTerms, profileTerms, termPlaceholders } from './profile-terms';
import {
  createTranslator,
  withChanges,
  type KeyOf,
  type TextChanges,
  type Translate,
} from './translator';

export type TextKey = KeyOf<typeof de>;

let current: Language = DEFAULT_LANGUAGE;
let profile: Profile = DEFAULT_PROFILE;
let known: readonly Profile[] = PROFILES;
/** Texte der geladenen Sprache ohne Änderungen durch ein Profil. */
let base: typeof de | null = null;
let translate: Translate<typeof de> | null = null;

/**
 * Lädt die Texte einer Sprache und stellt {@link t} darauf ein. Muss fertig sein, bevor ein Modul
 * lädt, das Texte braucht: Viele legen sie schon beim Laden fest. Jede Sprache ist ein eigener
 * Chunk, damit die App nur eine davon lädt. Danach gilt {@link DEFAULT_PROFILE}.
 */
export async function loadLanguage(language: Language): Promise<void> {
  // Die Typprüfung stellt sicher, dass `en` dieselben Schlüssel hat; nur die Texte sind andere.
  const texts = (
    language === 'de' ? (await import('./de')).de : (await import('./en')).en
  ) as typeof de;
  base = texts;
  translate = createTranslator(language, texts);
  current = language;
  profile = DEFAULT_PROFILE;
  known = PROFILES;
}

/**
 * Stellt {@link t} auf ein Profil um, sobald dessen Texte da sind. Das Profil gehört zum Vault und
 * wechselt mit ihm; Texte, die sich darin unterscheiden, darf deshalb kein Modul beim Laden
 * festlegen.
 *
 * `others` sind weitere Profile, deren Begriffe im Vault stehen können: die übrigen eigenen,
 * gelöschte und frühere Fassungen. Eine frühere Fassung hat die Kennung ihres Profils und die
 * Begriffe von damals; so erkennt Mycel nach dem Umbenennen, was schon da ist.
 */
export async function useProfile(next: Profile, others: readonly Profile[] = []): Promise<void> {
  if (next === profile) {
    known = knownWith(next, others);
    return;
  }
  if (!base) throw new Error('Profil gewählt, bevor eine Sprache geladen war.');
  translate = createTranslator(
    current,
    withChanges(base, await changesFor(next)),
    termPlaceholders(profileTerms(next, current)),
  );
  profile = next;
  known = knownWith(next, others);
}

/** Das geltende Profil zuerst, dann seine früheren Fassungen, die mitgelieferten und der Rest. */
function knownWith(next: Profile, others: readonly Profile[]): readonly Profile[] {
  const isFormer = ({ id }: Profile) => id === next.id;
  const former = others.filter(isFormer);
  const rest = others.filter((other) => !isFormer(other));
  return [...new Set([next, ...former, ...PROFILES, ...rest])];
}

/** Was in einem Profil anders lautet: mit eigenen Begriffen die neutralen Sätze, sonst die Vorlage. */
async function changesFor(next: Profile): Promise<TextChanges<typeof de>> {
  if (hasOwnTerms(next)) {
    return current === 'de'
      ? (await import('./de/neutral')).neutral
      : (await import('./en/neutral')).neutral;
  }
  if (next.template === 'study') return {};
  return current === 'de' ? (await import('./de/work')).work : (await import('./en/work')).work;
}

/** Das Profil des offenen Vaults. */
export function currentProfile(): Profile {
  return profile;
}

/**
 * Alle Profile, deren Wörter im offenen Vault stehen können, das geltende zuerst. Die Liste ist
 * dieselbe, bis das Profil oder die Sprache wechselt.
 */
export function knownProfiles(): readonly Profile[] {
  return known;
}

/** Die Sprache der Oberfläche. */
export function currentLanguage(): Language {
  return current;
}

/**
 * Der Text zu einem Schlüssel in der Sprache der Oberfläche, etwa `t('welcome.open')`. Platzhalter
 * wie `{{name}}` verlangt der Typ als zweites Argument.
 */
export const t: Translate<typeof de> = (key, ...params) => {
  if (!translate) throw new Error(`Text „${key}“ gebraucht, bevor eine Sprache geladen war.`);
  return translate(key, ...params);
};
