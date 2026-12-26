// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { describe, expect, it, vi } from 'vitest';
import { MarkdownPreview } from './markdown-preview';
import { MarkdownRenderService } from './markdown-render-service';
import { PostProcessorRegistry, type RenderChild } from './post-processors';

async function setup(onToggleTask?: (line: number) => void) {
  const vault = new Vault(new MemoryVaultAdapter({ 'Notiz.md': '' }));
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  const postProcessors = new PostProcessorRegistry();
  const service = new MarkdownRenderService({ vault, metadataCache, postProcessors });
  const preview = new MarkdownPreview(service, {
    document,
    ...(onToggleTask ? { onToggleTask } : {}),
  });
  document.body.append(preview.containerEl);
  return { preview, postProcessors };
}

function sectionEls(preview: MarkdownPreview): HTMLElement[] {
  return ([...preview.sizerEl.children] as HTMLElement[]).filter((el) => el !== preview.headerEl);
}

describe('MarkdownPreview', () => {
  it('baut die Struktur, die Themes in der Leseansicht erwarten', async () => {
    const { preview } = await setup();
    await preview.set('# Titel\n\nText', 'Notiz.md');
    expect(
      preview.containerEl.matches('.markdown-reading-view') &&
        preview.previewEl.matches('.markdown-preview-view.markdown-rendered') &&
        preview.sizerEl.matches('.markdown-preview-sizer.markdown-preview-section'),
    ).toBe(true);
    expect(sectionEls(preview).map((el) => el.className)).toEqual(['el-h1', 'el-p']);
  });

  it('kennzeichnet den Kopf wie Plugins ihn suchen, um eigene Karten darunter zu setzen', async () => {
    const { preview } = await setup();
    expect(preview.sizerEl.querySelector('.mod-header.mod-ui')).toBe(preview.headerEl);
  });

  it('behält unveränderte Abschnitte samt Kindern und rendert nur neue', async () => {
    const { preview, postProcessors } = await setup();
    const processed: string[] = [];
    const unloaded: string[] = [];
    postProcessors.register((el, context) => {
      const text = el.textContent ?? '';
      processed.push(text);
      const child: RenderChild = { load() {}, unload: () => unloaded.push(text) };
      context.addChild(child);
    });

    await preview.set('Eins\n\nZwei\n\nDrei', 'Notiz.md');
    const [one, two, three] = sectionEls(preview);
    processed.length = 0;

    await preview.set('Eins\n\nNeu\n\nZwei', 'Notiz.md');
    const after = sectionEls(preview);
    expect(after[0]).toBe(one);
    expect(after[2]).toBe(two);
    expect(after).not.toContain(three);
    expect(processed).toEqual(['Neu']);
    expect(unloaded).toEqual(['Drei']);
    expect(preview.getSectionInfo(two as HTMLElement)).toEqual({
      text: 'Eins\n\nNeu\n\nZwei',
      lineStart: 4,
      lineEnd: 4,
    });
  });

  it('entlädt beim Leeren alles', async () => {
    const { preview, postProcessors } = await setup();
    const unload = vi.fn();
    postProcessors.register((_el, context) => context.addChild({ load() {}, unload }));
    await preview.set('A\n\nB', 'Notiz.md');
    preview.clear();
    expect(unload).toHaveBeenCalledTimes(2);
    expect(sectionEls(preview)).toEqual([]);
  });

  it('meldet angeklickte Aufgaben mit ihrer Zeile in der Notiz', async () => {
    const toggled: number[] = [];
    const { preview } = await setup((line) => toggled.push(line));
    await preview.set('# Liste\n\n- [ ] a\n- [x] b', 'Notiz.md');
    const boxes = preview.sizerEl.querySelectorAll<HTMLInputElement>('.task-list-item-checkbox');
    boxes[1]?.click();
    expect(toggled).toEqual([3]);
    // Der Haken folgt erst dem geänderten Text.
    expect(boxes[1]?.checked).toBe(true);
  });
});
