/**
 * Rechtschreibprüfung: IPC-Vertrag und reine Hilfen (Bauplan 9.1, Rechtschreibprüfung).
 *
 * Geprüft wird von Chromium selbst (unter macOS vom System); Mycel verwaltet nur Schalter, Sprachen
 * und eigene Wörter. Die Einstellungen gehören zum Gerät und stehen im Profil, nicht im Vault.
 * Unter Windows und Linux lädt Chromium das Wörterbuch einer Sprache beim ersten Einschalten
 * einmalig aus dem Netz; der Renderer zeigt dafür den Zustand je Sprache
 * ({@link DictionaryStatus}).
 */
export const SPELLCHECK_CHANNELS = {
  /** Renderer → Main: liefert {@link SpellcheckState}. */
  status: 'mycel:spellcheck:status',
  /** Renderer → Main: `boolean`, schaltet die Prüfung ein oder aus; Antwort {@link SpellcheckState}. */
  setEnabled: 'mycel:spellcheck:set-enabled',
  /**
   * Renderer → Main: `string[]` mit Sprachcodes aus {@link SpellcheckState.available}; Antwort
   * {@link SpellcheckState}. Dieselbe Liste noch einmal zu senden versucht einen gescheiterten
   * Download erneut.
   */
  setLanguages: 'mycel:spellcheck:set-languages',
  /** Renderer → Main: ein Wort für das eigene Wörterbuch; Antwort {@link SpellcheckState}. */
  addWord: 'mycel:spellcheck:add-word',
  /** Renderer → Main: ein Wort, das aus dem eigenen Wörterbuch fällt; Antwort {@link SpellcheckState}. */
  removeWord: 'mycel:spellcheck:remove-word',
  /** Main → Renderer: neuer {@link SpellcheckState}, etwa wenn ein Wörterbuch fertig geladen ist. */
  changed: 'mycel:spellcheck:changed',
  /**
   * Main → Renderer: {@link SpellContextMenuRequest}, wenn in einem Fenster ein Rechtsklick (oder
   * Menütaste, Umschalt+F10) in ein bearbeitbares Feld fällt oder ein falsch geschriebenes Wort
   * trifft. Das `contextmenu`-Ereignis des DOM kommt davor; ruft die Seite dort `preventDefault`,
   * meldet Chromium dem Main-Prozess nichts, also bleibt es unverändert (Bauplan 9.1, Schritt 3).
   */
  contextMenu: 'mycel:spellcheck:context-menu',
} as const;

/** Wie viele Vorschläge das Menü höchstens zeigt. */
export const MAX_SPELL_SUGGESTIONS = 5;

/** Zustand des Wörterbuchs einer Sprache. */
export type DictionaryStatus = 'loading' | 'ready' | 'failed';

export interface SpellcheckState {
  /**
   * `chromium`: Wörterbücher aus Chromium, Sprachen wählbar. `system`: macOS prüft mit dem System
   * und erkennt die Sprache selbst; Schalter und eigene Wörter gelten, Sprachen nicht.
   */
  readonly mode: 'chromium' | 'system';
  readonly enabled: boolean;
  /** Aktive Sprachen; leer unter `system`. */
  readonly languages: readonly string[];
  /** Sprachen, für die Chromium ein Wörterbuch kennt; leer unter `system`. */
  readonly available: readonly string[];
  /** Zustand je aktiver Sprache. */
  readonly dictionaries: Readonly<Record<string, DictionaryStatus>>;
  /** Eigene Wörter, alphabetisch. */
  readonly words: readonly string[];
}

/**
 * Was der Renderer vom Rechtsklick erfährt: nur Wort und Vorschläge, nie Pfade oder die rohen
 * Parameter von Electron.
 */
export interface SpellContextMenuRequest {
  /** Das falsch geschriebene Wort unter dem Zeiger; leer, wenn dort kein Fehler liegt. */
  readonly misspelledWord: string;
  /** Vorschläge von Chromium, der beste zuerst; höchstens {@link MAX_SPELL_SUGGESTIONS}. */
  readonly suggestions: readonly string[];
  /** Ob der Rechtsklick in ein bearbeitbares Feld fiel. */
  readonly editable: boolean;
  /** Ob die Prüfung eingeschaltet ist; `params.spellcheckEnabled` von Electron taugt dafür nicht. */
  readonly spellcheckEnabled: boolean;
}

