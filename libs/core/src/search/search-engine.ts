import type { CachedMetadata, Pos } from '../metadata/cached-metadata';
import { getAllTags } from '../metadata/frontmatter-values';
import {
  parseSearchQuery,
  type SearchField,
  type SearchNode,
  type SearchRegion,
} from './search-query';

/** Bereich im Text, Ende exklusiv, in UTF-16-Einheiten ab Dateianfang. */
export type TextRange = readonly [from: number, to: number];

export interface SearchOptions {
  /** Groß- und Kleinschreibung beachten, solange die Abfrage nichts anderes sagt. */
  readonly matchCase?: boolean;
  /** Höchstens so viele Textstellen je Datei; Standard 20. Die Trefferzahl zählt alle. */
  readonly maxExcerpts?: number;
}

/** Eine Textstelle mit Treffern: eine Zeile oder ein Ausschnitt daraus. */
export interface SearchExcerpt {
  /** Stelle des ersten Zeichens von `text` in der Notiz. */
  readonly offset: number;
  readonly text: string;
  /** Treffer relativ zu `text`. */
  readonly matches: readonly TextRange[];
  /** Ob vor bzw. nach dem Ausschnitt noch Text der Zeile steht. */
  readonly clippedStart: boolean;
  readonly clippedEnd: boolean;
  /** Seite ab 1, nur bei Dateien mit Seiten ({@link SearchEngine.setPages}). */
  readonly page?: number;
}

/** Eine Notiz oder ein PDF, worauf die Abfrage passt. */
export interface SearchHit {
  readonly path: string;
  /** Treffer im Inhalt; 0, wenn etwa nur der Dateiname passt. */
  readonly matchCount: number;
  readonly excerpts: readonly SearchExcerpt[];
}

interface IndexedNote {
  path: string;
  /** Dateiname mit Endung. */
  name: string;
  /** Dateiname ohne Endung, wie ihn Listen zeigen. */
  basename: string;
  text: string;
  /** Kleingeschrieben, wenn das die Länge nicht ändert; sonst passen Offsets nicht. */
  lower: string | null;
  cache: CachedMetadata | null;
  /** Jede Zeile ist eine Seite. */
  paged?: boolean;
  lineStarts?: number[];
  tags?: string[];
}

interface Context {
  readonly field: SearchField;
  readonly matchCase: boolean;
  /** Bereich im Inhalt, auf den die Suche gerade beschränkt ist; `null` heißt ganze Notiz. */
  readonly range: TextRange | null;
}

interface Outcome {
  readonly ok: boolean;
  readonly ranges: readonly TextRange[];
}

const NO_MATCH: Outcome = { ok: false, ranges: [] };
const DEFAULT_MAX_EXCERPTS = 20;
/** Längere Zeilen werden um die Treffer herum gekürzt. */
const MAX_EXCERPT_LENGTH = 240;

/**
 * Zeichen ohne Bedeutung außerhalb der Schrift des PDF: Formeln belegen oft private Codepunkte, die
 * in jeder anderen Schrift als Kästchen erscheinen.
 */
const UNREADABLE = /[\p{Co}\p{Cn}\p{Cs}\p{Cc}\ufffd]+/gu;
/** Kursive und fette Formelbuchstaben wie „𝑥“; kaum eine Schrift hat sie, und niemand tippt sie. */
const MATH_LETTERS = /[\u{1d400}-\u{1d7ff}]+/gu;

