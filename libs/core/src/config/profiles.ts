import {
  LANGUAGES,
  newVaultWords,
  parseProfileId,
  PROFILE_TEMPLATE_IDS,
  PROFILE_TEMPLATES,
  profileTerms,
  propertyName,
  t,
  vaultWords,
  type Profile,
  type ProfileFeatures,
  type ProfileTemplateId,
  type ProfileTerms,
  type Term,
} from '@mycel/i18n';
import { wordsPattern } from '../lessons/own-words';
import { reservedPropertyType } from '../properties/property-types';
import { isReservedName } from '../vault/reserved-names';

/**
 * Eigene Profile, wie sie in `.mycel/profile.json` stehen. Die Schlüssel heißen wie im Code. Was
 * fehlt, kommt aus der Vorlage; was diese Version nicht kennt, übergeht sie, denn die Datei kann
 * per Sync von einer neueren kommen.
 */

/** Ein Profil, das jemand für diesen Vault angelegt hat. */
export interface OwnProfile {
  readonly name: string;
  readonly profile: Profile;
}

/** Was an einem eigenen Profil nicht geht, mit einer Meldung für den Nutzer. */
export interface ProfileProblem {
  /** Schlüssel in der Datei. */
  readonly field:
    | 'id'
    | 'name'
    | 'template'
    | 'recognizesMeetings'
    | keyof ProfileTerms
    | keyof ProfileFeatures
    | `columns.${string}`
    | `hidden.${string}`;
  readonly message: string;
}

/** Ein Profil samt allem, was daran nicht geht. */
export interface CheckedProfile extends OwnProfile {
  readonly problems: readonly ProfileProblem[];
}

export interface RejectedProfile {
  readonly id: string;
  /** Der Name, ersatzweise die Kennung. */
  readonly name: string;
  /** Was sich davon lesen ließ, zum Bearbeiten; `null` ohne brauchbare Kennung oder Vorlage. */
  readonly draft: OwnProfile | null;
  readonly problems: readonly ProfileProblem[];
}

export interface StoredProfiles {
  /** In der Reihenfolge der Datei. */
  readonly own: readonly OwnProfile[];
  /** Einträge, die sich nicht wählen lassen. */
  readonly rejected: readonly RejectedProfile[];
  /** Frühere Fassungen und gelöschte Profile, die neueste zuerst; für `useProfile()`. */
  readonly former: readonly Profile[];
}

type JsonObject = Readonly<Record<string, unknown>>;

