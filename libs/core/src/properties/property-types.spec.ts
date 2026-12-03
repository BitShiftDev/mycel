import { describe, expect, it } from 'vitest';
import {
  collectProperties,
  convertPropertyValue,
  inferPropertyType,
  isListPropertyType,
} from './property-types';

describe('inferPropertyType', () => {
  it('liest den Typ aus dem Wert', () => {
    expect(inferPropertyType('titel', 'Text')).toBe('text');
    expect(inferPropertyType('seiten', 12)).toBe('number');
    expect(inferPropertyType('fertig', false)).toBe('checkbox');
    expect(inferPropertyType('am', '2026-12-03')).toBe('date');
    expect(inferPropertyType('um', '2026-12-03T09:30')).toBe('datetime');
    expect(inferPropertyType('liste', ['a'])).toBe('multitext');
    expect(inferPropertyType('leer', null)).toBeNull();
  });

  it('behält den festen Typ reservierter Eigenschaften', () => {
    expect(inferPropertyType('Tags', 'a')).toBe('tags');
    expect(inferPropertyType('aliases', null)).toBe('aliases');
    expect(inferPropertyType('cssclasses', 'breit')).toBe('multitext');
  });
});

describe('collectProperties', () => {
  it('zählt ohne Rücksicht auf Groß- und Kleinschreibung und behält die erste Schreibweise', () => {
    const result = collectProperties([
      { Status: null, seiten: 3 },
      { status: 'offen' },
      undefined,
      { tags: ['a'] },
    ]);
    expect(result.get('status')).toEqual({ name: 'Status', type: 'text', count: 2 });
    expect(result.get('seiten')).toEqual({ name: 'seiten', type: 'number', count: 1 });
    expect(result.get('tags')?.type).toBe('tags');
  });

  it('bevorzugt festgelegte Typen und führt festgelegte Eigenschaften ohne Notiz auf', () => {
    const result = collectProperties(
      [{ am: '2026-01-01', tags: 'x' }],
      new Map([
        ['am', 'text'],
        ['frist', 'date'],
        ['tags', 'text'],
      ]),
    );
    expect(result.get('am')?.type).toBe('text');
    expect(result.get('frist')).toEqual({ name: 'frist', type: 'date', count: 0 });
    expect(result.get('tags')?.type).toBe('tags');
  });
});

describe('convertPropertyValue', () => {
  it('macht aus Texten Listen und umgekehrt', () => {
    expect(convertPropertyValue('a, b ,', 'multitext')).toEqual(['a', 'b']);
    expect(convertPropertyValue(['#x', 'y'], 'tags')).toEqual(['x', 'y']);
    expect(convertPropertyValue(['a', 'b'], 'text')).toBe('a, b');
    expect(convertPropertyValue('', 'aliases')).toBeNull();
  });

  it('behält, was passt, und leert den Rest', () => {
    expect(convertPropertyValue('12.5', 'number')).toBe(12.5);
    expect(convertPropertyValue('zwölf', 'number')).toBeNull();
    expect(convertPropertyValue('true', 'checkbox')).toBe(true);
    expect(convertPropertyValue('ja', 'checkbox')).toBeNull();
    expect(convertPropertyValue('2026-12-03T10:00', 'date')).toBe('2026-12-03');
    expect(convertPropertyValue('2026-12-03', 'datetime')).toBe('2026-12-03T00:00');
    expect(convertPropertyValue(7, 'text')).toBe('7');
  });

  it('weiß, welche Typen Listen enthalten', () => {
    expect(isListPropertyType('tags')).toBe(true);
    expect(isListPropertyType('date')).toBe(false);
  });
});
