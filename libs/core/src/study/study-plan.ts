/** Eine datierte Einheit aus einem Lernplan, `- [ ] **2026-12-23 (Mi) · 70 min** — Termin 04 …`. */
export interface StudyUnit {
  /** `JJJJ-MM-TT`. */
  readonly day: string;
  /** Summe aller Angaben wie „110 min + 20 min“; `null`, wenn keine dasteht. */
  readonly minutes: number | null;
  /** Was neben Tag und Dauer in der Klammer steht, etwa „tagsüber (abends IT-Infrastruktur)“. */
  readonly detail: string;
  /** Der Inhalt als Markdown, ohne Kästchen und Datum. */
  readonly content: string;
  readonly isDone: boolean;
  /** Die ganze Aufgabe ab dem Aufzählungszeichen, wie sie in der Notiz steht. */
  readonly source: string;
  /** Bereich der Zeile in der Notiz, ab dem Aufzählungszeichen. */
  readonly from: number;
  readonly to: number;
}

const TASK = /^([ \t]*(?:>[ \t]*)*)((?:[-*+]|\d+[.)])[ \t]+\[(.)\][ \t]+(.*\S))[ \t]*$/;
const BOLD_HEAD = /^(\*\*|__)(.+?)\1\s*(.*)$/;
const DAY = /^(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\.(\d{1,2})\.(\d{4}))(?!\d)/;
const WEEKDAY =
  /^\s*[,(]?\s*(?:(?:Mo|Di|Mi|Do|Fr|Sa|So)[a-zäöü]*|(?:Tues?|Wed(?:nes)?|Thu(?:rs?)?|Sun)(?:day)?(?![a-z]))\.?\s*\)?/;
const UNIT = /(min(?:uten|utes?)?|h|hrs?|hours?|std\.?|stunden?)(?!\p{L})/u.source;
const DURATION = new RegExp(String.raw`(\d+(?:[.,]\d+)?)\s*${UNIT}`, 'giu');
const DURATIONS_AT_START = new RegExp(String.raw`^(?:\s*\+?\s*\d+(?:[.,]\d+)?\s*${UNIT})+`, 'iu');
const SEPARATOR = /^[\s·•|,;:–—-]+/;

function dayFrom(match: RegExpExecArray): string | null {
  const [, isoYear, isoMonth, isoDay, day = '', month = '', year] = match;
  const iso = isoYear
    ? `${isoYear}-${isoMonth}-${isoDay}`
    : `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  // `2026-02-31` nähme JavaScript als 3. März.
  return Number.isNaN(date.getTime()) || !date.toISOString().startsWith(iso) ? null : iso;
}

function minutesIn(text: string): number | null {
  const values = [...text.matchAll(DURATION)].map(
    ([, value = '', unit = '']) => Number(value.replace(',', '.')) * (/^min/i.test(unit) ? 1 : 60),
  );
  return values.length === 0 ? null : Math.round(values.reduce((sum, value) => sum + value, 0));
}

/** Eine Aufgabe, die mit einem Datum beginnt; `null` bei allen anderen. */
function parseTask(task: string): Omit<StudyUnit, 'isDone' | 'source' | 'from' | 'to'> | null {
  const bold = BOLD_HEAD.exec(task);
  // Ohne Fettdruck endet der Kopf am ersten Gedankenstrich.
  const dash = task.search(/\s[–—]\s/);
  const head = bold?.[2] ?? (dash < 0 ? task : task.slice(0, dash));
  const content = bold?.[3] ?? (dash < 0 ? '' : task.slice(dash));
  const match = DAY.exec(head);
  const day = match && dayFrom(match);
  if (!day) return null;
  const rest = head.slice(match[0].length).replace(WEEKDAY, '').replace(SEPARATOR, '');
  const minutes = minutesIn(rest);
  const detail = rest.replace(DURATIONS_AT_START, '').replace(SEPARATOR, '').trim();
  return { day, minutes, detail, content: content.replace(SEPARATOR, '').trim() };
}

/** Alle datierten Einheiten eines Lernplans, in der Reihenfolge der Notiz. */
export function parseStudyPlan(text: string): StudyUnit[] {
  const units: StudyUnit[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const [, indent = '', source = '', mark, task = ''] = TASK.exec(line.replace(/\r$/, '')) ?? [];
    const unit = source === '' ? null : parseTask(task);
    if (unit) {
      const from = offset + indent.length;
      units.push({ ...unit, isDone: mark !== ' ', source, from, to: from + source.length });
    }
    offset += line.length + 1;
  }
  return units;
}

/** Beginnt eine Aufgabe mit einem Datum? Dann gehört sie in einem Lernplan zu „Heute lernen“. */
export function isStudyTask(text: string): boolean {
  return parseTask(text) !== null;
}

/** In „Archiv“, „_Archiv“ und „Archive“ liegen abgelöste Fassungen. */
function isArchived(path: string): boolean {
  return path.split('/').some((part) => /^_?archive?$/i.test(part));
}

/** Notizen wie `Klausur/Lernplan Projektmanagement.md` oder `Study plan.md`. */
export function isStudyPlanPath(path: string): boolean {
  return (
    /(?:^|\/)(?:Lernplan|Study[ _-]?plan)(?:[ _-][^/]*)?\.md$/i.test(path) && !isArchived(path)
  );
}

/** Karteikarten: Dateien, die so heißen oder in einem Ordner „Karteikarten“ liegen, auch „Flashcards“. */
export function isDeckPath(path: string): boolean {
  return (
    /(?:^|\/)(?:Karteikarten|Flashcards)(?:[ _-][^/]*)?(?:\/[^/]+)?\.(?:md|csv)$/i.test(path) &&
    !isArchived(path)
  );
}

/** Zu jeder Karteikarten-Datei nur eine Fassung: Das CSV neben der Notiz ist nur ihr Export. */
export function deckPaths(paths: readonly string[]): string[] {
  const decks = paths.filter(isDeckPath);
  const notes = new Set(
    decks.filter((path) => /\.md$/i.test(path)).map((path) => path.slice(0, -3)),
  );
  return decks.filter((path) => /\.md$/i.test(path) || !notes.has(path.slice(0, -4)));
}
