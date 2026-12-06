import { describe, expect, it } from 'vitest';
import { describeError } from './describe-error';

describe('describeError', () => {
  it('nimmt die Hülle von Electron ab und erklärt den Papierkorb', () => {
    const error = new Error(
      "Error invoking remote method 'mycel:vault:call': Error: Failed to move item to trash",
    );
    const text = describeError(error);
    expect(text).toMatch(/Papierkorb des Systems/);
    expect(text).toMatch(/bleibt unverändert/);
    expect(text).not.toMatch(/invoking|mycel:vault/);
  });

  it('übersetzt Dateifehler von Node nach Code, auch aus der Meldung', () => {
    expect(
      describeError(new Error("ENOENT: no such file or directory, rename '/a/b' -> '/a/c'")),
    ).toMatch(/existiert nicht mehr/);
    expect(
      describeError(
        new Error("Error invoking remote method 'x': Error: EACCES: permission denied, open '/a'"),
      ),
    ).toMatch(/Berechtigung/);
    expect(describeError(new Error('ENOSPC: no space left on device, write'))).toMatch(
      /Datenträger ist voll/,
    );
  });

  it('nutzt den Code am Fehler, wenn die Meldung keinen trägt', () => {
    const error = Object.assign(new Error('boom'), { code: 'EBUSY' });
    expect(describeError(error)).toMatch(/anderes Programm/);
  });

  it('lässt deutsche Meldungen der App unverändert durch', () => {
    expect(describeError(new Error('Ziel "/a.md" existiert bereits.'))).toBe(
      'Ziel "/a.md" existiert bereits.',
    );
  });

  it('gibt unbekannte Meldungen ohne Hülle zurück und kennt Nicht-Fehler', () => {
    expect(describeError(new Error("Error invoking remote method 'x': TypeError: kaputt"))).toBe(
      'kaputt',
    );
    expect(describeError('einfacher Text')).toBe('einfacher Text');
    expect(describeError({ message: 'Objekt' })).toBe('Objekt');
    expect(describeError(new Error(''))).toBe('Ein unbekannter Fehler ist aufgetreten.');
    expect(describeError(undefined)).toBe('undefined');
  });

  it('verwechselt ein Wort in Großbuchstaben nicht mit einem Code', () => {
    expect(describeError(new Error('ERROR: etwas'))).toBe('ERROR: etwas');
  });
});
