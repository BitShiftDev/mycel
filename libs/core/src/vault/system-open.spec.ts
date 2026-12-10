import { describe, expect, it } from 'vitest';
import { isExecutableFile } from './system-open';

describe('isExecutableFile', () => {
  it('recognizes programs and scripts of all systems, regardless of case', () => {
    for (const path of [
      'setup.exe',
      'Ordner/Start.BAT',
      'tools/install.sh',
      'Mycel.AppImage',
      'Werkzeug.app',
      'Verknüpfung.lnk',
      'start.desktop',
      'skript.ps1',
      'a/b/c.jar',
    ]) {
      expect(isExecutableFile(path), path).toBe(true);
    }
  });

  it('lets documents, media and files without extension through', () => {
    for (const path of [
      'Bericht.docx',
      'Tabelle.xlsx',
      'Bild.png',
      'Notiz.md',
      'README',
      '.exe',
      'exe/Bericht.odt',
      'archiv.tar.gz',
    ]) {
      expect(isExecutableFile(path), path).toBe(false);
    }
  });
});
