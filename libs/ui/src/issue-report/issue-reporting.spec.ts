import { TestBed } from '@angular/core/testing';
import {
  APP_CHANNELS,
  ErrorLog,
  MemoryVaultAdapter,
  VAULT_CHANNELS,
  type AppInfo,
  type VaultAdapter,
  type VaultMethod,
} from '@mycel/core';
import { CORE_PLUGINS } from '../session/core-plugin';
import { METADATA_PARSER } from '../session/metadata-parser';
import { VAULT_BRIDGE, type VaultBridge } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';
import { REPORT_ISSUE_COMMAND, issueReportPlugin } from './issue-report-plugin';
import { ERROR_LOG, IssueReporting } from './issue-reporting';

const appInfo: AppInfo = {
  name: 'Mycel',
  version: '0.1.0-beta.1',
  electron: '45.5.0',
  chrome: '150.0',
  node: '24.1.0',
  platform: 'linux',
  arch: 'x64',
  osVersion: '6.8.0',
  homeDir: '/home/anna',
};

function fakeBridge(adapter: MemoryVaultAdapter): VaultBridge {
  return {
    choose: async () => null,
    open: async (path) => ({ root: path, name: path.split('/').at(-1)! }),
    recent: async () => [],
    forgetRecent: async () => undefined,
    onCloseRequest: () => () => undefined,
    onChanged: () => () => undefined,
    invoke: async (channel, method, args) => {
      if (channel === APP_CHANNELS.info) return appInfo;
      if (channel !== VAULT_CHANNELS.call) throw new Error(`Kanal ${channel}`);
      const fn = adapter[method as VaultMethod] as (...params: unknown[]) => Promise<unknown>;
      return fn.apply(adapter as VaultAdapter, args as unknown[]);
    },
  };
}

function setup(bridge: VaultBridge | null) {
  const errors = new ErrorLog();
  TestBed.configureTestingModule({
    providers: [
      { provide: VAULT_BRIDGE, useValue: bridge },
      { provide: CORE_PLUGINS, useValue: [issueReportPlugin] },
      { provide: ERROR_LOG, useValue: errors },
      { provide: METADATA_PARSER, useValue: { parse: async () => ({}) } },
    ],
  });
  const session = TestBed.inject(VaultSession);
  const reporting = TestBed.inject(IssueReporting);
  const shell = {
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  };
  return { session, reporting, errors, shell };
}

const reportText = () =>
  document.querySelector<HTMLTextAreaElement>('.mycel-issue-report textarea')?.value ?? '';

afterEach(() => {
  document.querySelector<HTMLButtonElement>('.mycel-issue-report button:last-child')?.click();
});

describe('IssueReporting', () => {
  it('reports versions, plugins and errors without vault path or note names', async () => {
    const adapter = new MemoryVaultAdapter({ 'Tagebuch/Geheim.md': 'x', 'b.md': 'y' });
    const { session, reporting, errors, shell } = setup(fakeBridge(adapter));
    await session.open(shell, '/home/anna/Vaults/Privat');
    expect(session.error()).toBeNull();
    session.workbench()!.issueReports.add({
      id: 'test',
      collect: () => ({
        compatVersion: '1.16.0',
        pluginsRestricted: false,
        plugins: [
          { id: 'demo', name: 'Demo', version: '1.0.0', loaded: true, loading: false, error: null },
        ],
      }),
    });
    errors.add('Speichern von /home/anna/Vaults/Privat/Tagebuch/Geheim.md fehlgeschlagen');

    session.workbench()!.commands.execute(REPORT_ISSUE_COMMAND);
    await vi.waitFor(() => expect(reportText()).not.toBe(''));

    const text = reportText();
    expect(text).toContain('- Mycel 0.1.0-beta.1');
    expect(text).toContain('- Kompatibel mit der Plugin-API 1.16.0');
    expect(text).toContain('- Vault mit 2 Dateien, Community-Plugins erlaubt');
    expect(text).toContain('| Demo (`demo`) | 1.0.0 | geladen |');
    expect(text).toContain('Speichern von <Vault>/<Datei>.md fehlgeschlagen');
    expect(text).not.toMatch(/anna|Privat|Tagebuch|Geheim/);
  });

  it('works without a vault and closes with Escape', async () => {
    const { reporting } = setup(null);
    await reporting.open({ message: 'Vault konnte nicht geöffnet werden' });

    expect(reportText()).toContain('- Version: unbekannt');
    expect(reportText()).toContain('- Kein Vault geöffnet');
    expect(reportText()).toContain('Vault konnte nicht geöffnet werden');

    document
      .querySelector('.mycel-issue-report')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.mycel-issue-report')).toBeNull();
  });

  it('adds the tab „Über Mycel“ with the version from the main process', async () => {
    const adapter = new MemoryVaultAdapter({});
    const { session, shell } = setup(fakeBridge(adapter));
    await session.open(shell, '/vaults/Test');
    const tab = session.workbench()!.settingTabs.get('about')!;

    tab.display();
    await vi.waitFor(() => expect(tab.containerEl.textContent).toContain('0.1.0-beta.1'));
    expect(tab.containerEl.textContent).toContain('Linux 6.8.0 (x64)');
    tab.hide();
  });
});
