import { ApplicationRef, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  DisposableGroup,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  MemorySnapshotStorage,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createFileRecoveryPlugin,
  FILE_RECOVERY_VIEW_TYPE,
  OPEN_FILE_RECOVERY_COMMAND,
} from './file-recovery-plugin';
import { snapshotTime } from './snapshot-labels';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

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
  const storage = new MemorySnapshotStorage();
  const plugin = createFileRecoveryPlugin({ openStorage: () => storage });
  plugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: TestBed.inject(EnvironmentInjector),
    disposables,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  document.body.append(workspace.getLeaf().containerEl);
  await plugin.onLayoutReady?.(workspace);
  return { vault, workbench, workspace, disposables, storage, ribbonEl };
}

async function settle() {
  for (let i = 0; i < 8; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.inject(ApplicationRef).tick();
  }
}

const textOf = (el: ParentNode, selector: string) =>
  [...el.querySelectorAll(selector)].map((item) => item.textContent?.replace(/\s+/g, ' ').trim());

describe('fileRecoveryPlugin', () => {
  it('sichert Notizen beim Öffnen', async () => {
    const { workspace, storage, disposables } = await setup({ 'A.md': 'Stand eins' });
    await workspace.openFile('A.md');
    await vi.waitFor(async () => expect(await storage.list('A.md')).toHaveLength(1));
    disposables.dispose();
  });

  it('zeigt die Versionen mit Unterschied und stellt sie wieder her', async () => {
    const { vault, workbench, workspace, storage, disposables, ribbonEl } = await setup({
      'A.md': 'neu\nbleibt',
    });
    await storage.put({ path: 'A.md', time: Date.now() - 60_000, data: 'alt\nbleibt' });
    await workspace.openFile('A.md');
    expect(ribbonEl.querySelector('[aria-label="Frühere Versionen"]')).not.toBeNull();
    expect(workbench.commands.execute(OPEN_FILE_RECOVERY_COMMAND)).toBe(true);
    await vi.waitFor(() =>
      expect(workspace.getLeavesOfType(FILE_RECOVERY_VIEW_TYPE)).toHaveLength(1),
    );
    const leaf = workspace.getLeavesOfType(FILE_RECOVERY_VIEW_TYPE)[0]!;
    await leaf.whenIdle();
    document.body.append(leaf.containerEl);
    await settle();

    const el = leaf.containerEl;
    expect(textOf(el, '.mycel-recovery-files .mycel-recovery-name')).toEqual(['A']);
    expect(el.querySelectorAll('.mycel-recovery-versions .mycel-recovery-item')).toHaveLength(2);
    expect(textOf(el, '.mycel-recovery-text .mod-added')).toEqual(['+alt']);
    expect(textOf(el, '.mycel-recovery-text .mod-removed')).toEqual(['−neu']);
    expect(leaf.getViewState().state).toEqual({ path: 'A.md' });

    el.querySelector<HTMLButtonElement>('.mycel-recovery-actions .mod-cta')!.click();
    const file = vault.getFile('A.md')!;
    await vi.waitFor(async () => expect(await vault.read(file)).toBe('alt\nbleibt'));
    await settle();
    document.querySelector<HTMLButtonElement>('.notice-action')!.click();
    await vi.waitFor(async () => expect(await vault.read(file)).toBe('neu\nbleibt'));
    await workspace.dispose();
    disposables.dispose();
  });
});

describe('snapshotTime', () => {
  it('nennt heute und gestern beim Namen', () => {
    const now = new Date(2026, 2, 10, 15, 0).getTime();
    expect(snapshotTime(new Date(2026, 2, 10, 9, 5, 7).getTime(), now)).toBe('Heute, 09:05:07');
    expect(snapshotTime(new Date(2026, 2, 9, 23, 0).getTime(), now)).toBe('Gestern, 23:00:00');
    expect(snapshotTime(new Date(2026, 1, 1, 8, 30).getTime(), now)).toBe('01.02.2026, 08:30:00');
  });
});
