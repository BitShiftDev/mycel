import { describe, expect, it } from 'vitest';
import { decodeText } from './decode-text';

const latin1 = (text: string) => Buffer.from(text, 'latin1');

describe('decodeText', () => {
  it('liest UTF-8 unverändert, auch ein echtes Ersatzzeichen', () => {
    const text = 'Grüße aus Köln 🍄 \uFFFD';
    expect(decodeText(Buffer.from(text))).toBe(text);
  });

  it('erkennt Latin-1 und Windows-1252', () => {
    expect(decodeText(latin1('Größe aus Köln'))).toBe('Größe aus Köln');
    expect(decodeText(Buffer.from([0x80, 0x20, 0x84, 0x61, 0x93, 0x96]))).toBe('€ „a“–');
  });

  it('behält gültige Umlaute, wenn nur einzelne Bytes fremd sind', () => {
    const mixed = Buffer.concat([Buffer.from('Übung, '), latin1('Köln'), Buffer.from(', Maß 🍄')]);
    expect(decodeText(mixed)).toBe('Übung, Köln, Maß 🍄');
    // Abgeschnittenes Zeichen am Ende, überlange Schreibweise und ein Ersatzzeichen.
    expect(decodeText(Buffer.from([0x61, 0xe2, 0x82]))).toBe('aâ‚');
    expect(decodeText(Buffer.from([0xc0, 0xaf]))).toBe('À¯');
    expect(decodeText(Buffer.from([0xed, 0xa0, 0x80]))).toBe('í\u00a0€');
  });

  it('lässt die Startmarke weg und liest UTF-16', () => {
    expect(decodeText(Buffer.from('\uFEFF---\na: ü'))).toBe('---\na: ü');
    const utf16 = Buffer.from('\uFEFFKöln', 'utf16le');
    expect(decodeText(utf16)).toBe('Köln');
    expect(decodeText(Buffer.from(utf16).swap16())).toBe('Köln');
  });
});
