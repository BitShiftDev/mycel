import i18next from 'i18next';
import type { Language } from './language';

/** Texte einer Sprache: je Bereich ein Objekt aus Schlüssel und Text. */
export type Texts = Readonly<Record<string, Readonly<Record<string, string>>>>;

type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** `notes_one` und `notes_other` spricht der Code beide als `notes` an. */
type WithoutPlural<K> = K extends `${infer Base}_${PluralCategory}` ? Base : K;

/** Alle Schlüssel in der Form `bereich.schlüssel`. */
export type KeyOf<S extends Texts> = {
  [Area in keyof S & string]: `${Area}.${WithoutPlural<keyof S[Area] & string> & string}`;
}[keyof S & string];

/** Die Texte hinter einem Schlüssel, bei Mehrzahl alle Formen. */
type TextOf<S extends Texts, Key> = Key extends `${infer Area}.${infer Name}`
  ? {
      [K in keyof S[Area]]: WithoutPlural<K> extends Name ? S[Area][K] : never;
    }[keyof S[Area]]
  : never;

type PluralParams<S extends Texts, Key> = Key extends `${infer Area}.${infer Name}`
  ? `${Name}_${PluralCategory}` & keyof S[Area] extends never
    ? never
    : 'count'
  : never;

/** `name` aus `{{name}}` und `count` aus `{{count, number}}`. */
type PlaceholderName<Inner> = Inner extends `${infer Name},${string}` ? Name : Inner;
type PlaceholdersIn<Text> = Text extends `${string}{{${infer Inner}}}${infer Rest}`
  ? PlaceholderName<Inner> | PlaceholdersIn<Rest>
  : never;

/** Was ein Text an Werten braucht; Schlüssel mit Mehrzahl immer auch `count`. */
export type ParamsOf<S extends Texts, Key> = {
  readonly [
    Name in (PlaceholdersIn<TextOf<S, Key>> | PluralParams<S, Key>) & string
  ]: Name extends 'count' ? number : string | number;
};

export type Translate<S extends Texts> = <Key extends KeyOf<S>>(
  key: Key,
  ...params: keyof ParamsOf<S, Key> extends never ? [] : [params: ParamsOf<S, Key>]
) => string;

/** Dieselben Bereiche und Schlüssel wie die Vorlage. Fehlt einer, scheitert die Typprüfung. */
export type TranslationOf<S extends Texts> = {
  readonly [Area in keyof S]: { readonly [Key in keyof S[Area]]: string };
};

/** Einzelne Texte der Vorlage, die etwa in einem Profil anders lauten. */
export type TextChanges<S extends Texts> = {
  readonly [Area in keyof S]?: { readonly [Key in keyof S[Area]]?: string };
};

/** Die Texte mit den Änderungen darüber. */
export function withChanges<S extends Texts>(texts: S, changes: TextChanges<S>): S {
  const changed = Object.entries(changes).map(([area, entries]) => [
    area,
    { ...texts[area], ...entries },
  ]);
  return { ...texts, ...Object.fromEntries(changed) } as S;
}

/**
 * Die Funktion, die Texte einer Sprache liefert. Dahinter steht ein eigenes Exemplar von i18next,
 * getrennt vom globalen, das Plugins bekommen: Es lässt sich nicht von ihnen umstellen.
 */
export function createTranslator<const S extends Texts>(
  language: Language,
  texts: S,
  /** Werte für Platzhalter, die der Aufruf nicht mitgibt, etwa die Begriffe eines Profils. */
  defaults: Readonly<Record<string, string>> = {},
): Translate<S> {
  const instance = i18next.createInstance();
  void instance.init({
    lng: language,
    resources: { [language]: { translation: texts } },
    // Die Typprüfung sorgt für vollständige Texte; eine zweite Sprache müsste sonst mitladen.
    fallbackLng: false,
    initAsync: false,
    // Doppelpunkte gehören zum Text und trennen keine Bereiche ab.
    nsSeparator: false,
    // Texte landen als `textContent` oder in Angular-Bindungen, die beide selbst maskieren.
    interpolation: { escapeValue: false, defaultVariables: defaults },
  });
  return (key, ...params) => {
    const values: Record<string, string | number> = params[0] ?? {};
    return instance.t(key as string, values);
  };
}