/** Die Felder von Electrons `context-menu`-Parametern, die {@link contextMenuRequest} liest. */
export interface ContextMenuParamsLike {
  readonly misspelledWord?: unknown;
  readonly dictionarySuggestions?: unknown;
  readonly isEditable?: unknown;
}

/** Längster Vorschlag, den das Menü zeigt; Chromium liefert Wörter, keine Sätze. */
const MAX_SUGGESTION_LENGTH = 200;

/**
 * Macht aus den Parametern von Electron die Meldung an den Renderer; `null`, wenn nichts zu
 * zeigen ist (kein Fehler und kein bearbeitbares Feld). Chromium meldet `spellcheckEnabled`
 * unzuverlässig, deshalb entscheidet allein `misspelledWord`, ob ein Fehler vorliegt.
 */
export function contextMenuRequest(
  params: ContextMenuParamsLike,
  spellcheckEnabled: boolean,
): SpellContextMenuRequest | null {
  const word =
    typeof params.misspelledWord === 'string' &&
    params.misspelledWord.length <= MAX_SUGGESTION_LENGTH
      ? params.misspelledWord.trim()
      : '';
  const editable = params.isEditable === true;
  if (word === '' && !editable) return null;
  const suggestions =
    word !== '' && Array.isArray(params.dictionarySuggestions)
      ? params.dictionarySuggestions
          .filter(
            (value): value is string =>
              typeof value === 'string' && value !== '' && value.length <= MAX_SUGGESTION_LENGTH,
          )
          .slice(0, MAX_SPELL_SUGGESTIONS)
      : [];
  return { misspelledWord: word, suggestions, editable, spellcheckEnabled };
}

/** Was `spellcheck.json` im Profil festhält; fehlt ein Feld, gilt die Voreinstellung. */
export interface SpellcheckSettingsJson {
  /** Voreinstellung: an. */
  readonly enabled?: boolean;
  /** Voreinstellung: die Sprache des Systems, die Electron selbst wählt. */
  readonly languages?: readonly string[];
}

/** Längstes Wort im eigenen Wörterbuch; mehr ist kein Wort. */
export const MAX_SPELLCHECK_WORD_LENGTH = 100;

/** `de`, `de-DE`, `en-US`, `sr-Latn-RS`: BCP-47-artig, ohne Sonderzeichen. */
const LANGUAGE_CODE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;

export function isLanguageCode(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 20 && LANGUAGE_CODE.test(value);
}

/**
 * Macht aus der Eingabe ein Wort für das eigene Wörterbuch: ohne Leerraum am Rand, höchstens
 * {@link MAX_SPELLCHECK_WORD_LENGTH} Zeichen, ohne Leerraum und Steuerzeichen darin (Chromium legt
 * ein Wort je Zeile ab). `null`, wenn nichts Brauchbares übrig bleibt.
 */
export function normalizeSpellWord(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const word = value.trim();
  if (word.length === 0 || word.length > MAX_SPELLCHECK_WORD_LENGTH) return null;
  if (/[\s\p{Cc}]/u.test(word)) return null;
  return word;
}

/**
 * Liest `spellcheck.json` verzeihend: Was nicht passt, fällt weg, damit eine beschädigte Datei
 * die Prüfung nicht abschaltet.
 */
export function parseSpellcheckSettings(raw: unknown): SpellcheckSettingsJson {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  const languages = Array.isArray(record['languages'])
    ? record['languages'].filter(isLanguageCode)
    : undefined;
  return {
    ...(typeof record['enabled'] === 'boolean' ? { enabled: record['enabled'] } : {}),
    ...(languages && languages.length > 0 ? { languages: [...new Set(languages)] } : {}),
  };
}

/**
 * Behält von den gewünschten Sprachen die, die Chromium kennt, ohne Doppelte und in der
 * Reihenfolge der Wunschliste. Chromium wirft bei unbekannten Codes und fällt bei einer leeren
 * Liste auf Englisch zurück; beides soll der Nutzer nicht erleben.
 */
export function usableLanguages(
  requested: readonly string[],
  available: readonly string[],
): string[] {
  const known = new Set(available);
  return [...new Set(requested)].filter((language) => known.has(language));
}
