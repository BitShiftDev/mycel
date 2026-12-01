import { describe, expect, it } from 'vitest';
import { parseSearchQuery, SearchQueryError } from './search-query';

const text = (value: string) => ({ kind: 'text', value });

describe('parseSearchQuery', () => {
  it('liefert für leere Abfragen null', () => {
    expect(parseSearchQuery('')).toBeNull();
    expect(parseSearchQuery('   ')).toBeNull();
    expect(parseSearchQuery('()')).toBeNull();
  });

  it('verknüpft Wörter nebeneinander mit UND', () => {
    expect(parseSearchQuery('treffen arbeit')).toEqual({
      kind: 'and',
      children: [text('treffen'), text('arbeit')],
    });
  });

  it('kennt OR nur in Großbuchstaben und als eigenes Wort', () => {
    expect(parseSearchQuery('a OR b c')).toEqual({
      kind: 'or',
      children: [text('a'), { kind: 'and', children: [text('b'), text('c')] }],
    });
    expect(parseSearchQuery('a or b')).toEqual({
      kind: 'and',
      children: [text('a'), text('or'), text('b')],
    });
    expect(parseSearchQuery('ORANGE')).toEqual(text('ORANGE'));
  });

  it('liest Phrasen, Verneinung und Gruppen', () => {
    expect(parseSearchQuery('"genau so" -(x OR y)')).toEqual({
      kind: 'and',
      children: [
        text('genau so'),
        { kind: 'not', child: { kind: 'or', children: [text('x'), text('y')] } },
      ],
    });
    expect(parseSearchQuery('"mit \\" Zeichen"')).toEqual(text('mit " Zeichen'));
    expect(parseSearchQuery('a - b')).toEqual({
      kind: 'and',
      children: [text('a'), text('-'), text('b')],
    });
  });

  it('liest Operatoren mit Wort, Phrase oder Gruppe als Operand', () => {
    expect(parseSearchQuery('path:"Projekte/Alpha" tag:#arbeit')).toEqual({
      kind: 'and',
      children: [
        { kind: 'field', field: { kind: 'path' }, child: text('Projekte/Alpha') },
        { kind: 'field', field: { kind: 'tag' }, child: text('#arbeit') },
      ],
    });
    expect(parseSearchQuery('line:(a -b)')).toEqual({
      kind: 'region',
      region: 'line',
      child: { kind: 'and', children: [text('a'), { kind: 'not', child: text('b') }] },
    });
    expect(parseSearchQuery('match-case:Mycel')).toEqual({
      kind: 'case',
      matchCase: true,
      child: text('Mycel'),
    });
    expect(parseSearchQuery('task-todo:einkaufen')).toEqual({
      kind: 'region',
      region: 'task-todo',
      child: text('einkaufen'),
    });
  });

  it('lässt unbekannte Operatoren und solche ohne Operand als Wort stehen', () => {
    expect(parseSearchQuery('https://beispiel.de')).toEqual(text('https://beispiel.de'));
    expect(parseSearchQuery('file:')).toEqual(text('file:'));
  });

  it('liest Eigenschaften mit und ohne Wert', () => {
    expect(parseSearchQuery('[status]')).toEqual({ kind: 'has-property', name: 'status' });
    expect(parseSearchQuery('[status:Entwurf OR fertig]')).toEqual({
      kind: 'field',
      field: { kind: 'property', name: 'status' },
      child: { kind: 'or', children: [text('Entwurf'), text('fertig')] },
    });
  });

  it('liest reguläre Ausdrücke und meldet ungültige', () => {
    expect(parseSearchQuery('/\\d{4}-\\d{2}/')).toEqual({ kind: 'regex', source: '\\d{4}-\\d{2}' });
    expect(parseSearchQuery('a/b')).toEqual(text('a/b'));
    expect(() => parseSearchQuery('/(/')).toThrow(SearchQueryError);
  });

  it('übersteht unvollständige Eingaben beim Tippen', () => {
    expect(parseSearchQuery('(a b')).toEqual({ kind: 'and', children: [text('a'), text('b')] });
    expect(parseSearchQuery('"offen')).toEqual(text('offen'));
    expect(parseSearchQuery('a) b')).toEqual({ kind: 'and', children: [text('a'), text('b')] });
    expect(parseSearchQuery('[status')).toEqual({ kind: 'has-property', name: 'status' });
    expect(parseSearchQuery('a OR')).toEqual(text('a'));
  });
});
