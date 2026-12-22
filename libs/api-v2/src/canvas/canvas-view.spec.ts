// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { parseCanvas } from '@mycel/core/canvas';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CommandRegistry } from '../commands/command-registry';
import { Keymap } from '../keymap/keymap';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { createCanvasFile, followCanvasRenames } from './canvas-files';
import { resizedRect } from './canvas-pointer';
import { CANVAS_EXTENSION, CANVAS_VIEW_TYPE, CanvasView } from './canvas-view';

const SAVE_DELAY = 20;

const CANVAS = JSON.stringify({
  nodes: [
    { id: 'a', type: 'text', text: '- [ ] offen', x: 0, y: 0, width: 200, height: 100 },
    { id: 'b', type: 'file', file: 'Notiz.md', x: 400, y: 0, width: 200, height: 200 },
    { id: 'g', type: 'group', label: 'Rahmen', x: -20, y: -20, width: 240, height: 140 },
    { id: 'l', type: 'link', url: 'javascript:alert(1)', x: 0, y: 400, width: 200, height: 100 },
  ],
  edges: [{ id: 'e', fromNode: 'a', toNode: 'b', label: 'zeigt' }],
});

beforeAll(() => {
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const renderer = new MarkdownRenderService({
    vault,
    metadataCache,
    postProcessors: new PostProcessorRegistry(),
  });
  const opened: string[] = [];
  renderer.linkOpener = (linktext) => opened.push(linktext);
  const keymap = new Keymap({ commands: new CommandRegistry(), isMac: false });
  const views = new ViewRegistry();
  views.register(
    CANVAS_VIEW_TYPE,
    (leaf) => new CanvasView(leaf, { renderer, keymap, saveDelay: SAVE_DELAY }),
  );
  views.registerExtensions([CANVAS_EXTENSION], CANVAS_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);

  async function open(path: string) {
    const leaf = await workspace.openFile(path);
    document.body.append(leaf.containerEl);
    const view = leaf.view;
    if (!(view instanceof CanvasView) || !view.controller) throw new Error('Kein Canvas');
    const board = view.controller.board;
    const find = <T extends Element = HTMLElement>(selector: string) => {
      const el = view.contentEl.querySelector<T>(selector);
      if (!el) throw new Error(`„${selector}“ fehlt`);
      return el;
    };
    const node = (id: string) => find(`.canvas-node[data-node-id="${id}"]`);
    return { view, controller: view.controller, board, find, node };
  }
  const saved = async (path: string) => parseCanvas(await adapter.read(path));
  return { adapter, vault, workspace, open, saved, opened };
}

function key(target: Element, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

function pointer(target: Element, type: string, x: number, y: number, init: MouseEventInit = {}) {
  target.dispatchEvent(
    new MouseEvent(type, {
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      bubbles: true,
      cancelable: true,
      ...init,
    }),
  );
}

describe('CanvasView', () => {
  it('zeigt Karten, Gruppe und Verbindung mit den Strukturklassen', async () => {
    const { open } = await setup({ 'Plan.canvas': CANVAS, 'Notiz.md': '# Inhalt der Notiz' });
    const { view, find, node } = await open('Plan.canvas');

    expect(view.getDisplayText()).toBe('Plan');
    await vi.waitFor(() => expect(node('b').textContent).toContain('Inhalt der Notiz'));
    expect(node('a').querySelector('input.task-list-item-checkbox')).not.toBeNull();
    expect(node('g').classList.contains('canvas-node-group')).toBe(true);
    expect(node('g').querySelector('.canvas-group-label')?.textContent).toBe('Rahmen');
    expect(find('.canvas-path-label').textContent).toBe('zeigt');
    expect(find('.canvas-edges .canvas-display-path').getAttribute('d')).toMatch(/^M 200 50 C/);
  });

  it('macht Adressen mit gefährlichem Schema nicht anklickbar', async () => {
    const { open } = await setup({ 'Plan.canvas': CANVAS });
    const { node } = await open('Plan.canvas');
    expect(node('l').textContent).toContain('javascript:alert(1)');
    expect(node('l').querySelector('a')).toBeNull();
  });

  it('speichert nicht, solange nichts geändert wurde', async () => {
    const { adapter, open, workspace } = await setup({ 'Plan.canvas': CANVAS });
    const { view } = await open('Plan.canvas');
    view.leaf.detach();
    await view.leaf.whenIdle();
    await workspace.whenIdle();
    expect(await adapter.read('Plan.canvas')).toBe(CANVAS);
  });

  it('entfernt mit Entf sofort und holt mit Rückgängig alles zurück', async () => {
    const { open, saved } = await setup({ 'Plan.canvas': CANVAS });
    const { board, find } = await open('Plan.canvas');
    board.select(['a']);
    expect(key(board.wrapperEl, 'Delete').defaultPrevented).toBe(true);

    await vi.waitFor(async () => expect((await saved('Plan.canvas')).edges).toEqual([]));
    expect(document.querySelector('.notice')?.textContent).toContain('Karte entfernt');
    document.querySelector<HTMLButtonElement>('.notice button')?.click();
    expect(find('.canvas-path-label').textContent).toBe('zeigt');
    await vi.waitFor(async () => expect((await saved('Plan.canvas')).edges).toHaveLength(1));
  });

  it('verschiebt eine Gruppe mit ihrem Inhalt und rastet ein', async () => {
    const { open, saved } = await setup({ 'Plan.canvas': CANVAS });
    const { board, node } = await open('Plan.canvas');
    const label = node('g').querySelector('.canvas-group-label')!;

    pointer(label, 'pointerdown', 0, 0);
    pointer(board.wrapperEl, 'pointermove', 103, 57);
    pointer(board.wrapperEl, 'pointerup', 103, 57);

    await vi.waitFor(async () => {
      const nodes = (await saved('Plan.canvas')).nodes;
      expect(nodes.find((item) => item.id === 'g')).toMatchObject({ x: 80, y: 40 });
      expect(nodes.find((item) => item.id === 'a')).toMatchObject({ x: 100, y: 60 });
      expect(nodes.find((item) => item.id === 'b')).toMatchObject({ x: 400, y: 0 });
    });
    board.undo();
    expect(board.node('a')).toMatchObject({ x: 0, y: 0 });
  });

  it('verbindet durch Ziehen vom Ansatzpunkt; ins Leere entsteht eine neue Karte', async () => {
    const { open } = await setup({ 'Plan.canvas': CANVAS });
    const { board, node } = await open('Plan.canvas');
    // Ohne Layout ist der Ausschnitt in Tests unverschoben: Bildschirm gleich Welt.
    board.setCamera({ x: 0, y: 0, zoom: 1 });
    const point = node('b').querySelector('[data-side="bottom"]')!;

    pointer(point, 'pointerdown', 500, 200);
    pointer(board.wrapperEl, 'pointermove', 100, 450);
    pointer(board.wrapperEl, 'pointerup', 100, 450);
    expect(board.shown.edges.at(-1)).toMatchObject({ fromNode: 'b', toNode: 'l' });

    pointer(point, 'pointerdown', 500, 200);
    pointer(board.wrapperEl, 'pointermove', 500, 600);
    pointer(board.wrapperEl, 'pointerup', 500, 600);
    const edge = board.shown.edges.at(-1)!;
    expect(board.node(edge.toNode)).toMatchObject({ type: 'text', text: '' });
    expect(edge.toSide).toBe('top');
    expect(board.editing).toBe(edge.toNode);
  });

  it('legt per Doppelklick eine Karte an, deren Text beim Schreiben gespeichert wird', async () => {
    const { open, saved } = await setup({ 'Leer.canvas': '' });
    const { board, find } = await open('Leer.canvas');
    expect(find('.canvas-empty-hint').hidden).toBe(false);

    board.wrapperEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const id = board.editing!;
    expect(find('.canvas-empty-hint').hidden).toBe(true);
    const editor = find('.canvas-node .cm-content');
    expect(document.activeElement).toBe(editor);
    // Der Editor schluckt seine Tasten selbst: Entf entfernt keine Karte.
    key(editor, 'Delete');
    expect(board.node(id)).not.toBeNull();

    const view = board.view(id)!;
    const { EditorView } = await import('@codemirror/view');
    EditorView.findFromDOM(view.el)!.dispatch({ changes: { from: 0, insert: 'Neu' } });
    await vi.waitFor(async () =>
      expect((await saved('Leer.canvas')).nodes[0]).toMatchObject({ type: 'text', text: 'Neu' }),
    );
    key(editor, 'Escape');
    expect(board.editing).toBeNull();
    await vi.waitFor(() => expect(view.contentEl.textContent).toContain('Neu'));
  });

  it('hakt Aufgaben in Text- und Dateikarten ab', async () => {
    const { adapter, open, saved } = await setup({
      'Plan.canvas': CANVAS,
      'Notiz.md': 'Davor\n\n- [ ] in der Notiz',
    });
    const { node } = await open('Plan.canvas');
    await vi.waitFor(() => expect(node('b').querySelector('input')).not.toBeNull());

    node('a').querySelector<HTMLInputElement>('input.task-list-item-checkbox')!.click();
    node('b').querySelector<HTMLInputElement>('input.task-list-item-checkbox')!.click();
    await vi.waitFor(async () => {
      expect((await saved('Plan.canvas')).nodes[0]).toMatchObject({ text: '- [x] offen' });
      expect(await adapter.read('Notiz.md')).toBe('Davor\n\n- [x] in der Notiz');
    });
  });

  it('behält beim Neuzeichnen einer Dateikarte die Vorschau', async () => {
    const { vault, open } = await setup({ 'Plan.canvas': CANVAS, 'Notiz.md': 'Alt' });
    const { node } = await open('Plan.canvas');
    await vi.waitFor(() => expect(node('b').textContent).toContain('Alt'));
    const preview = node('b').querySelector('.markdown-preview-view');

    await vault.modify(vault.getFile('Notiz.md')!, 'Neu');
    await vi.waitFor(() => expect(node('b').textContent).toContain('Neu'));
    expect(node('b').querySelector('.markdown-preview-view')).toBe(preview);

    await vault.trash(vault.getFile('Notiz.md')!);
    await vi.waitFor(() => expect(node('b').textContent).toContain('gibt es nicht'));
    await vault.create('Notiz.md', 'Wieder da');
    await vi.waitFor(() => expect(node('b').textContent).toContain('Wieder da'));
    expect(node('b').querySelector('.canvas-node-message')).toBeNull();
  });

  it('öffnet Dateikarten über den Link-Öffner', async () => {
    const { open, opened } = await setup({ 'Plan.canvas': CANVAS, 'Notiz.md': 'x' });
    const { board } = await open('Plan.canvas');
    board.select(['b']);
    key(board.wrapperEl, 'Enter');
    expect(opened).toEqual(['Notiz.md']);
  });

  it('zieht umbenannte Dateien nach und speichert', async () => {
    const { vault, open, saved } = await setup({ 'Plan.canvas': CANVAS, 'Notiz.md': 'x' });
    const { board } = await open('Plan.canvas');
    await vault.rename(vault.getFile('Notiz.md')!, 'Archiv.md');
    expect(board.node('b')).toMatchObject({ file: 'Archiv.md' });
    await vi.waitFor(async () =>
      expect((await saved('Plan.canvas')).nodes[1]).toMatchObject({ file: 'Archiv.md' }),
    );
  });

  it('übernimmt Änderungen von außen', async () => {
    const { adapter, vault, open } = await setup({ 'Plan.canvas': CANVAS });
    const { board } = await open('Plan.canvas');
    await adapter.write(
      'Plan.canvas',
      '{"nodes":[{"id":"z","type":"text","text":"neu","x":0,"y":0,"width":1,"height":1}]}',
    );
    await vault.applyChanges([{ path: 'Plan.canvas' } as never]);
    await vi.waitFor(() => expect(board.shown.nodes.map((node) => node.id)).toEqual(['z']));
    expect(board.history.canUndo).toBe(false);
  });

  it('führt eigene und fremde Änderungen Karte für Karte zusammen', async () => {
    const { adapter, vault, board, saved } = await openWithForeignCard();
    await vault.applyChanges([{ path: 'Plan.canvas' } as never]);
    await vi.waitFor(() => expect(board.node('fremd')).not.toBeNull());
    await vi.waitFor(async () => {
      const ids = (await saved('Plan.canvas')).nodes.map((node: { id: string }) => node.id);
      expect(ids).toContain('fremd');
      expect(ids).toHaveLength(board.shown.nodes.length);
    });
    expect((await adapter.list('/')).files.filter((path) => path.includes('Konflikt'))).toEqual([]);
    // Rückgängig nimmt nur die eigene Karte zurück.
    const count = board.shown.nodes.length;
    board.undo();
    expect(board.shown.nodes).toHaveLength(count - 1);
    expect(board.node('fremd')).not.toBeNull();
  });

  it('behält eine eigene Änderung, wenn das Canvas außerhalb gelöscht wird', async () => {
    const { adapter, vault, view } = await openWithForeignCard();
    await adapter.trash('Plan.canvas');
    await vault.applyChanges([{ type: 'delete', path: 'Plan.canvas' }]);
    await view.controller!.save();
    expect(view.file).toBe(vault.getFile('Plan.canvas'));
    expect(JSON.parse(await adapter.read('Plan.canvas')).nodes.length).toBeGreaterThan(1);
  });

  it('legt eine unlesbare fremde Fassung daneben, statt sie zu überschreiben', async () => {
    const { adapter, view } = await openWithForeignCard('{ kaputt');
    await view.controller!.save();
    const copy = (await adapter.list('/')).files.find((path) => path.includes('Konflikt'))!;
    expect(await adapter.read(copy)).toBe('{ kaputt');
  });

  /** Offenes Canvas mit einer eigenen, ungespeicherten Karte; die Datei ist inzwischen anders. */
  async function openWithForeignCard(text?: string) {
    const context = await setup({ 'Plan.canvas': CANVAS });
    const opened = await context.open('Plan.canvas');
    opened.board.addTextCard();
    const canvas = JSON.parse(CANVAS);
    canvas.nodes.push({ id: 'fremd', type: 'text', text: 'x', x: 900, y: 0, width: 9, height: 9 });
    await context.adapter.write('Plan.canvas', text ?? JSON.stringify(canvas));
    return { ...context, ...opened };
  }

  it('zeigt eine kaputte Datei als Fehler und überschreibt sie nie', async () => {
    const { adapter, open, workspace } = await setup({ 'Kaputt.canvas': '{ "nodes": [' });
    const { view, board, find } = await open('Kaputt.canvas');
    expect(find('.canvas-error').textContent).toContain('bleibt unverändert');
    board.addTextCard();
    board.addGroup();
    view.leaf.detach();
    await workspace.whenIdle();
    expect(await adapter.read('Kaputt.canvas')).toBe('{ "nodes": [');
  });

  it('kopiert und fügt Karten ein', async () => {
    const { open } = await setup({ 'Plan.canvas': CANVAS });
    const { board } = await open('Plan.canvas');
    const clipboard = new Map<string, string>();
    const send = (type: string) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', {
        value: {
          setData: (format: string, value: string) => clipboard.set(format, value),
          getData: (format: string) => clipboard.get(format) ?? '',
        },
      });
      board.wrapperEl.dispatchEvent(event);
    };
    board.select(['a', 'b']);
    send('copy');
    send('paste');
    expect(board.shown.nodes).toHaveLength(6);
    expect(board.shown.edges).toHaveLength(2);

    clipboard.set('text/plain', 'https://example.org/seite');
    send('paste');
    expect(board.shown.nodes.at(-1)).toMatchObject({ type: 'link' });
  });

  it('läuft mit Tab durch die Karten und gibt den Fokus am Ende frei', async () => {
    const { open } = await setup({ 'Plan.canvas': CANVAS });
    const { board } = await open('Plan.canvas');
    const seen: string[] = [];
    for (let step = 0; step < 4; step++) {
      expect(key(board.wrapperEl, 'Tab').defaultPrevented).toBe(true);
      seen.push([...board.selection][0]!);
    }
    expect(seen).toEqual(['g', 'a', 'b', 'l']);
    expect(key(board.wrapperEl, 'Tab').defaultPrevented).toBe(false);
  });
});

