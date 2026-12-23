import type { VaultFile } from '@mycel/core';
import { counted, daysBetween, fileType, localDay, longDay, shortDay } from './folder-content';

describe('folder-content', () => {
  it('nennt Tage kurz und lang, mit Jahr nur in einem anderen', () => {
    expect(shortDay('2026-12-08', '2026-12-22', { weekday: true })).toBe('Di., 8. Dez.');
    expect(shortDay('2025-12-08', '2026-12-22')).toBe('8. Dez. 2025');
    expect(longDay('2027-02-11')).toBe('11. Februar 2027');
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('zählt Tage auch über die Zeitumstellung', () => {
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(daysBetween('2026-10-26', '2026-10-24')).toBe(-2);
  });

  it('beschriftet Anzahl und Dateityp', () => {
    expect(counted(1, 'Datei', 'Dateien')).toBe('1 Datei');
    expect(counted(1200, 'Datei', 'Dateien')).toBe('1.200 Dateien');
    expect([fileType('md'), fileType('pdf'), fileType('')]).toEqual(['Notiz', 'PDF', 'Datei']);
  });
});