/** Text einer PDF-Seite in einer Zeile, ohne Zeichen, die sich nicht darstellen lassen. */
function readablePage(page: string): string {
  return page
    .replace(MATH_LETTERS, (letters) => letters.normalize('NFKC'))
    .replace(UNREADABLE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const CONTEXT_BEFORE = 60;

function nameParts(path: string): { name: string; basename: string } {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return { name, basename: dot > 0 ? name.slice(0, dot) : name };
}

function lowerIfSafe(text: string): string | null {
  const lower = text.toLowerCase();
  return lower.length === text.length ? lower : null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeTag(tag: string): string {
  return tag.replace(/^#/, '').toLowerCase();
}

function rangeOf(position: Pos): TextRange {
  return [position.start.offset, position.end.offset];
}

/** Schnittmenge zweier Bereiche oder `null`. */
function intersect(a: TextRange, b: TextRange | null): TextRange | null {
  if (!b) return a;
  const from = Math.max(a[0], b[0]);
  const to = Math.min(a[1], b[1]);
  return from < to ? [from, to] : null;
}

/** Sortiert und verschmilzt überlappende Bereiche. */
function mergeRanges(ranges: readonly TextRange[]): TextRange[] {
  // Ein einzelner Begriff liefert schon sortierte Bereiche; dann entfällt das Sortieren.
  const isSorted = ranges.every((range, index) => index === 0 || ranges[index - 1]![0] <= range[0]);
  const sorted = isSorted ? ranges : [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const [from, to] of sorted) {
    const last = merged.at(-1);
    if (last && from < last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

/** Werte einer Eigenschaft als Texte; Listen elementweise, Schlüssel ohne Rücksicht auf Groß-/Kleinschreibung. */
function propertyValues(cache: CachedMetadata | null, name: string): string[] | null {
  const frontmatter = cache?.frontmatter;
  if (!frontmatter) return null;
  const wanted = name.toLowerCase();
  const key = Object.keys(frontmatter).find((candidate) => candidate.toLowerCase() === wanted);
  if (key === undefined) return null;
  const value = frontmatter[key];
  const values = Array.isArray(value) ? value : [value];
  return values.map((item) =>
    typeof item === 'string' ? item : item === null ? '' : JSON.stringify(item),
  );
}

/**
 * Volltextsuche über alle Notizen (Bauplan 5, P2) mit der Abfragesprache aus
 * {@link parseSearchQuery}. Läuft im Index-Worker; der Renderer füttert sie mit Text und
 * Metadaten jeder Notiz, sobald der {@link MetadataCache} sie gelesen hat.
 *
 * Gesucht wird direkt im Text im Speicher, ohne Wortindex: Teilwörter sollen wie gewohnt
 * treffen, und ein Durchlauf über einige zehn Megabyte Text bleibt im Budget von 100 ms
 * (Bauplan 10, Schritt 5). Abweichung von Bauplan 8 (SQLite FTS5): Ein Wortindex lohnt erst,
 * wenn Messungen an großen Vaults das Budget reißen; dann filtert er hier nur Kandidaten vor.
 */
export class SearchEngine {
  private readonly notes = new Map<string, IndexedNote>();
  private regexCache = new Map<string, RegExp>();

  get size(): number {
    return this.notes.size;
  }

  /** Nimmt eine Notiz auf oder ersetzt sie. */
  set(path: string, text: string, cache: CachedMetadata | null): void {
    this.notes.set(path, { path, ...nameParts(path), text, lower: lowerIfSafe(text), cache });
  }

  /**
   * Nimmt eine Datei mit Seiten auf, etwa ein PDF. Je Seite steht eine Zeile im Text: So trifft
   * eine Wortfolge auch über den Zeilenumbruch auf der Seite hinweg, jede Textstelle gehört zu
   * genau einer Seite, und `line:` sucht innerhalb einer Seite.
   */
  setPages(path: string, pages: readonly string[]): void {
    this.set(path, pages.map(readablePage).join('\n'), null);
    this.notes.get(path)!.paged = true;
  }

  delete(path: string): void {
    this.notes.delete(path);
  }

  rename(from: string, to: string): void {
    const note = this.notes.get(from);
    if (!note) return;
    this.notes.delete(from);
    this.notes.set(to, { ...note, path: to, ...nameParts(to) });
  }

  clear(): void {
    this.notes.clear();
  }

  /**
   * Notizen, auf die die Abfrage passt, nach Pfad sortiert. Wirft `SearchQueryError` bei einem
   * Syntaxfehler; eine leere Abfrage findet nichts.
   */
  search(query: string, options: SearchOptions = {}): SearchHit[] {
    const root = parseSearchQuery(query);
    if (!root) return [];
    this.regexCache = new Map();
    const context: Context = {
      field: { kind: 'default' },
      matchCase: options.matchCase ?? false,
      range: null,
    };
    const maxExcerpts = options.maxExcerpts ?? DEFAULT_MAX_EXCERPTS;
    const hits: SearchHit[] = [];
    for (const note of this.notes.values()) {
      const outcome = this.evaluate(root, note, context);
      if (!outcome.ok) continue;
      const ranges = mergeRanges(outcome.ranges);
      hits.push({
        path: note.path,
        matchCount: ranges.length,
        excerpts: this.excerpts(note, ranges, maxExcerpts),
      });
    }
    return hits.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }

  private evaluate(node: SearchNode, note: IndexedNote, context: Context): Outcome {
    switch (node.kind) {
      case 'and': {
        const ranges: TextRange[] = [];
        for (const child of node.children) {
          const outcome = this.evaluate(child, note, context);
          if (!outcome.ok) return NO_MATCH;
          ranges.push(...outcome.ranges);
        }
        return { ok: true, ranges };
      }
      case 'or': {
        let ok = false;
        const ranges: TextRange[] = [];
        for (const child of node.children) {
          const outcome = this.evaluate(child, note, context);
          if (!outcome.ok) continue;
          ok = true;
          ranges.push(...outcome.ranges);
        }
        return ok ? { ok, ranges } : NO_MATCH;
      }
      case 'not':
        return { ok: !this.evaluate(node.child, note, context).ok, ranges: [] };
      case 'case':
        return this.evaluate(node.child, note, { ...context, matchCase: node.matchCase });
      case 'field':
        return this.evaluate(node.child, note, { ...context, field: node.field });
      case 'region':
        return this.evaluateRegion(node.region, node.child, note, context);
      case 'has-property':
        return { ok: propertyValues(note.cache, node.name) !== null, ranges: [] };
      case 'text':
        return this.matchTerm(note, context, {
          find: (text, lower, from, to) =>
            this.findText(text, lower, node.value, context.matchCase, from, to),
          test: (value) =>
            context.matchCase
              ? value.includes(node.value)
              : value.toLowerCase().includes(node.value.toLowerCase()),
          tag: (tag) => {
            const wanted = normalizeTag(node.value);
            return tag === wanted || tag.startsWith(`${wanted}/`);
          },
        });
      case 'regex': {
        const global = this.regex(node.source, context.matchCase, true);
        const single = this.regex(node.source, context.matchCase, false);
        return this.matchTerm(note, context, {
          find: (text, _lower, from, to) => this.findRegex(text, global, from, to),
          test: (value) => single.test(value),
          tag: (tag) => single.test(tag),
        });
      }
    }
  }

  /** Ein Begriff im aktuellen Feld: Inhalt, Name, Pfad, Tags oder Eigenschaft. */
  private matchTerm(
    note: IndexedNote,
    context: Context,
    matcher: {
      find(text: string, lower: string | null, from: number, to: number): TextRange[];
      test(value: string): boolean;
      tag(normalizedTag: string): boolean;
    },
  ): Outcome {
    const { field, range } = context;
    switch (field.kind) {
      case 'default':
      case 'content': {
        const [from, to] = range ?? [0, note.text.length];
        const ranges = matcher.find(note.text, note.lower, from, to);
        if (ranges.length > 0) return { ok: true, ranges };
        // Ohne Beschränkung auf einen Bereich passt ein Begriff auch auf den Notiznamen.
        const byName = field.kind === 'default' && range === null && matcher.test(note.basename);
        return byName ? { ok: true, ranges: [] } : NO_MATCH;
      }
      case 'file':
        return matcher.test(note.name) ? { ok: true, ranges: [] } : NO_MATCH;
      case 'path':
        return matcher.test(note.path) ? { ok: true, ranges: [] } : NO_MATCH;
      case 'tag': {
        const ranges: TextRange[] = [];
        for (const tag of note.cache?.tags ?? []) {
          const tagRange = intersect(rangeOf(tag.position), range);
          if (tagRange && matcher.tag(normalizeTag(tag.tag))) ranges.push(tagRange);
        }
        if (ranges.length > 0) return { ok: true, ranges };
        // Tags aus der Frontmatter haben keine Stelle im Text.
        const inFrontmatter = range === null && this.tagsOf(note).some(matcher.tag);
        return inFrontmatter ? { ok: true, ranges: [] } : NO_MATCH;
      }
      case 'property': {
        const values = propertyValues(note.cache, field.name);
        return values?.some((value) => matcher.test(value)) ? { ok: true, ranges: [] } : NO_MATCH;
      }
    }
  }

  /** Mindestens ein Bereich der Art, in dem der Operand ganz passt; Treffer aus allen solchen. */
  private evaluateRegion(
    region: SearchRegion,
    child: SearchNode,
    note: IndexedNote,
    context: Context,
  ): Outcome {
    let ok = false;
    const ranges: TextRange[] = [];
    for (const candidate of this.regions(note, region)) {
      const clipped = intersect(candidate, context.range);
      if (!clipped) continue;
      const outcome = this.evaluate(child, note, { ...context, range: clipped });
      if (!outcome.ok) continue;
      ok = true;
      ranges.push(...outcome.ranges);
    }
    return ok ? { ok, ranges } : NO_MATCH;
  }

  private regions(note: IndexedNote, region: SearchRegion): TextRange[] {
    const whole: TextRange = [0, note.text.length];
    switch (region) {
      case 'line': {
        const starts = this.lineStarts(note);
        return starts.map((start, index) => [start, this.lineEnd(note, starts, index)]);
      }
      case 'block': {
        const sections = note.cache?.sections;
        return sections ? sections.map((section) => rangeOf(section.position)) : [whole];
      }
      case 'section': {
        // Ein Abschnitt reicht von einer Überschrift bis zur nächsten, gleich welcher Ebene.
        const starts = (note.cache?.headings ?? []).map((h) => h.position.start.offset);
        const bounds = [0, ...starts.filter((start) => start > 0), note.text.length];
        return bounds.slice(0, -1).map((start, index) => [start, bounds[index + 1]!]);
      }
      case 'task':
      case 'task-todo':
      case 'task-done':
        return (note.cache?.listItems ?? [])
          .filter((item) => {
            if (item.task === undefined) return false;
            if (region === 'task-todo') return item.task === ' ';
            if (region === 'task-done') return item.task !== ' ';
            return true;
          })
          .map((item) => rangeOf(item.position));
    }
  }

  private findText(
    text: string,
    lower: string | null,
    needle: string,
    matchCase: boolean,
    from: number,
    to: number,
  ): TextRange[] {
    if (!matchCase && lower === null) {
      return this.findRegex(text, this.regex(escapeRegExp(needle), false, true), from, to);
    }
    const haystack = matchCase ? text : lower!;
    const wanted = matchCase ? needle : needle.toLowerCase();
    const ranges: TextRange[] = [];
    if (wanted === '') return ranges;
    let index = haystack.indexOf(wanted, from);
    while (index !== -1 && index + wanted.length <= to) {
      ranges.push([index, index + wanted.length]);
      index = haystack.indexOf(wanted, index + wanted.length);
    }
    return ranges;
  }

  private findRegex(text: string, regex: RegExp, from: number, to: number): TextRange[] {
    const ranges: TextRange[] = [];
    regex.lastIndex = from;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null && match.index < to) {
      const end = match.index + match[0].length;
      if (match[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      if (end <= to) ranges.push([match.index, end]);
    }
    return ranges;
  }

  /** Kompiliert einmal je Suche; `m`, damit `^` und `$` auch in Zeilen-Operanden greifen. */
  private regex(source: string, matchCase: boolean, global: boolean): RegExp {
    const flags = `${global ? 'g' : ''}mu${matchCase ? '' : 'i'}`;
    const key = `${flags}/${source}`;
    let regex = this.regexCache.get(key);
    if (!regex) {
      regex = new RegExp(source, flags);
      this.regexCache.set(key, regex);
    }
    return regex;
  }

  private tagsOf(note: IndexedNote): string[] {
    note.tags ??= note.cache ? (getAllTags(note.cache) ?? []).map(normalizeTag) : [];
    return note.tags;
  }

  private lineStarts(note: IndexedNote): number[] {
    if (!note.lineStarts) {
      const starts = [0];
      for (let index = note.text.indexOf('\n'); index !== -1;) {
        starts.push(index + 1);
        index = note.text.indexOf('\n', index + 1);
      }
      note.lineStarts = starts;
    }
    return note.lineStarts;
  }

  private lineEnd(note: IndexedNote, starts: number[], index: number): number {
    const next = starts[index + 1];
    if (next === undefined) return note.text.length;
    return note.text.charAt(next - 2) === '\r' ? next - 2 : next - 1;
  }

  /** Index der Zeile, in der `offset` liegt (binäre Suche). */
  private lineIndexAt(starts: number[], offset: number): number {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  /** Fasst Treffer zeilenweise zu Textstellen zusammen; lange Zeilen um die Treffer gekürzt. */
  private excerpts(note: IndexedNote, ranges: TextRange[], max: number): SearchExcerpt[] {
    const starts = this.lineStarts(note);
    const excerpts: SearchExcerpt[] = [];
    let index = 0;
    while (index < ranges.length && excerpts.length < max) {
      const line = this.lineIndexAt(starts, ranges[index]![0]);
      const lineStart = starts[line]!;
      let lineEnd = this.lineEnd(note, starts, line);
      const group: TextRange[] = [];
      // Der erste Treffer gehört immer dazu, auch wenn er auf dem Zeilenumbruch selbst liegt.
      while (index < ranges.length && (group.length === 0 || ranges[index]![0] < lineEnd)) {
        const range = ranges[index++]!;
        group.push(range);
        // Ein Treffer über mehrere Zeilen nimmt die Zeilen bis zu seinem Ende mit.
        if (range[1] > lineEnd) {
          lineEnd = this.lineEnd(note, starts, this.lineIndexAt(starts, range[1] - 1));
        }
      }
      let from = lineStart;
      let to = lineEnd;
      if (to - from > MAX_EXCERPT_LENGTH) {
        from = Math.max(lineStart, group[0]![0] - CONTEXT_BEFORE);
        to = Math.min(lineEnd, from + MAX_EXCERPT_LENGTH);
      }
      excerpts.push({
        offset: from,
        text: note.text.slice(from, to),
        matches: group
          .filter(([start]) => start < to)
          .map(([start, end]) => [start - from, Math.min(end, to) - from] as const),
        clippedStart: from > lineStart,
        clippedEnd: to < lineEnd,
        ...(note.paged ? { page: line + 1 } : {}),
      });
    }
    return excerpts;
  }
}
