// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench, Workspace as WorkspaceRuntime } from '@mycel/api-v2';
import { MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { QuickSwitcherModal, type QuickSwitcherSuggestion } from './quick-switcher-modal';

afterEach(() => document.body.replaceChildren());

async function setup() {
  const adapter = new MemoryVaultAdapter({
    'Projekt/Plan.md': '---\naliases: [Fahrplan]\n---\n',
    'Notiz.md': '',
    'Bild.png': '',
  });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  const workspace = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  return { app: new App(workbench, { vault, metadataCache, workspace }), workbench };
}

const flush = () => new Promise((resolve) => setTimeout(resolve));

const enter = (init: KeyboardEventInit = {}) =>
  new KeyboardEvent('keydown', { key: 'Enter', ...init });

describe('QuickSwitcherModal', () => {
  it('steht Plugins als Klasse bereit, von der sie ableiten (Quick Switcher++)', async () => {
    const { app } = await setup();
    const Base = (
      app.internalPlugins.getPluginById('switcher')!.instance as unknown as {
        QuickSwitcherModal: typeof QuickSwitcherModal;
      }
    ).QuickSwitcherModal;
    class Switcher extends Base {
      override updateSuggestions(): void {
        if (this.inputEl.value === '@') this.chooser.setSuggestions([]);
        else super.updateSuggestions();
      }
    }
    const modal = new Switcher(app, { showExistingOnly: true });
    expect(modal.isOpen).toBe(false);
    modal.open();
    expect(modal.isOpen).toBe(true);
    expect(modal.instructionsEl?.textContent).toContain('In neuem Tab');
    await flush();
    expect(modal.chooser.values.map((item) => item.file?.path).sort()).toEqual([
      'Notiz.md',
      'Projekt/Plan.md',
    ]);
    modal.close();
    expect(modal.isOpen).toBe(false);
  });

  it('findet Dateien und Aliasse; ohne Treffer bietet es eine neue Notiz an', async () => {
    const { app } = await setup();
    const modal = new QuickSwitcherModal(app);
    const [alias] = modal.getSuggestions('fahrplan');
    expect(alias).toMatchObject({ type: 'alias', alias: 'Fahrplan' });
    expect(alias?.file?.path).toBe('Projekt/Plan.md');
    modal.shouldShowAlias = false;
    expect(modal.getSuggestions('fahrplan')).toMatchObject([
      { type: 'unresolved', linktext: 'fahrplan' },
    ]);
    expect(modal.getSuggestions('Bild')).toMatchObject([{ type: 'unresolved' }]);
    expect(
      new QuickSwitcherModal(app, { showAllFileTypes: true }).getSuggestions('Bild')[0]?.file?.path,
    ).toBe('Bild.png');
    expect(new QuickSwitcherModal(app, { showExistingOnly: true }).getSuggestions('xyz')).toEqual(
      [],
    );
  });

  it('zeigt Datei, Alias und neue Notiz unterschiedlich', async () => {
    const { app } = await setup();
    const modal = new QuickSwitcherModal(app);
    const text = (item: QuickSwitcherSuggestion | undefined, part: string) => {
      const el = document.createElement('div');
      modal.renderSuggestion(item!, el);
      return el.querySelector(part)?.textContent;
    };
    expect(text(modal.getSuggestions('plan')[0], '.suggestion-title')).toBe('Projekt/Plan');
    const alias = modal.getSuggestions('fahrplan')[0];
    expect(text(alias, '.suggestion-title')).toBe('Fahrplan');
    expect(text(alias, '.suggestion-note')).toBe('Projekt/Plan.md');
    expect(text(modal.getSuggestions('neu!')[0], '.suggestion-title')).toBe('„neu!“ neu anlegen');
  });

  it('öffnet die Wahl, mit Umschalt oder ohne Datei legt es an', async () => {
    const { app } = await setup();
    const modal = new QuickSwitcherModal(app);
    const openFile = vi.fn(async () => undefined);
    const getLeaf = vi
      .spyOn(app.workspace, 'getLeaf')
      .mockReturnValue({ openFile } as unknown as ReturnType<typeof app.workspace.getLeaf>);
    const openLink = vi.spyOn(app.workspace, 'openLinkText').mockResolvedValue();
    const [plan] = modal.getSuggestions('plan');
    modal.onChooseSuggestion(plan!, enter({ ctrlKey: true }));
    expect(getLeaf).toHaveBeenCalledWith('tab');
    expect(openFile).toHaveBeenCalledWith(plan!.file);

    modal.inputEl.value = 'Neue Idee';
    modal.onChooseSuggestion(plan!, enter({ shiftKey: true }));
    modal.onChooseSuggestion(modal.getSuggestions('Ganz neu')[0]!, enter());
    expect(openLink.mock.calls.map(([name]) => name)).toEqual(['Neue Idee', 'Ganz neu']);
  });
});
