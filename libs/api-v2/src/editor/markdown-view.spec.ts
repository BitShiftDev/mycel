// @vitest-environment jsdom
import { undo, undoDepth } from '@codemirror/commands';
import { ensureSyntaxTree, language, StreamLanguage } from '@codemirror/language';
import { Prec, StateField } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { EditorExtensionRegistry } from './editor-extensions';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from './markdown-view';

const SAVE_DELAY = 50;

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

async function setup(files: Record<string, string>) {
  let time = 1;
  const adapter = new MemoryVaultAdapter(files, () => time++);
  const vault = new Vault(adapter, { device: 'Laptop' });
  await vault.load();
  const saveErrors: unknown[] = [];
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const renderer = new MarkdownRenderService({
    vault,
    metadataCache,
    postProcessors: new PostProcessorRegistry(),
  });
  const views = new ViewRegistry();
  const extensions = new EditorExtensionRegistry();
  views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) =>
      new MarkdownView(leaf, vault, {
        saveDelay: SAVE_DELAY,
        onSaveError: (error) => saveErrors.push(error),
        renderer,
        extensions,
      }),
  );
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);

  async function open(path: string): Promise<MarkdownView> {
    const leaf = await workspace.openFile(path);
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    return view;
  }

  /** Simuliert eine Änderung auf der Festplatte, wie der Watcher sie meldet. */
  async function writeOnDisk(path: string, text: string): Promise<void> {
    await adapter.write(path, text);
    await vault.applyChanges([{ type: 'update', path }]);
  }

  function type(view: MarkdownView, text: string, at = view.getViewData().length): void {
    view.editorView.dispatch({ changes: { from: at, insert: text }, userEvent: 'input.type' });
  }

  return { adapter, vault, workspace, saveErrors, extensions, open, writeOnDisk, type };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('MarkdownView', () => {
  it('zeigt die Datei im Editor mit der Struktur, die Themes erwarten', async () => {
    const { open } = await setup({ 'Notiz.md': '# Titel\n\nText' });
    const view = await open('Notiz.md');

    expect(view.getViewData()).toBe('# Titel\n\nText');
    expect(view.getDisplayText()).toBe('Notiz');
    expect(view.getState()).toEqual({ file: 'Notiz.md', mode: 'source' });
    const sourceEl = view.contentEl.querySelector('.markdown-source-view.mod-cm6.is-live-preview');
    expect(sourceEl?.querySelector('.cm-editor .cm-content')).not.toBeNull();
    expect(view.containerEl.dataset['type']).toBe('markdown');
  });

  it('speichert kurz nach der letzten Eingabe', async () => {
    vi.useFakeTimers();
    const { adapter, open, type } = await setup({ 'Notiz.md': 'Hallo' });
    const view = await open('Notiz.md');

    type(view, ' Welt');
    await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1);
    expect(await adapter.read('Notiz.md')).toBe('Hallo');

    type(view, '!');
    await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1);
    expect(await adapter.read('Notiz.md')).toBe('Hallo');
    await vi.advanceTimersByTimeAsync(1);
    expect(await adapter.read('Notiz.md')).toBe('Hallo Welt!');
    expect(view.getViewData()).toBe('Hallo Welt!');
  });

  it('speichert Ungespeichertes beim Schließen und beim Dateiwechsel', async () => {
    const { adapter, workspace, open, type } = await setup({ 'a.md': 'A', 'b.md': 'B' });
    const view = await open('a.md');
    type(view, '1');
    const same = await open('b.md');
    expect(same).toBe(view);
    expect(await adapter.read('a.md')).toBe('A1');
    expect(view.getViewData()).toBe('B');

    type(view, '2');
    await workspace.dispose();
    expect(await adapter.read('b.md')).toBe('B2');
  });

  it('übernimmt Änderungen von der Festplatte und behält den Cursor', async () => {
    const { open, writeOnDisk } = await setup({ 'Notiz.md': 'Anfang Ende' });
    const view = await open('Notiz.md');
    view.editorView.dispatch({ selection: { anchor: 'Anfang Ende'.length } });

    await writeOnDisk('Notiz.md', 'Anfang Mitte Ende');
    await vi.waitFor(() => expect(view.getViewData()).toBe('Anfang Mitte Ende'));
    expect(view.editorView.state.selection.main.head).toBe('Anfang Mitte Ende'.length);
  });

  it('schreibt die übernommene Änderung nicht zurück und meldet eigene Schreibvorgänge nicht', async () => {
    vi.useFakeTimers();
    const { adapter, vault, open, type, writeOnDisk } = await setup({ 'Notiz.md': 'A' });
    const view = await open('Notiz.md');
    const reconcile = vi.spyOn(vault, 'reconcile');

    await writeOnDisk('Notiz.md', 'B');
    await vi.waitFor(() => expect(view.getViewData()).toBe('B'));
    await vi.advanceTimersByTimeAsync(SAVE_DELAY * 2);
    expect(reconcile).not.toHaveBeenCalled();

    type(view, 'C');
    await view.save();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY * 2);
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(await adapter.read('Notiz.md')).toBe('BC');
    expect(view.getViewData()).toBe('BC');
  });

  it('behält ungespeicherte Eingaben, wenn sich die Datei gleichzeitig ändert', async () => {
    const { adapter, open, type, writeOnDisk } = await setup({ 'Notiz.md': 'A' });
    const view = await open('Notiz.md');
    type(view, 'B');

    await writeOnDisk('Notiz.md', 'X');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(view.getViewData()).toBe('AB');
    await view.save();
    expect(await adapter.read('Notiz.md')).toBe('AB');
    // Die andere Fassung liegt vollständig daneben, auch bei weiterem Speichern nur einmal.
    type(view, 'C');
    await view.save();
    const { files } = await adapter.list('/');
    expect(files).toHaveLength(2);
    const copy = files.find((path) => path.startsWith('Notiz (Konflikt, Laptop, '))!;
    expect(await adapter.read(copy)).toBe('X');
    expect(await adapter.read('Notiz.md')).toBe('ABC');
  });

  it('führt Änderungen an verschiedenen Stellen beim Speichern zusammen', async () => {
    const { adapter, open, type, writeOnDisk } = await setup({ 'Notiz.md': 'oben\n\nunten' });
    const view = await open('Notiz.md');
    type(view, ' eigen');
    view.editorView.dispatch({ selection: { anchor: view.getViewData().length } });

    await writeOnDisk('Notiz.md', 'oben fremd\n\nunten');
    await view.save();
    expect(view.getViewData()).toBe('oben fremd\n\nunten eigen');
    expect(await adapter.read('Notiz.md')).toBe('oben fremd\n\nunten eigen');
    expect((await adapter.list('/')).files).toEqual(['Notiz.md']);
    // Der Cursor bleibt, wo getippt wird, und Rückgängig nimmt nur Eigenes zurück.
    expect(view.editorView.state.selection.main.head).toBe(view.getViewData().length);
    undo(view.editorView);
    expect(view.getViewData()).toBe('oben fremd\n\nunten');
  });

  it('sieht vor dem Schreiben nach, auch wenn der Watcher noch nichts gemeldet hat', async () => {
    const { adapter, open, type } = await setup({ 'Notiz.md': 'a\nb' });
    const view = await open('Notiz.md');
    type(view, '!');
    await adapter.write('Notiz.md', 'A\nb');
    await view.save();
    expect(await adapter.read('Notiz.md')).toBe('A\nb!');
    expect(view.hasUnsavedChanges()).toBe(false);
  });

  it('behält Text, der während des Speicherns dazukommt', async () => {
    const { adapter, open, type } = await setup({ 'Notiz.md': 'a\nb' });
    const view = await open('Notiz.md');
    type(view, '1');
    await adapter.write('Notiz.md', 'A\nb');
    const write = adapter.write.bind(adapter);
    vi.spyOn(adapter, 'write').mockImplementationOnce(async (path, data) => {
      type(view, '2');
      await write(path, data);
    });
    const first = view.save();
    const second = view.save();
    await Promise.all([first, second]);
    expect(view.getViewData()).toBe('A\nb12');
    expect(await adapter.read('Notiz.md')).toBe('A\nb12');
  });

  it('schreibt nichts, wenn sich die Konfliktkopie nicht anlegen lässt', async () => {
    const { adapter, saveErrors, open, type } = await setup({ 'Notiz.md': 'A' });
    const view = await open('Notiz.md');
    type(view, 'B');
    await adapter.write('Notiz.md', 'X');
    vi.spyOn(adapter, 'write').mockRejectedValueOnce(new Error('voll'));
    await view.save();
    expect(saveErrors).toHaveLength(1);
    expect(await adapter.read('Notiz.md')).toBe('X');

    await view.save();
    expect(await adapter.read('Notiz.md')).toBe('AB');
    expect((await adapter.list('/')).files).toHaveLength(2);
  });

  it('legt eine Datei wieder an, die beim Speichern fehlt', async () => {
    const { adapter, open, type } = await setup({ 'Notiz.md': 'A' });
    const view = await open('Notiz.md');
    type(view, 'B');
    await adapter.trash('Notiz.md');
    await view.save();
    expect(await adapter.read('Notiz.md')).toBe('AB');
  });

  it('schreibt eine Datei mit Windows-Zeilenenden nicht um, nur weil sie offen war', async () => {
    const { adapter, open, type, writeOnDisk } = await setup({ 'Notiz.md': 'a\r\nb' });
    const view = await open('Notiz.md');
    expect(view.hasUnsavedChanges()).toBe(false);
    type(view, '!');
    await writeOnDisk('Notiz.md', 'A\r\nb');
    await view.save();
    expect(await adapter.read('Notiz.md')).toBe('A\r\nb!');
    expect((await adapter.list('/')).files).toEqual(['Notiz.md']);
  });

  it('zeigt den Ordnerpfad als Brotkrumen vor dem unveränderten Titel', async () => {
    const { vault, open } = await setup({ 'Projekte/Alt/Plan.md': 'Text', 'Stamm.md': 'Text' });
    const view = await open('Projekte/Alt/Plan.md');
    const crumbs = view.headerEl.querySelector<HTMLElement>('.view-header-breadcrumbs')!;

    expect(crumbs.hidden).toBe(false);
    expect([...crumbs.querySelectorAll('.view-header-crumb')].map((c) => c.textContent)).toEqual([
      'Projekte',
      'Alt',
    ]);
    expect(view.titleEl.textContent).toBe('Plan');

    await vault.rename(vault.getFile('Projekte/Alt/Plan.md')!, 'Projekte/Neu/Plan.md');
    expect([...crumbs.querySelectorAll('.view-header-crumb')].map((c) => c.textContent)).toEqual([
      'Projekte',
      'Neu',
    ]);

    const root = await open('Stamm.md');
    expect(root.headerEl.querySelector<HTMLElement>('.view-header-breadcrumbs')!.hidden).toBe(true);
  });

  it('folgt dem Umbenennen und schließt den Tab, wenn die Datei gelöscht wird', async () => {
    const { vault, workspace, open } = await setup({ 'Alt.md': 'Text' });
    const view = await open('Alt.md');

    await vault.rename(vault.getFile('Alt.md')!, 'Neu.md');
    expect(view.getDisplayText()).toBe('Neu');
    expect(view.getState()).toEqual({ file: 'Neu.md', mode: 'source' });

    await vault.trash(vault.getFile('Neu.md')!);
    await workspace.whenIdle();
    expect(workspace.getLeavesOfType(MARKDOWN_VIEW_TYPE)).toEqual([]);
  });

  it('behält ungespeicherten Text, wenn die Notiz außerhalb gelöscht wird', async () => {
    const { adapter, vault, workspace, open, type } = await setup({ 'O/Notiz.md': 'A' });
    const restored: string[] = [];
    vault.onRestore((file) => restored.push(file.path));
    const view = await open('O/Notiz.md');
    type(view, 'B');
    await adapter.trash('O');
    await vault.applyChanges([{ type: 'delete', path: 'O' }]);
    await vi.waitFor(async () => expect(await adapter.read('O/Notiz.md')).toBe('AB'));
    await view.save();

    expect(restored).toEqual(['O/Notiz.md']);
    expect(vault.getFile('O/Notiz.md')).toBe(view.file);
    expect(workspace.getLeavesOfType(MARKDOWN_VIEW_TYPE)).toHaveLength(1);
    type(view, 'C');
    await view.save();
    expect(await adapter.read('O/Notiz.md')).toBe('ABC');

    // Ohne Ungespeichertes und beim Löschen in Mycel selbst bleibt sie weg.
    type(view, 'D');
    await vault.trash(view.file!);
    await workspace.whenIdle();
    expect(await adapter.stat('O/Notiz.md')).toBeNull();
    expect(workspace.getLeavesOfType(MARKDOWN_VIEW_TYPE)).toEqual([]);
  });

  it('meldet Fehler beim Speichern und versucht es beim nächsten Mal erneut', async () => {
    const { adapter, saveErrors, open, type } = await setup({ 'Notiz.md': 'A' });
    const view = await open('Notiz.md');
    const write = vi.spyOn(adapter, 'write').mockRejectedValueOnce(new Error('voll'));

    expect(view.hasUnsavedChanges()).toBe(false);
    type(view, 'B');
    expect(view.hasUnsavedChanges()).toBe(true);
    await view.save();
    expect(saveErrors).toHaveLength(1);
    expect(view.hasUnsavedChanges()).toBe(true);
    expect(view.lastSaveError).toEqual(new Error('voll'));
    await view.save();
    expect(write).toHaveBeenCalledTimes(2);
    expect(await adapter.read('Notiz.md')).toBe('AB');
    expect(view.hasUnsavedChanges()).toBe(false);
    expect(view.lastSaveError).toBeNull();
  });

  it('ist ohne Datei nicht bearbeitbar', async () => {
    const { workspace } = await setup({});
    const leaf = workspace.getLeaf();
    await leaf.setViewState({ type: MARKDOWN_VIEW_TYPE, state: { file: 'fehlt.md' } });
    const view = leaf.view as MarkdownView;
    expect(view.getDisplayText()).toBe('Keine Datei');
    expect(view.editorView.state.facet(EditorView.editable)).toBe(false);
  });

  it('hängt den Editor um, wenn der Tab in ein anderes Fenster wandert', async () => {
    const { open } = await setup({ 'Notiz.md': 'Text' });
    const view = await open('Notiz.md');
    const popout = document.implementation.createHTMLDocument('Popout');

    popout.body.append(view.leaf.containerEl);
    view.leaf.syncDocument();

    expect(view.editorView.root).toBe(popout);
  });

  describe('Leseansicht', () => {
    function readingText(view: MarkdownView): string {
      return view.preview?.sizerEl.textContent ?? '';
    }

    it('schaltet zwischen Bearbeiten und Lesen um und merkt sich den Modus', async () => {
      const { open } = await setup({ 'Notiz.md': '# Titel\n\n**fett**' });
      const view = await open('Notiz.md');
      const reading = view.contentEl.querySelector<HTMLElement>('.markdown-reading-view');
      expect(reading?.hidden).toBe(true);

      await view.toggleMode();
      expect(view.getMode()).toBe('preview');
      expect(reading?.hidden).toBe(false);
      expect(view.contentEl.querySelector<HTMLElement>('.markdown-source-view')?.hidden).toBe(true);
      expect(view.preview?.sizerEl.querySelector('strong')?.textContent).toBe('fett');
      expect(view.getState()).toEqual({ file: 'Notiz.md', mode: 'preview' });

      await view.setState({ file: 'Notiz.md', mode: 'source' });
      expect(view.getMode()).toBe('source');
    });

    it('hat einen Knopf in der Kopfzeile', async () => {
      const { open } = await setup({ 'Notiz.md': 'Text' });
      const view = await open('Notiz.md');
      const button = view.headerEl.querySelector<HTMLButtonElement>('.view-actions .view-action');
      expect(button?.getAttribute('aria-label')).toContain('Leseansicht');
      button?.click();
      await vi.waitFor(() => expect(view.getMode()).toBe('preview'));
      expect(button?.getAttribute('aria-label')).toContain('Bearbeiten');
    });

    it('folgt Änderungen auf der Festplatte', async () => {
      const { open, writeOnDisk } = await setup({ 'Notiz.md': 'alt' });
      const view = await open('Notiz.md');
      await view.setMode('preview');
      await writeOnDisk('Notiz.md', 'neu');
      await vi.waitFor(() => expect(readingText(view)).toBe('neu'));
    });

    it('hakt Aufgaben ab, indem es den Text ändert und speichert', async () => {
      const { adapter, open } = await setup({ 'Notiz.md': '- [ ] a\n- [/] b' });
      const view = await open('Notiz.md');
      await view.setMode('preview');
      const box = (index: number) =>
        view.preview?.sizerEl.querySelectorAll<HTMLInputElement>('input')[index];

      box(0)?.click();
      expect(view.getViewData()).toBe('- [x] a\n- [/] b');
      // Der Abschnitt wird neu gerendert; die alte Checkbox hängt nicht mehr im Dokument.
      await vi.waitFor(() => expect(box(0)?.checked).toBe(true));
      box(1)?.click();
      expect(view.getViewData()).toBe('- [x] a\n- [ ] b');
      await vi.waitFor(async () => expect(await adapter.read('Notiz.md')).toBe('- [x] a\n- [ ] b'));
    });

    it('springt zu Abschnitten im Editor', async () => {
      const { open } = await setup({ 'Notiz.md': '# Eins\n\nText\n\n# Zwei\n\nmehr' });
      const view = await open('Notiz.md');
      view.revealSubpath('#Zwei');
      expect(view.editorView.state.selection.main.head).toBe('# Eins\n\nText\n\n'.length);
    });

    it('markiert einen Bereich und kürzt ihn auf das Textende', async () => {
      const { open } = await setup({ 'Notiz.md': 'Siehe [[Ziel]] dort' });
      const view = await open('Notiz.md');
      view.revealRange(6, 14);
      const { from, to } = view.editorView.state.selection.main;
      expect([from, to]).toEqual([6, 14]);
      view.revealRange(500, 900);
      expect(view.editorView.state.selection.main.head).toBe('Siehe [[Ziel]] dort'.length);
    });
  });
});

