/**
 * Wofür jemand einen Vault nutzt. Das Profil bestimmt, wie Mycel die Dinge nennt (Vorlesung oder
 * Besprechung) und was es ausblendet, nicht, was es lesen kann.
 */
export const PROFILES = ['study', 'work'] as const;

export type Profile = (typeof PROFILES)[number];

/** Gilt ohne Wahl; so sah Mycel aus, bevor es Profile gab. */
export const DEFAULT_PROFILE: Profile = 'study';

/** Ein gespeicherter Wert als Profil; `null`, wenn keins gewählt oder der Wert unbekannt ist. */
export function parseProfile(value: unknown): Profile | null {
  return PROFILES.find((profile) => profile === value) ?? null;
}
