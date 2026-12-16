import { describe, expect, it } from 'vitest';
import type { AppInfo } from '../app-info/app-info';
import { buildIssueReport, issueUrl, type IssueReportData } from './issue-report';

const app: AppInfo = {
  name: 'Mycel',
  version: '0.1.0-beta.1',
  electron: '45.5.0',
  chrome: '150.0.1',
  node: '24.1.0',
  platform: 'linux',
  arch: 'x64',
  osVersion: '6.8.0',
  homeDir: '/home/anna',
};

const base: IssueReportData = {
  kind: 'bug',
  app,
  vaultFiles: 1234,
  compatVersion: '1.16.0',
  pluginsRestricted: false,
  plugins: [
    {
      id: 'kanban',
      name: 'Kanban',
      version: '2.0.1',
      loaded: true,
      loading: false,
      error: null,
    },
    {
      id: 'broken',
      name: 'Broken | Pipe',
      version: '1.0.0',
      loaded: false,
      loading: false,
      error: 'TypeError: x is undefined in /home/anna/Vault/Tagebuch.md',
    },
  ],
  missingSymbols: ['Foo', 'bar'],
  errors: [{ time: Date.UTC(2026, 11, 16, 9, 5, 7), message: 'Fehler in Rezept.md', count: 3 }],
};

describe('buildIssueReport', () => {
  it('lists versions, system, plugins, missing symbols and recent errors', () => {
    const report = buildIssueReport(base, {
      folders: [{ path: '/home/anna', replacement: '~' }],
      files: ['Rezept.md'],
    });
    expect(report).toContain('- Mycel 0.1.0-beta.1');
    expect(report).toContain('- Electron 45.5.0 (Chromium 150.0.1, Node 24.1.0)');
    expect(report).toContain('- System: Linux 6.8.0 (x64)');
    expect(report).toContain('- Kompatibel mit der Plugin-API 1.16.0');
    expect(report).toContain('- Vault mit 1.234 Dateien, Community-Plugins erlaubt');
    expect(report).toContain('| Kanban (`kanban`) | 2.0.1 | geladen |');
    expect(report).toContain('| Broken \\| Pipe (`broken`) | 1.0.0 | Fehler |');
    expect(report).toContain('Fehlende Teile der API: `Foo`, `bar`');
    expect(report).toContain('09:05:07 (3×) Fehler in <Datei>.md');
    expect(report).not.toMatch(/anna|Tagebuch|Rezept/);
  });

  it('puts the reported plugin first with its error', () => {
    const report = buildIssueReport({ ...base, kind: 'plugin', pluginId: 'broken' });
    expect(report).toContain('Gemeldet wird **Broken | Pipe** (`broken`, Version 1.0.0): Fehler.');
    expect(report.match(/x is undefined/g)).toHaveLength(1);
  });

  it('includes the message the report was opened from', () => {
    expect(buildIssueReport({ ...base, message: 'Vault konnte nicht geöffnet werden' })).toContain(
      '### Meldung\n\n```text\nVault konnte nicht geöffnet werden\n```',
    );
  });

  it('names only the environment for a wish', () => {
    const report = buildIssueReport({ ...base, kind: 'feature' });
    expect(report).toContain('### Umgebung');
    expect(report).not.toContain('Plugins (');
    expect(report).not.toContain('Letzte Fehler');
  });

  it('works without app info, vault or plugins and keeps code fences closed', () => {
    const report = buildIssueReport({
      kind: 'bug',
      app: null,
      vaultFiles: null,
      errors: [{ time: 0, message: '```\nausgebrochen', count: 1 }],
    });
    expect(report).toContain('- Version: unbekannt');
    expect(report).toContain('- Kein Vault geöffnet');
    expect(report).not.toContain('Community-Plugins');
    expect(report).toContain("00:00:00 '''\nausgebrochen\n```");
  });
});

describe('issueUrl', () => {
  it('opens the form of the kind without any report data', () => {
    expect(issueUrl('plugin')).toBe(
      'https://github.com/BitShiftDev/mycel/issues/new?template=plugin.yml',
    );
  });
});
