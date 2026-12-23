/** Eine Karteikarte; beide Seiten sind Markdown. */
export interface Flashcard {
  readonly question: string;
  readonly answer: string;
}

const CALLOUT = /^\[!([\w-]+)\][+-]?\s*(.*)$/;
const QUESTION_TYPES: ReadonlySet<string> = new Set(['question', 'faq', 'help', 'frage', 'card']);

/**
 * Karten aus einer Notiz: Callouts mit der Frage im Titel und der Antwort in einem Callout darin.
 *
 *     > [!question] Was ist ein Projekt?
 *     > > [!success]- Antwort
 *     > > Ein einmaliges Vorhaben.
 */
export function parseFlashcardNote(text: string): Flashcard[] {
  const cards: Flashcard[] = [];
  let block: string[] = [];
  const finish = () => {
    const card = cardFrom(block);
    if (card) cards.push(card);
    block = [];
  };
  for (const line of text.split(/\r?\n/)) {
    const quoted = /^\s{0,3}>\s?(.*)$/.exec(line)?.[1];
    if (quoted === undefined) {
      finish();
      continue;
    }
    // Zwei Karten ohne Leerzeile dazwischen: Die zweite beginnt mit ihrem eigenen Callout.
    if (block.length > 0 && isQuestion(quoted)) finish();
    block.push(quoted);
  }
  finish();
  return cards;
}

function isQuestion(line: string): boolean {
  return QUESTION_TYPES.has(CALLOUT.exec(line)?.[1]?.toLowerCase() ?? '');
}

function cardFrom(block: readonly string[]): Flashcard | null {
  const [head = '', ...rest] = block;
  if (!isQuestion(head)) return null;
  const inner = rest.findIndex((line) => /^>\s?\[!/.test(line));
  // Ohne inneres Callout ist alles unter dem Titel die Antwort.
  const start = inner < 0 ? 0 : inner;
  const title = CALLOUT.exec(head)?.[2] ?? '';
  const question = [title, ...rest.slice(0, start)].join('\n').trim();
  const lines = inner < 0 ? rest : rest.slice(start + 1).map((line) => line.replace(/^>\s?/, ''));
  const answer = lines.join('\n').trim();
  return question === '' || answer === '' ? null : { question, answer };
}

/** Zeilen einer CSV-Datei mit Komma oder Semikolon, Felder wahlweise in Anführungszeichen. */
function csvRows(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  // Was außerhalb von Anführungszeichen zuerst vorkommt, trennt die Felder.
  const separator = /[,;\t]/.exec(source.replace(/"(?:[^"]|"")*"/g, ''))?.[0] ?? ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let isQuoted = false;
  const endRow = () => {
    row.push(field);
    if (row.some((value) => value.trim() !== '')) rows.push(row);
    row = [];
    field = '';
  };
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    if (isQuoted) {
      if (char !== '"') field += char;
      else if (source[index + 1] === '"') field += source[index++];
      else isQuoted = false;
    } else if (char === '"' && field.trim() === '') {
      field = '';
      isQuoted = true;
    } else if (char === separator) {
      row.push(field);
      field = '';
    } else if (char === '\n') endRow();
    else if (char !== '\r') field += char;
  }
  endRow();
  return rows;
}

/** Karten aus einer CSV-Datei: erste Spalte Frage, zweite Antwort. */
export function parseFlashcardCsv(text: string): Flashcard[] {
  const cards = csvRows(text).flatMap(([question = '', answer = '']) =>
    question.trim() === '' || answer.trim() === ''
      ? []
      : [{ question: question.trim(), answer: answer.trim() }],
  );
  const [first] = cards;
  const isHeader =
    first !== undefined &&
    /^(?:question|frage|front|vorderseite)$/i.test(first.question) &&
    /^(?:answer|antwort|back|rückseite)$/i.test(first.answer);
  return isHeader ? cards.slice(1) : cards;
}

/** Karten einer Datei nach ihrer Endung. */
export function parseDeck(path: string, text: string): Flashcard[] {
  return /\.csv$/i.test(path) ? parseFlashcardCsv(text) : parseFlashcardNote(text);
}
