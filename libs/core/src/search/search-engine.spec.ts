import { describe, expect, it } from 'vitest';
import type { CachedMetadata, Pos } from '../metadata/cached-metadata';
import { SearchEngine, type SearchHit } from './search-engine';
import { SearchQueryError } from './search-query';

/** Bereich nur mit Offsets; Zeile und Spalte braucht die Suche nicht. */
function pos(text: string, part: string, from = 0): Pos {
  const start = text.indexOf(part, from);
  if (start === -1) throw new Error(`"${part}" fehlt im Text`);
  return {
    start: { line: 0, col: 0, offset: start },
    end: { line: 0, col: 0, offset: start + part.length },
  };
}

function paths(hits: SearchHit[]): string[] {
  return hits.map((hit) => hit.path);
}

/** Treffer als Text, damit Erwartungen lesbar bleiben. */
function matchedTexts(hit: SearchHit | undefined): string[] {
  return (hit?.excerpts ?? []).flatMap((excerpt) =>
    excerpt.matches.map(([from, to]) => excerpt.text.slice(from, to)),
  );
}

describe('SearchEngine', () => {
  function engineWithNotes(): SearchEngine {
    const engine = new SearchEngine();
    engine.set('Rezepte/Brot.md', 'Sauerteig ansetzen\nMehl und Wasser mischen', null);
    engine.set('Arbeit/Treffen.md', 'Treffen mit dem Team\nAgenda: Mehl bestellen', null);
    engine.set('Tagebuch.md', 'Heute war ein guter Tag.', null);
    return engine;
  }

  it('findet Teilwörter ohne Rücksicht auf Groß- und Kleinschreibung', () => {
    const hits = engineWithNotes().search('mehl');
    expect(paths(hits)).toEqual(['Arbeit/Treffen.md', 'Rezepte/Brot.md']);
    expect(matchedTexts(hits[1])).toEqual(['Mehl']);
    expect(hits[1]?.excerpts[0]).toMatchObject({
      offset: 19,
      text: 'Mehl und Wasser mischen',
      matches: [[0, 4]],
    });
  });

  it('beachtet die Schreibweise mit match-case oder der Option', () => {
    const engine = engineWithNotes();
    expect(paths(engine.search('match-case:mehl'))).toEqual([]);
    expect(paths(engine.search('mehl', { matchCase: true }))).toEqual([]);
    expect(paths(engine.search('ignore-case:mehl', { matchCase: true }))).toHaveLength(2);
  });

  it('verknüpft mit UND, OR und Verneinung', () => {
    const engine = engineWithNotes();
    expect(paths(engine.search('mehl wasser'))).toEqual(['Rezepte/Brot.md']);
    expect(paths(engine.search('wasser OR agenda'))).toEqual([
      'Arbeit/Treffen.md',
      'Rezepte/Brot.md',
    ]);
    expect(paths(engine.search('mehl -team'))).toEqual(['Rezepte/Brot.md']);
    expect(paths(engine.search('-mehl'))).toEqual(['Tagebuch.md']);
  });

  it('trifft ohne Operator auch den Notiznamen, mit file: und path: nur diesen', () => {
    const engine = engineWithNotes();
    const hit = engine.search('tagebuch')[0];
    expect(hit).toEqual({ path: 'Tagebuch.md', matchCount: 0, excerpts: [] });
    expect(paths(engine.search('file:.md'))).toHaveLength(3);
    expect(paths(engine.search('file:treffen'))).toEqual(['Arbeit/Treffen.md']);
    expect(paths(engine.search('path:rezepte/'))).toEqual(['Rezepte/Brot.md']);
    expect(paths(engine.search('content:tagebuch'))).toEqual([]);
  });

  it('findet Phrasen und reguläre Ausdrücke', () => {
    const engine = engineWithNotes();
    expect(paths(engine.search('"guter tag"'))).toEqual(['Tagebuch.md']);
    expect(paths(engine.search('"tag gut"'))).toEqual([]);
    const hits = engine.search('/^mehl \\w+/');
    expect(matchedTexts(hits[0])).toEqual(['Mehl und']);
  });

  it('meldet Syntaxfehler und findet bei leerer Abfrage nichts', () => {
    expect(() => engineWithNotes().search('/[/')).toThrow(SearchQueryError);
    expect(engineWithNotes().search('  ')).toEqual([]);
  });

  it('verlangt bei line: alle Begriffe in derselben Zeile', () => {
    const engine = engineWithNotes();
    expect(paths(engine.search('line:(mehl wasser)'))).toEqual(['Rezepte/Brot.md']);
    expect(paths(engine.search('line:(sauerteig wasser)'))).toEqual([]);
    expect(paths(engine.search('line:(mehl -wasser)'))).toEqual(['Arbeit/Treffen.md']);
  });

  it('kennt Blöcke, Abschnitte und Aufgaben aus den Metadaten', () => {
    const text = '# Einkauf\n\n- [ ] Mehl holen\n- [x] Hefe holen\n\n# Backen\n\nMehl sieben';
    const metadata: CachedMetadata = {
      headings: [
        { heading: 'Einkauf', level: 1, position: pos(text, '# Einkauf') },
        { heading: 'Backen', level: 1, position: pos(text, '# Backen') },
      ],
      sections: [
        { type: 'heading', position: pos(text, '# Einkauf') },
        { type: 'list', position: pos(text, '- [ ] Mehl holen\n- [x] Hefe holen') },
        { type: 'heading', position: pos(text, '# Backen') },
        { type: 'paragraph', position: pos(text, 'Mehl sieben') },
      ],
      listItems: [
        { task: ' ', parent: -2, position: pos(text, '- [ ] Mehl holen') },
        { task: 'x', parent: -2, position: pos(text, '- [x] Hefe holen') },
      ],
    };
    const engine = new SearchEngine();
    engine.set('Backen.md', text, metadata);

    expect(matchedTexts(engine.search('task:mehl')[0])).toEqual(['Mehl']);
    expect(engine.search('task-done:mehl')).toEqual([]);
    expect(matchedTexts(engine.search('task-done:holen')[0])).toEqual(['holen']);
    expect(engine.search('block:(mehl hefe)')).toHaveLength(1);
    expect(engine.search('block:(sieben hefe)')).toEqual([]);
    expect(engine.search('section:(einkauf hefe)')).toHaveLength(1);
    expect(engine.search('section:(einkauf sieben)')).toEqual([]);
  });

  it('sucht Tags im Index samt Untertags, nicht im Text', () => {
    const text = '---\ntags: [projekt]\n---\nMehr zu #arbeit/alpha und #Arbeitszeit';
    const engine = new SearchEngine();
    engine.set('Notiz.md', text, {
      frontmatter: { tags: ['projekt'] },
      tags: [
        { tag: '#arbeit/alpha', position: pos(text, '#arbeit/alpha') },
        { tag: '#Arbeitszeit', position: pos(text, '#Arbeitszeit') },
      ],
    });

    expect(matchedTexts(engine.search('tag:#arbeit')[0])).toEqual(['#arbeit/alpha']);
    expect(matchedTexts(engine.search('tag:arbeitszeit')[0])).toEqual(['#Arbeitszeit']);
    expect(engine.search('tag:#arbeit/al')).toEqual([]);
    expect(engine.search('tag:projekt')).toHaveLength(1);
    expect(engine.search('tag:/^arbeit\\//')).toHaveLength(1);
  });

  it('prüft Eigenschaften auf Vorhandensein und Wert', () => {
    const engine = new SearchEngine();
    engine.set('a.md', '', { frontmatter: { Status: 'Entwurf', autoren: ['Ada', 'Grace'] } });
    engine.set('b.md', '', { frontmatter: { status: 'fertig' } });
    engine.set('c.md', '', null);

    expect(paths(engine.search('[status]'))).toEqual(['a.md', 'b.md']);
    expect(paths(engine.search('[status:entwurf]'))).toEqual(['a.md']);
    expect(paths(engine.search('[status:entwurf OR fertig]'))).toEqual(['a.md', 'b.md']);
    expect(paths(engine.search('[autoren:grace]'))).toEqual(['a.md']);
    expect(paths(engine.search('-[status]'))).toEqual(['c.md']);
  });

  it('folgt Umbenennen und Löschen', () => {
    const engine = engineWithNotes();
    engine.rename('Tagebuch.md', 'Archiv/Journal.md');
    expect(paths(engine.search('guter'))).toEqual(['Archiv/Journal.md']);
    expect(paths(engine.search('file:journal'))).toEqual(['Archiv/Journal.md']);
    engine.delete('Archiv/Journal.md');
    expect(engine.search('guter')).toEqual([]);
    expect(engine.size).toBe(2);
    engine.clear();
    expect(engine.size).toBe(0);
  });

  it('kürzt lange Zeilen um den Treffer und begrenzt die Textstellen', () => {
    const engine = new SearchEngine();
    const long = `${'a'.repeat(500)} Ziel ${'b'.repeat(500)}`;
    engine.set('lang.md', `${long}\nZiel\nZiel\nZiel`, null);

    const [hit] = engine.search('ziel', { maxExcerpts: 2 });
    expect(hit?.matchCount).toBe(4);
    expect(hit?.excerpts).toHaveLength(2);
    const first = hit!.excerpts[0]!;
    expect(first.clippedStart).toBe(true);
    expect(first.clippedEnd).toBe(true);
    expect(first.text.length).toBeLessThanOrEqual(240);
    expect(matchedTexts(hit).slice(0, 1)).toEqual(['Ziel']);
    expect(first.offset + first.matches[0]![0]).toBe(501);
  });

  it('fasst mehrere Treffer einer Zeile zu einer Textstelle zusammen', () => {
    const engine = new SearchEngine();
    engine.set('x.md', 'eins zwei eins\r\nzwei', null);
    const [hit] = engine.search('eins OR zwei');
    expect(hit?.excerpts.map((excerpt) => excerpt.text)).toEqual(['eins zwei eins', 'zwei']);
    expect(matchedTexts(hit)).toEqual(['eins', 'zwei', 'eins', 'zwei']);
  });

  it('hält Offsets richtig, wenn Kleinschreibung die Länge ändert', () => {
    const engine = new SearchEngine();
    engine.set('x.md', 'İstanbul und Ziel', null);
    const [hit] = engine.search('ziel');
    expect(matchedTexts(hit)).toEqual(['Ziel']);
  });

  it('nennt bei Dateien mit Seiten die Seite jeder Textstelle', () => {
    const engine = new SearchEngine();
    engine.setPages('Skript.pdf', ['Titel', 'Ein Hypervisor\n teilt Hardware', '', 'Hypervisor']);
    const [hit] = engine.search('hypervisor');
    expect(hit?.matchCount).toBe(2);
    expect(hit?.excerpts.map(({ page, text }) => [page, text])).toEqual([
      [2, 'Ein Hypervisor teilt Hardware'],
      [4, 'Hypervisor'],
    ]);
    // Eine Wortgruppe findet auch, was auf der Seite über das Zeilenende läuft.
    expect(paths(engine.search('"hypervisor teilt"'))).toEqual(['Skript.pdf']);

    engine.set('Notiz.md', 'Hypervisor', null);
    expect(engine.search('file:notiz hypervisor')[0]?.excerpts[0]).not.toHaveProperty('page');
  });

  it('lässt in Dateien mit Seiten Zeichen weg, die nur die Schrift des PDF kennt', () => {
    const engine = new SearchEngine();
    engine.setPages('Skript.pdf', ['Die Summe \uf0e5\uf0e5 von 𝑥\u0001 und 𝟐\ufffd ergibt ∑ α²']);
    const [hit] = engine.search('summe');
    expect(hit?.excerpts[0]?.text).toBe('Die Summe von x und 2 ergibt ∑ α²');
  });
});