describe('Canvas-Dateien', () => {
  it('legt Canvas-Dateien mit freiem Namen an', async () => {
    const { vault } = await setup({ 'Unbenannt.canvas': '' });
    const file = await createCanvasFile(vault);
    expect(file.path).toBe('Unbenannt 1.canvas');
    expect(parseCanvas(await vault.read(file)).nodes).toEqual([]);
  });

  it('zieht Umbenennungen in geschlossenen Canvas-Dateien nach', async () => {
    const { vault, saved } = await setup({
      'Plan.canvas': CANVAS,
      'Kaputt.canvas': 'nein',
      'Notiz.md': 'x',
    });
    followCanvasRenames(vault, () => false);
    const note = vault.getFile('Notiz.md')!;
    await vault.rename(note, 'Zwischen.md');
    await vault.rename(note, 'Ziel.md');
    await vi.waitFor(async () =>
      expect((await saved('Plan.canvas')).nodes[1]).toMatchObject({ file: 'Ziel.md' }),
    );
  });
});

describe('resizedRect', () => {
  const node = { x: 0, y: 0, width: 200, height: 100 };
  const exact = (value: number) => value;

  it('bewegt nur die gezogenen Seiten', () => {
    expect(resizedRect(node, 'se', 50, 20, exact)).toEqual({ x: 0, y: 0, width: 250, height: 120 });
    expect(resizedRect(node, 'w', -30, 99, exact)).toEqual({
      x: -30,
      y: 0,
      width: 230,
      height: 100,
    });
  });

  it('hält eine Mindestgröße', () => {
    expect(resizedRect(node, 'nw', 900, 900, exact)).toEqual({
      x: 120,
      y: 40,
      width: 80,
      height: 60,
    });
  });
});
