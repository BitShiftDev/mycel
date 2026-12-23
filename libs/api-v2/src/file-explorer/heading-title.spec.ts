import { describe, expect, it } from 'vitest';
import { entryNameProblem } from './entry-names';
import {
  fileNameForTitle,
  firstHeadingText,
  headingFileName,
  replaceFirstHeading,
} from './heading-title';

describe('firstHeadingText', () => {
  it('liest die Überschrift der ersten Zeile', () => {
    expect(firstHeadingText('# Pilzzucht\n\nText')).toBe('Pilzzucht');
  });

  it('übergeht Frontmatter und Leerzeilen davor', () => {
    expect(firstHeadingText('---\ntags: [a]\n---\n\n# Titel\n')).toBe('Titel');
    expect(firstHeadingText('﻿\n\n# Titel')).toBe('Titel');
  });

  it('kennt Windows-Zeilenenden und schließende Rauten', () => {
    expect(firstHeadingText('# Titel ##\r\nText')).toBe('Titel');
    expect(firstHeadingText('# C#\r\n')).toBe('C#');
  });

  it('nimmt nur Überschriften der Ebene 1 am Anfang', () => {
    expect(firstHeadingText('## Zwei\n# Eins')).toBeNull();
    expect(firstHeadingText('Text\n# Eins')).toBeNull();
    expect(firstHeadingText('#Tag\n')).toBeNull();
    expect(firstHeadingText('    # Code\n')).toBeNull();
    expect(firstHeadingText('# \n')).toBeNull();
    expect(firstHeadingText('')).toBeNull();
  });

  it('entfernt einfache Auszeichnung', () => {
    expect(firstHeadingText('# **Fett** und [[Notiz|Alias]] und [Link](http://x.de)')).toBe(
      'Fett und Alias und Link',
    );
    expect(firstHeadingText('# Mit `Code` und [[Ziel]]')).toBe('Mit Code und Ziel');
  });
});

describe('fileNameForTitle', () => {
  it('lässt gewöhnliche Titel unverändert', () => {
    expect(fileNameForTitle('Ernte im Herbst')).toBe('Ernte im Herbst');
  });

  it('ersetzt Trenner und entfernt unerlaubte Zeichen', () => {
    expect(fileNameForTitle('Plan: Teil 1/2')).toBe('Plan - Teil 1 - 2');
    expect(fileNameForTitle('Was? "Wie" <viel> *so* | #tag ^x [y]')).toBe(
      'Was Wie viel so tag x y',
    );
  });

  it('entfernt Punkte am Anfang und Ende und kürzt Leerraum', () => {
    expect(fileNameForTitle('  ..Versteckt.  ')).toBe('Versteckt');
    expect(fileNameForTitle('a   b')).toBe('a b');
  });

  it('gibt null zurück, wenn nichts übrig bleibt', () => {
    expect(fileNameForTitle('***')).toBeNull();
    expect(fileNameForTitle('...')).toBeNull();
  });

  it('kürzt nach Byte, ohne Zeichen zu zerschneiden', () => {
    const name = fileNameForTitle('ä'.repeat(300));
    expect(name).not.toBeNull();
    expect(new TextEncoder().encode(name ?? '').length).toBeLessThanOrEqual(252);
    expect(name).toMatch(/^ä+$/);
  });

  it('besteht die Namensprüfung des Dateibaums', () => {
    for (const title of [
      'A/B',
      'Ende.',
      '.hidden',
      'x#y^z',
      'Plan: [A]|B',
      'CON',
      'ä'.repeat(300),
    ]) {
      const name = fileNameForTitle(title);
      expect(name, title).not.toBeNull();
      expect(entryNameProblem(`${name}.md`, true), title).toBeNull();
    }
  });
});

describe('headingFileName', () => {
  it('verbindet beides', () => {
    expect(headingFileName('---\na: 1\n---\n# Plan: Herbst\nText')).toBe('Plan - Herbst');
    expect(headingFileName('kein Titel')).toBeNull();
  });
});

describe('replaceFirstHeading', () => {
  it('ersetzt nur die Überschriftzeile', () => {
    expect(replaceFirstHeading('---\na: 1\n---\n\n# Alt ##\nText\n# Alt\n', 'Neu')).toBe(
      '---\na: 1\n---\n\n# Neu\nText\n# Alt\n',
    );
    expect(replaceFirstHeading('# Alt\r\nText', 'Neu')).toBe('# Neu\r\nText');
    expect(replaceFirstHeading('# Alt', 'Neu')).toBe('# Neu');
  });

  it('legt keine Überschrift an', () => {
    expect(replaceFirstHeading('Text\n', 'Neu')).toBeNull();
    expect(replaceFirstHeading('', 'Neu')).toBeNull();
  });
});
