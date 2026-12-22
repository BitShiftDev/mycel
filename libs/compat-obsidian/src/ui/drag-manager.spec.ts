// @vitest-environment jsdom
import {
  EXPLORER_DRAG_TYPE,
  MemoryVaultAdapter,
  VAULT_FILE_DRAG_TYPE,
  Workbench,
  Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import type { TFile, TFolder } from '../vault/files';
import type { DropResult } from './drag-manager';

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

/** jsdom kennt kein `DragEvent`; Plugins und Mycel lesen daran nur `dataTransfer`. */
function drag(type: string, entries: Record<string, string> = {}): DragEvent {
  const data = new Map(Object.entries(entries));
  return Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    dataTransfer: {
      effectAllowed: '',
      dropEffect: 'none',
      setData: (key: string, value: string) => void data.set(key, value),
      getData: (key: string) => data.get(key) ?? '',
    },
  }) as unknown as DragEvent;
}

describe('DragManager', () => {
  it('trägt gezogene Dateien als Link und Pfad weiter und vergisst sie am Ende', async () => {
    const { app } = await setup();
    const { dragManager } = app;
    const file = app.vault.getFileByPath('Projekt/Plan.md')!;
    const event = drag('dragstart');
    dragManager.onDragStart(event, dragManager.dragFile(event, file, 'calendar'));
    expect(dragManager.draggable).toMatchObject({ type: 'file', file, source: 'calendar' });
    expect(event.dataTransfer?.getData('text/plain')).toBe('[[Plan]]');
    expect(event.dataTransfer?.getData(VAULT_FILE_DRAG_TYPE)).toBe('Projekt/Plan.md');
    document.body.dispatchEvent(drag('dragend'));
    expect(dragManager.draggable).toBeNull();
  });

  it('bettet Anhänge ein, sammelt mehrere Dateien und achtet gesetzten Text', async () => {
    const { app } = await setup();
    const { dragManager } = app;
    const files = ['Notiz.md', 'Bild.png'].map((path) => app.vault.getFileByPath(path)!);
    const many = drag('dragstart');
    dragManager.onDragStart(many, dragManager.dragFiles(many, files));
    expect(many.dataTransfer?.getData('text/plain')).toBe('[[Notiz]]\n![[Bild.png]]');

    const tag = drag('dragstart', { 'text/plain': '#thema' });
    dragManager.onDragStart(tag, { type: 'text', source: 'tag-wrangler', title: 'thema' });
    expect(tag.dataTransfer?.getData('text/plain')).toBe('#thema');

    const link = drag('dragstart');
    dragManager.onDragStart(link, dragManager.dragLink(link, 'Plan#^x', 'Notiz.md'));
    expect(link.dataTransfer?.getData('text/plain')).toBe('[[Plan#^x]]');
    expect(dragManager.draggable?.file?.path).toBe('Projekt/Plan.md');
    expect(() => dragManager.onDragStart(link, null)).not.toThrow();
  });

  it('kennt, was Mycels Dateibaum zieht', async () => {
    const { app } = await setup();
    const { dragManager } = app;
    const start = (...paths: string[]) => {
      document.body.dispatchEvent(drag('dragend'));
      document.body.dispatchEvent(
        drag('dragstart', { [EXPLORER_DRAG_TYPE]: JSON.stringify(paths) }),
      );
      return dragManager.draggable;
    };
    expect(start('Notiz.md')).toMatchObject({ type: 'file', source: 'file-explorer' });
    expect(start('Projekt')).toMatchObject({
      type: 'folder',
      file: app.vault.getFolderByPath('Projekt') as TFolder,
    });
    expect(start('Notiz.md', 'Bild.png')?.files as TFile[]).toHaveLength(2);
    document.body.dispatchEvent(drag('dragend'));
    document.body.dispatchEvent(drag('dragstart'));
    expect(dragManager.draggable).toBeNull();
  });

  it('macht Elemente ziehbar und zu Zielen, mit Klassen bis zum Ende', async () => {
    const { app } = await setup();
    const { dragManager } = app;
    const source = document.body.appendChild(document.createElement('div'));
    const target = document.body.appendChild(document.createElement('div'));
    const stopDrag = dragManager.handleDrag(source, () => {
      dragManager.updateSource([source], 'is-being-dragged');
      return { type: 'pdf-offset', source: 'pdf-plus' };
    });
    const accept = vi.fn((_event: DragEvent, item: unknown, isOver: boolean): DropResult | null =>
      item
        ? {
            action: isOver ? 'Verschieben' : null,
            dropEffect: 'move',
            hoverEl: target,
            hoverClass: 'ziel',
          }
        : null,
    );
    const stopDrop = dragManager.handleDrop(target, accept);

    const idle = drag('dragover');
    target.dispatchEvent(idle);
    expect(idle.defaultPrevented).toBe(false);

    source.dispatchEvent(drag('dragstart'));
    expect(source.draggable).toBe(true);
    expect(source.className).toBe('is-being-dragged');
    const over = drag('dragover');
    target.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    expect(over.dataTransfer?.dropEffect).toBe('move');
    expect(dragManager.action).toBe('Verschieben');
    expect(target.className).toBe('ziel');

    const drop = drag('drop');
    target.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(accept.mock.lastCall?.[2]).toBe(false);
    source.dispatchEvent(drag('dragend'));
    expect([source.className, target.className]).toEqual(['', '']);

    stopDrag();
    stopDrop();
    source.dispatchEvent(drag('dragstart'));
    expect(dragManager.draggable).toBeNull();
  });
});
