// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench } from '@mycel/api-v2';
import { describe, expect, it, vi } from 'vitest';
import { createObsidianModule } from '../obsidian-module';
import { App } from './app';

describe('Bibliotheken für Plugins', () => {
  it('loadPdfJs liefert dasselbe Objekt wie die eigene PDF-Ansicht', async () => {
    const workbench = new Workbench({
      document,
      vault: new MemoryVaultAdapter({}),
      ribbonEl: document.createElement('div'),
      statusBarEl: document.createElement('div'),
      isMac: false,
    });
    new App(workbench);
    const pdfjsLib = {};
    const load = vi.spyOn(workbench.libraries, 'loadPdfJs').mockResolvedValue(pdfjsLib as never);
    const obsidian = createObsidianModule() as unknown as { loadPdfJs(): Promise<unknown> };
    await expect(obsidian.loadPdfJs()).resolves.toBe(pdfjsLib);
    expect(load).toHaveBeenCalledOnce();
  });
});
