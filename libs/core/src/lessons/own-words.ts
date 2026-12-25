import { hasOwnTerms, knownProfiles, ownTerms, type Profile } from '@mycel/i18n';

/** Wofür die eigenen Begriffe von Profilen in Namen und Titeln stehen. */
export interface OwnWords {
  readonly meeting: readonly string[];
  readonly deadline: readonly string[];
  readonly script: readonly string[];
  readonly notes: readonly string[];
  readonly summary: readonly string[];
  readonly exercise: readonly string[];
}

/**
 * Merkt sich, was aus den bekannten Profilen entsteht, bis sich eines ändert: Muster für viele
 * Dateinamen sollen nicht bei jedem neu entstehen.
 */
export function perProfiles<T>(build: (known: readonly Profile[]) => T): () => T {
  let last: { readonly known: readonly Profile[]; readonly value: T } | null = null;
  return () => {
    const known = knownProfiles();
    if (last?.known !== known) last = { known, value: build(known) };
    return last.value;
  };
}

/** Ein Profil samt seinen früheren Fassungen, die neueste zuerst. */
export function versionsOf(profile: Profile, known: readonly Profile[]): readonly Profile[] {
  return [profile, ...known.filter((each) => each !== profile && each.id === profile.id)];
}

/**
 * Die eigenen Begriffe mehrerer Fassungen; `null`, wenn es keine gibt. Meint ein Wort heute etwas
 * anderes als früher, gilt die neuere Bedeutung.
 */
export function ownWords(versions: readonly Profile[]): OwnWords | null {
  if (!versions.some(hasOwnTerms)) return null;
  const claimed = new Set<string>();
  const words = {
    meeting: [] as string[],
    deadline: [] as string[],
    script: [] as string[],
    notes: [] as string[],
    summary: [] as string[],
    exercise: [] as string[],
  };
  for (const terms of versions.flatMap(ownTerms)) {
    const added: string[] = [];
    for (const role of Object.keys(words) as (keyof typeof words)[]) {
      for (const word of [terms[role] ?? []].flat()) {
        const plain = word.normalize('NFC').trim().toLowerCase();
        if (plain === '' || claimed.has(plain)) continue;
        words[role].push(plain);
        added.push(plain);
      }
    }
    for (const word of added) claimed.add(word);
  }
  return words;
}

// check:texts Daten: Umlaute und wie sie in Dateinamen und in der Mehrzahl stehen.
const VARIANTS: Readonly<Record<string, string>> = {
  a: '(?:a|ä|ae)',
  ä: '(?:ä|ae|a)',
  o: '(?:o|ö|oe)',
  ö: '(?:ö|oe|o)',
  u: '(?:u|ü|ue)',
  ü: '(?:ü|ue|u)',
  ß: '(?:ß|ss)',
};
/** Kürzere Wörter stecken zufällig in vielen anderen. */
const MIN_HEAD_LENGTH = 4;

/**
 * Muster für eines der Wörter, auch in der Mehrzahl und ohne Umlaute: „Mängel“ zu „Mangel“. Mit
 * `compounds` auch am Ende eines längeren Worts, denn ein „Tagesbericht“ ist ein Bericht, ein
 * „Berichtsheft“ nicht. Ohne Wörter passt das Muster nie.
 */
export function wordsPattern(words: readonly string[], compounds = false): string {
  if (words.length === 0) return '(?!)';
  const patterns = words.map((word) => {
    const letters = word
      .replace(/y$/, '\0')
      .split(/([\s._-]+)/)
      .map((part, index) => (index % 2 === 1 ? String.raw`[\s._-]+` : lettersPattern(part)))
      .join('')
      .replace('\0', '(?:y|ie)');
    const isHead = compounds && word.length >= MIN_HEAD_LENGTH;
    return `${isHead ? String.raw`\p{L}*` : ''}${letters}`;
  });
  return String.raw`(?<!\p{L})(?:${patterns.join('|')})(?:e[nrs]?|n|s|sen?)?(?!\p{L})`;
}

function lettersPattern(text: string): string {
  return [...text]
    .map((letter) => VARIANTS[letter] ?? letter.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`))
    .join('');
}
