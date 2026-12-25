import { currentProfile, knownProfiles, type Profile } from '@mycel/i18n';

/** Arten von Unterlagen, die jedes Profil kennt, in der Reihenfolge der Spalten. */
export const MATERIAL_KINDS = ['script', 'notes', 'summary', 'exercise'] as const;
export type StandardKind = (typeof MATERIAL_KINDS)[number];
/** Eine eigene Spalte eines Profils: `own:` und ihr Schlüssel aus {@link Profile.columns}. */
export type OwnKind = `own:${string}`;
export type MaterialKind = StandardKind | OwnKind;

/** Etwas je Art; bei eigenen Spalten kann es fehlen. */
export type ByKind<T> = Record<StandardKind, T> & Partial<Record<OwnKind, T>>;

const OWN = 'own:';

/** Die eigenen Spalten eines Profils mit ihrem Namen; in früheren Fassungen kann er leer sein. */
export function ownKinds({ columns = {} }: Profile): (readonly [OwnKind, string])[] {
  return Object.entries(columns).flatMap(([key, name]) =>
    name === '' ? [] : [[`${OWN}${key}`, name] as const],
  );
}

/** Alle Arten von Unterlagen im geltenden Profil, in der Reihenfolge der Spalten. */
export function materialKinds(): readonly MaterialKind[] {
  return [...MATERIAL_KINDS, ...ownKinds(currentProfile()).map(([kind]) => kind)];
}

export function isOwnKind(kind: string): kind is OwnKind {
  return kind.startsWith(OWN);
}

/** Wie eine eigene Spalte heißt; gibt es sie nicht mehr, zählt die neueste frühere Fassung. */
export function ownKindName(kind: OwnKind): string {
  const key = kind.slice(OWN.length);
  return knownProfiles().find(({ columns }) => columns?.[key])?.columns?.[key] ?? key;
}
