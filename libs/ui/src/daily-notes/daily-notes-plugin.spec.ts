import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import moment from 'moment';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  dailyNotesPlugin,
  NEXT_DAILY_NOTE_COMMAND,
  OPEN_TODAY_COMMAND,
  PREVIOUS_DAILY_NOTE_COMMAND,
} from './daily-notes-plugin';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

const today = moment().format('YYYY-MM-DD');

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const config = new VaultConfig(adapter);
  await config.load();
  const metadataCache = new MetadataCache(vault, { parser: { parse: async () => ({}) } });
  const ribbonEl = document.createElement('div');
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl,
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  workbench.views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const disposables = new DisposableGroup();
  dailyNotesPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: {} as EnvironmentInjector,
    disposables,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  document.body.append(workspace.getLeaf().containerEl);
  const ready = async () => {
    await dailyNotesPlugin.onLayoutReady?.(workspace);
    await workspace.whenIdle();
  };
  const run = async (id: string) => {
    expect(workbench.commands.execute(id)).toBe(true);
    // Befehle laufen ohne Rückgabe weiter; Anlegen und Öffnen brauchen ein paar Durchläufe.
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve));
    await workspace.whenIdle();
  };
  return { adapter, vault, workbench, workspace, disposables, ribbonEl, ready, run };
}

describe('dailyNotesPlugin', () => {
  it('creates today’s note from the template and opens it', async () => {
    const { adapter, workspace, ready, run, disposables } = await setup({
      '.obsidian/daily-notes.json': JSON.stringify({ folder: 'Journal', template: 'Vorlagen/Tag' }),
      'Vorlagen/Tag.md': '# {{title}}',
    });
    await ready();
    await run(OPEN_TODAY_COMMAND);
    expect(workspace.getActiveFile()).toBe(`Journal/${today}.md`);
    expect(await adapter.read(`Journal/${today}.md`)).toBe(`# ${today}`);

    // Ein zweiter Aufruf legt nichts neu an und öffnet keinen zweiten Tab.
    await run(OPEN_TODAY_COMMAND);
    expect(workspace.getLeavesOfType(MARKDOWN_VIEW_TYPE)).toHaveLength(1);
    disposables.dispose();
  });

  it('opens today’s note on start only with autorun', async () => {
    const off = await setup({});
    await off.ready();
    expect(off.workspace.getActiveFile()).toBeNull();
    off.disposables.dispose();

    const on = await setup({ '.mycel/daily-notes.json': JSON.stringify({ autorun: true }) });
    await on.ready();
    expect(on.workspace.getActiveFile()).toBe(`${today}.md`);
    on.disposables.dispose();
  });

  it('moves to the previous and next daily note across gaps', async () => {
    const { workspace, workbench, ready, run, disposables } = await setup({
      '2026-11-30.md': '',
      '2026-12-02.md': '',
      '2026-12-05.md': '',
      'Notiz.md': '',
    });
    await ready();
    await workspace.openFile('Notiz.md');
    expect(workbench.commands.get(PREVIOUS_DAILY_NOTE_COMMAND)?.isEnabled?.()).toBe(false);
    await workspace.openFile('2026-12-02.md');
    await run(PREVIOUS_DAILY_NOTE_COMMAND);
    expect(workspace.getActiveFile()).toBe('2026-11-30.md');
    await run(NEXT_DAILY_NOTE_COMMAND);
    await run(NEXT_DAILY_NOTE_COMMAND);
    expect(workspace.getActiveFile()).toBe('2026-12-05.md');
    disposables.dispose();
  });

  it('adds a ribbon action and removes it on dispose', async () => {
    const { ribbonEl, disposables } = await setup({});
    const action = ribbonEl.querySelector('.side-dock-ribbon-action');
    expect(action?.getAttribute('aria-label')).toBe('Heutige Notiz öffnen');
    disposables.dispose();
    expect(ribbonEl.children).toHaveLength(0);
  });

  it('saves its settings to .mycel/daily-notes.json', async () => {
    const { adapter, workbench, disposables } = await setup({});
    const tab = workbench.settingTabs.list().find((entry) => entry.id === 'daily-notes');
    expect(tab?.name).toBe('Tägliche Notizen');
    await tab?.display();
    const input = tab?.containerEl.querySelector<HTMLInputElement>(
      'input[aria-label="Ordner für neue Notizen"]',
    );
    expect(input).toBeTruthy();
    if (!input) return;
    input.value = ' Journal ';
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve));
    expect(JSON.parse(await adapter.read('.mycel/daily-notes.json'))).toEqual({
      folder: 'Journal',
    });
    expect(tab?.containerEl.textContent).toContain(`Ergibt: ${today}`);
    disposables.dispose();
  });
});