export const PAIRS = ['area', 'meeting', 'deadline'] as const;
export const MATERIALS = ['script', 'notes', 'summary', 'exercise'] as const;
export const FEATURES = Object.keys(PROFILE_TEMPLATES.study.features) as (keyof ProfileFeatures)[];
/** In Dateinamen oder Links nicht erlaubt; „|“ trennt auch die Spalten in „Termine“. */
const FORBIDDEN = /[\u0000-\u001f\\/:*?"<>|#^[\]]/;

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const textOf = (value: unknown) => (typeof value === 'string' ? value.normalize('NFC').trim() : '');

/** Liest die eigenen Profile aus den Rohwerten von `profile.json` und prüft sie. */
export function profilesFromJson(json: JsonObject): StoredProfiles {
  const own: OwnProfile[] = [];
  const rejected: RejectedProfile[] = [];
  for (const [id, value] of entriesOf(json['profiles'])) {
    const { problems, ...read } = readProfile(id, value);
    if (problems.length === 0) own.push(read);
    else {
      const isLost = problems.some(({ field }) => field === 'id' || field === 'template');
      rejected.push({ id, name: read.name || id, draft: isLost ? null : read, problems });
    }
  }
  // Neue Fassungen kommen hinten in die Datei.
  const former = entriesOf(json['former'])
    .reverse()
    .flatMap(([, value]) => readFormer(value));
  return { own, rejected, former };
}

export function entriesOf(value: unknown): [string, unknown][] {
  return isObject(value) ? Object.entries(value) : [];
}

export function readProfile(id: string, value: unknown): CheckedProfile {
  const json = isObject(value) ? value : {};
  const name = textOf(json['name']);
  const template = parseProfileId(json['template']);
  const base = PROFILE_TEMPLATES[template ?? 'blank'];
  const problems: ProfileProblem[] = [];
  const reject = (field: ProfileProblem['field'], message: string) =>
    problems.push({ field, message });

  if (!isObject(value)) reject('id', t('profile.notObject'));
  else {
    if (id.trim() === '' || parseProfileId(id)) reject('id', t('profile.idTaken', { id }));
    if (name === '') reject('name', t('profile.nameEmpty'));
    if (!template) {
      const templates = PROFILE_TEMPLATE_IDS.join(', ');
      reject('template', t('profile.templateUnknown', { templates }));
    }
  }
  const terms = termsFromJson(json['terms']);
  const columns = columnsFromJson(json['columns']);
  if (template) problems.push(...termProblems(template, terms, columns));

  const features: Partial<Record<keyof ProfileFeatures, boolean>> = {};
  const stored = isObject(json['features']) ? json['features'] : {};
  for (const feature of FEATURES) {
    const on = stored[feature];
    if (typeof on === 'boolean') features[feature] = on;
    else if (on !== undefined) reject(feature, t('profile.notSwitch'));
  }
  const hidden: Record<string, true> = {};
  for (const [kind, isHidden] of entriesOf(json['hidden'])) {
    if (isHidden === true) hidden[kind] = true;
    else if (isHidden !== false) reject(`hidden.${kind}`, t('profile.notSwitch'));
  }
  const recognizes = json['recognizesMeetings'];
  if (recognizes !== undefined && typeof recognizes !== 'boolean') {
    reject('recognizesMeetings', t('profile.notSwitch'));
  }
  const profile: Profile = {
    ...base,
    id,
    terms,
    ...(columns && { columns }),
    ...(Object.keys(hidden).length > 0 && { hidden }),
    features: { ...base.features, ...features },
    recognizesMeetings: typeof recognizes === 'boolean' ? recognizes : base.recognizesMeetings,
  };
  return { name, profile, problems };
}

/**
 * Eine frühere Fassung. Sie dient nur zum Lesen alter Notizen; deshalb zählt jeder brauchbare
 * Begriff, auch wenn er heute nicht mehr durchginge.
 */
function readFormer(value: unknown): Profile[] {
  if (!isObject(value)) return [];
  const template = parseProfileId(value['template']);
  const id = value['profile'];
  if (!template || typeof id !== 'string' || id === '') return [];
  // Vorlagen haben keine eigenen Begriffe; ein Eintrag sagt nur, dass sie im Einsatz war.
  if (parseProfileId(id)) return id === template ? [PROFILE_TEMPLATES[template]] : [];
  const all = Object.entries(termsFromJson(value['terms']));
  const terms = Object.fromEntries(all.filter(([, term]) => [term].flat().every(Boolean)));
  const columns = columnsFromJson(value['columns']);
  return [{ ...PROFILE_TEMPLATES[template], id, terms, ...(columns && { columns }) }];
}

/** Ein Eintrag für `former`; {@link profilesFromJson} liest ihn wieder. */
export function formerToJson({ id, template, terms, columns }: Profile): Record<string, unknown> {
  return { profile: id, template, ...(terms && { terms }), ...(columns && { columns }) };
}

/** Die Begriffe in der Datei; einer in falscher Form steht als leerer Text da. */
function termsFromJson(json: unknown): Partial<ProfileTerms> {
  const stored = isObject(json) ? json : {};
  const terms: { -readonly [Key in keyof ProfileTerms]?: ProfileTerms[Key] } = {};
  for (const key of PAIRS) {
    const value = stored[key];
    if (value === undefined) continue;
    const [one, many, ...rest] = Array.isArray(value) ? (value as readonly unknown[]) : [];
    terms[key] = rest.length > 0 ? ['', ''] : [textOf(one), textOf(many)];
  }
  for (const key of MATERIALS) if (stored[key] !== undefined) terms[key] = textOf(stored[key]);
  return terms;
}

/** Die eigenen Spalten in der Datei; `undefined` ohne eine, ein Name in falscher Form ist leer. */
function columnsFromJson(json: unknown): Profile['columns'] {
  const columns = entriesOf(json).map(([key, name]) => [key, textOf(name)]);
  return columns.length > 0 ? Object.fromEntries(columns) : undefined;
}

/**
 * Prüft eigene Begriffe und Spalten gegeneinander und gegen die der Vorlage; je Begriff höchstens
 * eine Meldung.
 */
export function termProblems(
  template: ProfileTemplateId,
  terms: Partial<ProfileTerms>,
  columns: Profile['columns'] = {},
): ProfileProblem[] {
  const problems = new Map<ProfileProblem['field'], string>();
  for (const key of PAIRS) {
    const term = terms[key];
    const problem = term && (pairProblem(term) ?? (key === 'deadline' && propertyProblem(term[0])));
    if (problem) problems.set(key, problem);
  }
  // Wie im Editor: Passt beides nicht zusammen, steht die Meldung an der eigenen Spalte darunter.
  const names: (readonly [ProfileProblem['field'], string | undefined])[] = [
    ...MATERIALS.map((key) => [key, terms[key]] as const),
    ...Object.entries(columns).map(([key, name]) => [`columns.${key}`, name] as const),
  ];
  const others = columnsBeside(template, terms);
  for (const [field, word] of names) {
    if (word === undefined) continue;
    const problem = wordProblem(word);
    if (problem) problems.set(field, problem);
    else if (others.some((other) => isSameColumn(word, other))) {
      problems.set(field, t('profile.termTaken', { word, note: newVaultWords().lessonNote }));
    }
    if (!problem) others.push(word);
  }
  return [...problems].map(([field, message]) => ({ field, message }));
}

/**
 * Spalten, die es neben denen mit eigenem Namen gibt. In jeder Sprache, denn ein Profil soll nicht
 * ungültig werden, wenn jemand die Oberfläche umstellt.
 */
function columnsBeside(template: ProfileTemplateId, terms: Partial<ProfileTerms>): string[] {
  const base = PROFILE_TEMPLATES[template];
  return LANGUAGES.flatMap((language) => {
    const { number, date, topic } = vaultWords(language, base).lessonColumns;
    const defaults = profileTerms(base, language);
    const left = MATERIALS.filter((key) => terms[key] === undefined).map((key) => defaults[key]);
    return [number, date, topic, ...left];
  });
}

/** Ob Mycel beide Namen für dieselbe Spalte hielte, etwa „Bericht“ und „Berichte“. */
function isSameColumn(a: string, b: string): boolean {
  const [one, other] = [a.toLowerCase(), b.toLowerCase()];
  const matches = (word: string, text: string) =>
    new RegExp(`^${wordsPattern([word])}$`, 'iu').test(text);
  return matches(one, other) || matches(other, one);
}

function pairProblem([one, many]: Term): string | null {
  if (one === '' || many === '') return t('profile.termPair');
  return wordProblem(one) ?? wordProblem(many);
}

function wordProblem(word: string): string | null {
  if (word === '') return t('profile.termEmpty');
  if (word.startsWith('.')) return t('profile.termHidden');
  const character = FORBIDDEN.exec(word)?.[0];
  if (character !== undefined) {
    // Zeilenumbruch und Tabulator wären in der Meldung nicht zu sehen.
    const shown = character < ' ' ? JSON.stringify(character).slice(1, -1) : character;
    return t('profile.termCharacter', { character: shown });
  }
  // Die Vorlagen „Protokoll“ und „Projekt“ kopiert Mycel unter diesem Namen in den Vault.
  if (isReservedName(word)) return t('fileActions.nameReserved', { name: word });
  return /[\p{L}\d]/u.test(word) ? null : t('profile.termWithoutLetters');
}

/** Der Stichtag wird zur Eigenschaft in „Termine“ und darf dort nichts anderes bedeuten. */
function propertyProblem(word: string): string | null {
  const property = propertyName(word);
  return reservedPropertyType(property) ? t('profile.propertyTaken', { property }) : null;
}
