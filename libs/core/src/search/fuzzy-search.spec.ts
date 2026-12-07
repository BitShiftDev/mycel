import { describe, expect, it } from 'vitest';
import {
  prepareFuzzySearch,
  prepareSimpleSearch,
  sortSearchResults,
  type SearchResultContainer,
} from './fuzzy-search';

describe('prepareFuzzySearch', () => {
  it('findet Zeichen in Reihenfolge, ohne Rücksicht auf Groß- und Kleinschreibung', () => {
    const search = prepareFuzzySearch('dno');
    expect(search('Daily Notes')?.matches).toEqual([
      [0, 1],
      [6, 8],
    ]);
    expect(search('Ordner')).toBeNull();
  });

  it('ignoriert Leerzeichen in der Anfrage', () => {
    expect(prepareFuzzySearch('daily note')('Daily Notes/2026')?.matches).toEqual([
      [0, 5],
      [6, 10],
    ]);
  });

  it('wählt zusammenhängende Treffer statt der frühesten Einzelzeichen', () => {
    // Gierig wäre "n" aus "Inbox" und "o" aus "Inbox"; besser ist das Wort "note".
    expect(prepareFuzzySearch('note')('Inbox/note')?.matches).toEqual([[6, 10]]);
  });

  it('bewertet Wortanfänge und kurze Texte höher', () => {
    const search = prepareFuzzySearch('ot');
    expect(search('Open tab')!.score).toBeGreaterThan(search('Robot')!.score);
    // Beide Wortanfänge statt "o" und "t" mitten im Wort.
    expect(search('Notiz offen teilen')!.matches).toEqual([
      [6, 7],
      [12, 13],
    ]);
    expect(prepareFuzzySearch('rp')('rp')!.score).toBeGreaterThan(
      prepareFuzzySearch('rp')('rp-lange-datei')!.score,
    );
  });

  it('erkennt Binnenmajuskeln als Wortanfang', () => {
    const search = prepareFuzzySearch('mv');
    expect(search('MarkdownView')!.score).toBeGreaterThan(search('Markdownview')!.score);
  });

  it('hebt keine Einzelbuchstaben mitten im Wort hervor', () => {
    const result = prepareFuzzySearch('dtim')('Aktive Datei im Dateimanager zeigen')!;
    for (const [start, end] of result.matches) {
      const text = 'Aktive Datei im Dateimanager zeigen';
      const atWordStart = start === 0 || text[start - 1] === ' ';
      expect(end - start > 1 || atWordStart).toBe(true);
    }
    // Ohne Rest bleibt alles stehen: kein Treffer ohne Hervorhebung.
    expect(prepareFuzzySearch('xz')('axbz')!.matches.length).toBeGreaterThan(0);
  });

  it('bevorzugt Wortanfänge vor verstreuten Zeichen mitten im Wort', () => {
    const search = prepareFuzzySearch('nn');
    // Wortanfänge (Neue Notiz) statt zweier n mitten in einem Wort.
    expect(search('Neue Notiz')!.score).toBeGreaterThan(search('Wandern')!.score);
    expect(search('Neue Notiz')!.matches).toEqual([
      [0, 1],
      [5, 6],
    ]);
  });

  it('liefert für eine leere Anfrage jeden Text ohne Treffer', () => {
    expect(prepareFuzzySearch('  ')('egal')).toEqual({ score: 0, matches: [] });
  });

  it('lehnt Anfragen ab, die länger sind als der Text', () => {
    expect(prepareFuzzySearch('abcdef')('abc')).toBeNull();
  });
});

describe('prepareSimpleSearch', () => {
  it('verlangt jedes Wort als Teilzeichenkette und markiert alle Vorkommen', () => {
    const search = prepareSimpleSearch('ab Cd');
    expect(search('xx cd ab ab')?.matches).toEqual([
      [3, 5],
      [6, 8],
      [9, 11],
    ]);
    expect(search('nur ab')).toBeNull();
  });

  it('fasst überlappende Treffer zusammen', () => {
    expect(prepareSimpleSearch('abc bcd')('abcd')?.matches).toEqual([[0, 4]]);
  });

  it('bewertet frühere Treffer höher', () => {
    const search = prepareSimpleSearch('note');
    expect(search('note x')!.score).toBeGreaterThan(search('x note')!.score);
  });
});

describe('sortSearchResults', () => {
  it('sortiert absteigend nach Bewertung und stabil bei Gleichstand', () => {
    const results: (SearchResultContainer & { id: string })[] = [
      { id: 'a', match: { score: 1, matches: [] } },
      { id: 'b', match: { score: 3, matches: [] } },
      { id: 'c', match: { score: 1, matches: [] } },
    ];
    sortSearchResults(results);
    expect(results.map((result) => result.id)).toEqual(['b', 'a', 'c']);
  });
});
