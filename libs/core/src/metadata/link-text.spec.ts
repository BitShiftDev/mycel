import { describe, expect, it } from 'vitest';
import {
  getAllTags,
  parseFrontMatterAliases,
  parseFrontMatterEntry,
  parseFrontMatterTags,
} from './frontmatter-values';
import { getLinkpath, parseLinktext, stripHeading, stripHeadingForLink } from './link-text';

describe('parseLinktext', () => {
  it('trennt Pfad und Unterpfad wie in der Plugin-API beschrieben', () => {
    expect(parseLinktext('foo')).toEqual({ path: 'foo', subpath: '' });
    expect(parseLinktext('foo#bar')).toEqual({ path: 'foo', subpath: '#bar' });
    expect(parseLinktext('Ordner/x#^block')).toEqual({ path: 'Ordner/x', subpath: '#^block' });
    expect(parseLinktext('#Abschnitt')).toEqual({ path: '', subpath: '#Abschnitt' });
    expect(getLinkpath('foo#bar#baz')).toBe('foo');
  });
});

describe('stripHeading', () => {
  it('macht aus Satzzeichen einfachen Leerraum', () => {
    expect(stripHeading('foo!"#$%&()*+,.:;<=>?@^`{|}~\\/[]\\\r\nbar')).toBe('foo bar');
    expect(stripHeading('  Ein   Titel: Teil 2 ')).toBe('Ein Titel Teil 2');
  });
});

describe('stripHeadingForLink', () => {
  it('entfernt nur, was einen Wiki-Link zerbricht', () => {
    expect(stripHeadingForLink('foo:#|^\\\r\n%%[[]]bar')).toBe('foo bar');
    expect(stripHeadingForLink('Was? (Teil 2) & mehr!')).toBe('Was? (Teil 2) & mehr!');
    expect(stripHeadingForLink('Notiz: [Entwurf] 50 %')).toBe('Notiz [Entwurf] 50 %');
  });
});

describe('Frontmatter-Werte', () => {
  it('liest Einträge ohne Rücksicht auf die Schreibweise des Schlüssels', () => {
    expect(parseFrontMatterEntry({ Titel: 'x' }, 'titel')).toBe('x');
    expect(parseFrontMatterEntry({ titel: null }, 'titel')).toBeNull();
    expect(parseFrontMatterEntry(null, 'titel')).toBeNull();
  });

  it('liest Tags als Liste oder Text, jeweils mit Raute', () => {
    expect(parseFrontMatterTags({ tags: ['a', '#b'] })).toEqual(['#a', '#b']);
    expect(parseFrontMatterTags({ tags: 'a, b c' })).toEqual(['#a', '#b', '#c']);
    expect(parseFrontMatterTags({ tag: 'einzeln' })).toEqual(['#einzeln']);
    expect(parseFrontMatterTags({ tags: [] })).toBeNull();
  });

  it('liest Aliase und trennt nur an Kommas', () => {
    expect(parseFrontMatterAliases({ aliases: 'Erster Name, Zweiter' })).toEqual([
      'Erster Name',
      'Zweiter',
    ]);
    expect(parseFrontMatterAliases({ alias: ['Ein Name'] })).toEqual(['Ein Name']);
  });

  it('sammelt alle Tags, zuerst aus der Frontmatter', () => {
    const position = { start: { line: 0, col: 0, offset: 0 }, end: { line: 0, col: 0, offset: 0 } };
    expect(getAllTags({ frontmatter: { tags: ['a'] }, tags: [{ tag: '#b', position }] })).toEqual([
      '#a',
      '#b',
    ]);
    expect(getAllTags({})).toBeNull();
  });
});