/** Erkennbares StateField mit festem Wert; zeigt, ob eine Erweiterung im Editor steckt. */
function marker(value: string) {
  return StateField.define<string>({ create: () => value, update: (current) => current });
}

describe('MarkdownView mit Editor-Erweiterungen', () => {
  it('übernimmt angemeldete Erweiterungen auch in schon offene Editoren', async () => {
    const { extensions, open } = await setup({ 'Notiz.md': 'Text' });
    const view = await open('Notiz.md');
    const field = marker('a');

    const registration = extensions.register(field);
    expect(view.editorView.state.field(field, false)).toBe('a');

    registration.dispose();
    expect(view.editorView.state.field(field, false)).toBeUndefined();
    expect(view.getViewData()).toBe('Text');
  });

  it('baut Erweiterungen je View und liest geänderte Arrays bei refresh neu', async () => {
    const { extensions, open } = await setup({ 'a.md': 'A' });
    const seen: MarkdownView[] = [];
    const perView = marker('je View');
    extensions.register((view) => {
      seen.push(view);
      return perView;
    });
    const view = await open('a.md');
    expect(seen).toContain(view);
    expect(view.editorView.state.field(perView, false)).toBe('je View');

    const list: StateField<string>[] = [];
    extensions.register(list);
    const later = marker('später');
    list.push(later);
    expect(view.editorView.state.field(later, false)).toBeUndefined();
    extensions.refresh();
    expect(view.editorView.state.field(later, false)).toBe('später');
  });

  it('behält die Markdown-Sprache, wenn ein Plugin eine eigene mit Vorrang anmeldet', async () => {
    const { extensions, open } = await setup({ 'a.md': '# Titel\n\n**fett**' });
    // So meldet Templater seine Hervorhebung an: ein Modus im Stil von CodeMirror 5 mit
    // `Prec.high`, der im Vorbild auf dem Markdown-Modus aufsetzt.
    const pluginLanguage = StreamLanguage.define({ token: (stream) => (stream.skipToEnd(), null) });
    extensions.register(Prec.high(pluginLanguage));
    const view = await open('a.md');
    const state = view.editorView.state;

    expect(state.facet(language)).not.toBe(pluginLanguage);
    const tree = ensureSyntaxTree(state, state.doc.length, 1000);
    expect(tree?.topNode.firstChild?.name).toBe('ATXHeading1');
    expect(view.editorView.dom.querySelector('.HyperMD-header-1')).not.toBeNull();
  });

  it('startet ohne eine Erweiterung, die den Zustand nicht bauen lässt', async () => {
    const { extensions, open } = await setup({ 'a.md': 'A' });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    extensions.register({ kaputt: true } as never);
    const view = await open('a.md');
    expect(view.getViewData()).toBe('A');
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('setzt Text wie eine Eingabe und speichert ihn', async () => {
    vi.useFakeTimers();
    const { adapter, open } = await setup({ 'a.md': 'Hallo Welt' });
    const view = await open('a.md');
    view.editorView.dispatch({ selection: { anchor: 9 } });

    view.setViewData('Hallo schöne Welt', false);
    expect(view.getViewData()).toBe('Hallo schöne Welt');
    // Nur der geänderte Mittelteil wird ersetzt; der Cursor wandert mit.
    expect(view.editorView.state.selection.main.head).toBe(16);
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
    expect(await adapter.read('a.md')).toBe('Hallo schöne Welt');

    view.setViewData('Neu', true);
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
    expect(await adapter.read('a.md')).toBe('Neu');
  });

  it('verwirft mit clearHistory nur den Verlauf, nicht den Text', async () => {
    const { open, type } = await setup({ 'a.md': 'A' });
    const view = await open('a.md');
    type(view, 'B');
    expect(undoDepth(view.editorView.state)).toBe(1);
    view.clearHistory();
    expect(view.getViewData()).toBe('AB');
    expect(undoDepth(view.editorView.state)).toBe(0);
  });
});
