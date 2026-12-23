// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MARKDOWN_VIEW_TYPE, MarkdownView } from '../editor/markdown-view';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { entryNameProblem, nameProblemIn } from './entry-names';
import { FileOperations, topLevelEntries } from './file-operations';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

async function setup(files: Record<string, string>, updateLinks?: boolean, syncHeadings = false) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const views = new ViewRegistry();
  views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);
  const operations = new FileOperations({
    vault,
    workspace,
    metadataCache,
    updateLinks: updateLinks === undefined ? undefined : () => updateLinks,
    syncHeadings: () => syncHeadings,
  });
  const entry = (path: string) => {
    const found = vault.getEntry(path);
    if (!found) throw new Error(`${path} fehlt`);
    return found;
  };
  const folder = (path: string) => {
    const found = vault.getFolder(path);
    if (!found) throw new Error(`${path} fehlt`);
    return found;
  };
  const contents = async () =>
    Object.fromEntries(
      await Promise.all(
        vault
          .files()
          .map((item) => item.path)
          .sort()
          .map(async (path) => [path, await adapter.read(path)] as const),
      ),
    );
  return { vault, workspace, metadataCache, operations, entry, folder, contents };
}

describe('Namen', () => {
  it('lässt gewöhnliche Namen zu', () => {
    expect(entryNameProblem('Notiz 1.md', true)).toBeNull();
    expect(entryNameProblem('Übersicht (neu).md', true)).toBeNull();
  });

  it('weist leere, versteckte und unzulässige Namen mit Klartext ab', () => {
    expect(entryNameProblem('  ', true)).toMatch(/leer/);
    expect(entryNameProblem('.geheim.md', true)).toMatch(/Anfang/);
    expect(entryNameProblem('Notiz.', true)).toMatch(/enden/);
    expect(entryNameProblem('a:b.md', true)).toBe('„:“ ist in Namen nicht erlaubt.');
    expect(entryNameProblem('Aux.md', true)).toMatch(/„Aux.md“ ist unter Windows/);
    expect(entryNameProblem('x'.repeat(300), false)).toMatch(/lang/);
  });

  it('verbietet Zeichen, die Links brechen, nur bei Notizen und Ordnern', () => {
    expect(entryNameProblem('a#b.md', true)).toBe('„#“ ist in Namen nicht erlaubt.');
    expect(entryNameProblem('a#b.png', false)).toBeNull();
  });

  it('erkennt vergebene Namen ohne Rücksicht auf Groß- und Kleinschreibung', async () => {
    const { folder, entry } = await setup({ 'Notiz.md': '', 'a/Bild.png': '' });
    expect(nameProblemIn(folder('/'), 'NOTIZ.md', true)).toMatch(/schon eine Datei „Notiz.md“/);
    expect(nameProblemIn(folder('/'), 'Notiz.md', true, entry('Notiz.md'))).toBeNull();
    expect(nameProblemIn(folder('/'), 'a', true)).toMatch(/schon einen Ordner/);
  });
});

describe('Überschrift beim Umbenennen', () => {
  it('setzt die erste Überschrift auf den neuen Namen, Rückgängig nimmt es zurück', async () => {
    const { operations, entry, contents } = await setup(
      { 'Alt.md': '---\ntags: [a]\n---\n\n# Alt\n\nText\n' },
      undefined,
      true,
    );
    const { retitled, changes } = await operations.rename(entry('Alt.md'), 'Neu.md');
    expect(retitled).toBe(1);
    expect(await contents()).toEqual({ 'Neu.md': '---\ntags: [a]\n---\n\n# Neu\n\nText\n' });
    await changes.undo();
    expect(await contents()).toEqual({ 'Alt.md': '---\ntags: [a]\n---\n\n# Alt\n\nText\n' });
  });

  it('lässt abweichende, fehlende und tiefere Überschriften in Ruhe', async () => {
    const { operations, entry, contents } = await setup(
      { 'A.md': '# Anderer Titel\n', 'B.md': 'Text\n# B\n', 'C.md': '## C\n' },
      undefined,
      true,
    );
    for (const name of ['A', 'B', 'C']) {
      const { retitled } = await operations.rename(entry(`${name}.md`), `${name}${name}.md`);
      expect(retitled).toBe(0);
    }
    expect(await contents()).toEqual({
      'AA.md': '# Anderer Titel\n',
      'BB.md': 'Text\n# B\n',
      'CC.md': '## C\n',
    });
  });

  it('folgt der Überschrift auch bei Namen mit Trennern und Windows-Zeilenenden', async () => {
    const { operations, entry, contents } = await setup(
      { 'Plan - A.md': '# Plan: A\r\nText\r\n' },
      undefined,
      true,
    );
    await operations.rename(entry('Plan - A.md'), 'Plan - B.md');
    expect(await contents()).toEqual({ 'Plan - B.md': '# Plan - B\r\nText\r\n' });
  });

  it('ändert nichts beim Verschieben oder mit ausgeschalteter Einstellung', async () => {
    const off = await setup({ 'Alt.md': '# Alt\n' });
    expect((await off.operations.rename(off.entry('Alt.md'), 'Neu.md')).retitled).toBe(0);
    expect(await off.contents()).toEqual({ 'Neu.md': '# Alt\n' });

    const on = await setup({ 'Alt.md': '# Alt\n', 'ziel/x.md': '' }, undefined, true);
    expect((await on.operations.move([on.entry('Alt.md')], on.folder('ziel'))).retitled).toBe(0);
    expect(await on.contents()).toEqual({ 'ziel/Alt.md': '# Alt\n', 'ziel/x.md': '' });
  });

  it('übergeht Dateien, die keine Notizen sind', async () => {
    const { operations, entry, contents } = await setup({ 'a.txt': '# a\n' }, undefined, true);
    expect((await operations.rename(entry('a.txt'), 'b.txt')).retitled).toBe(0);
    expect(await contents()).toEqual({ 'b.txt': '# a\n' });
  });
});

describe('topLevelEntries', () => {
  it('lässt Einträge weg, deren Ordner ebenfalls gewählt ist', async () => {
    const { entry } = await setup({ 'a/b/c.md': '', 'a/d.md': '', 'e.md': '' });
    const result = topLevelEntries([entry('a'), entry('a/b/c.md'), entry('a/d.md'), entry('e.md')]);
    expect(result.map((item) => item.path)).toEqual(['a', 'e.md']);
  });
});

describe('Umbenennen', () => {
  const FILES = {
    'Alt.md': 'Inhalt',
    'Ref.md': 'Siehe [[Alt]], [[Alt#Teil|Text]], ![[Alt]] und [Link](Alt.md).',
    'Frei.md': 'Hier steht [[Anderes]].',
    'Meta.md': '---\nverweis: "[[Alt]]"\n---\n',
  };

  it('zieht Links in anderen Notizen nach und lässt Alias und Abschnitt stehen', async () => {
    const { operations, entry, contents } = await setup(FILES);
    const { relinked } = await operations.rename(entry('Alt.md'), 'Neu.md');
    expect(relinked).toBe(2);
    const files = await contents();
    expect(files['Neu.md']).toBe('Inhalt');
    expect(files['Ref.md']).toBe('Siehe [[Neu]], [[Neu#Teil|Text]], ![[Neu]] und [Link](Neu.md).');
    expect(files['Meta.md']).toContain('verweis: "[[Neu]]"');
    expect(files['Frei.md']).toBe(FILES['Frei.md']);
  });

  it('nimmt Umbenennen und Link-Änderungen mit Rückgängig zurück', async () => {
    const { operations, entry, contents } = await setup(FILES);
    const { changes } = await operations.rename(entry('Alt.md'), 'Neu.md');
    expect(await changes.undo()).toEqual([]);
    expect(await contents()).toEqual(FILES);
  });

  it('lässt Links, wenn die Einstellung sie nicht nachziehen will', async () => {
    const { operations, entry, contents } = await setup(FILES, false);
    const { relinked } = await operations.rename(entry('Alt.md'), 'Neu.md');
    expect(relinked).toBe(0);
    expect((await contents())['Ref.md']).toBe(FILES['Ref.md']);
  });

  it('weist vergebene und ungültige Namen ab, ohne etwas zu ändern', async () => {
    const { operations, entry, contents } = await setup({ ...FILES, 'Neu.md': 'x' });
    await expect(operations.rename(entry('Alt.md'), 'neu.md')).rejects.toThrow(/schon eine Datei/);
    await expect(operations.rename(entry('Alt.md'), 'a/b.md')).rejects.toThrow(/nicht erlaubt/);
    expect(Object.keys(await contents())).toContain('Alt.md');
  });

  it('erlaubt, nur die Schreibweise des eigenen Namens zu ändern', async () => {
    const { operations, entry, vault, contents } = await setup(FILES);
    expect(operations.renameProblem(entry('Alt.md'), 'ALT.md')).toBeNull();
    await operations.rename(entry('Alt.md'), 'ALT.md');
    expect(vault.getFile('ALT.md')).not.toBeNull();
    expect(vault.getFile('Alt.md')).toBeNull();
    // `[[Alt]]` trifft auch als `ALT.md` noch dieselbe Notiz und bleibt deshalb stehen.
    expect((await contents())['Ref.md']).toBe(FILES['Ref.md']);
  });

  it('moveTo legt fehlende Ordner an und zieht Links nach', async () => {
    const { operations, entry, vault, contents } = await setup(FILES);
    const { relinked } = await operations.moveTo(entry('Alt.md'), 'Neu/Ort/Alt 2.md');
    expect(relinked).toBe(2);
    expect(vault.getFile('Neu/Ort/Alt 2.md')).not.toBeNull();
    expect((await contents())['Ref.md']).toContain('[[Alt 2]]');
    const same = await operations.moveTo(entry('Neu/Ort/Alt 2.md'), 'Neu/Ort/Alt 2.md');
    expect(same.changes.isEmpty).toBe(true);
  });

  it('nennt den Namen einer Datei mit demselben Namen nicht um', async () => {
    const { operations, entry } = await setup(FILES);
    const { changes, relinked } = await operations.rename(entry('Alt.md'), 'Alt.md');
    expect(relinked).toBe(0);
    expect(await changes.undo()).toEqual([]);
  });

  it('nimmt offene Notizen mit: Der Editor zeigt den neuen Pfad und behält den Text', async () => {
    const { operations, entry, workspace, vault } = await setup(FILES);
    const file = vault.getFile('Ref.md');
    if (!file) throw new Error('Ref.md fehlt');
    await workspace.openFile('Ref.md');
    await workspace.getLeaf().whenIdle();
    await operations.rename(entry('Alt.md'), 'Neu.md');
    const view = workspace.getLeavesOfType(MARKDOWN_VIEW_TYPE)[0]?.view;
    expect(view instanceof MarkdownView && view.getViewData()).toContain('[[Neu]]');
  });
});

describe('Verschieben', () => {
  it('lässt Namen-Links stehen, solange der Name eindeutig bleibt', async () => {
    const { operations, entry, folder, contents } = await setup({
      'Notiz.md': 'x',
      'Ref.md': '[[Notiz]]',
      'ziel/leer.md': '',
    });
    const { relinked } = await operations.move([entry('Notiz.md')], folder('ziel'));
    expect(relinked).toBe(0);
    const files = await contents();
    expect(files['ziel/Notiz.md']).toBe('x');
    expect(files['Ref.md']).toBe('[[Notiz]]');
  });

  it('schreibt Pfad-Links auf den neuen Pfad um und behält die Schreibweise', async () => {
    const { operations, entry, folder, contents } = await setup({
      'alt/Notiz.md': 'x',
      'Ref.md': '[[alt/Notiz]] und [[alt/Notiz|Alias]]',
      'ziel/leer.md': '',
    });
    await operations.move([entry('alt/Notiz.md')], folder('ziel'));
    expect((await contents())['Ref.md']).toBe('[[ziel/Notiz]] und [[ziel/Notiz|Alias]]');
  });

  it('nimmt den Pfad, wenn der Name am neuen Ort nicht mehr eindeutig wäre', async () => {
    const { operations, entry, folder, contents } = await setup({
      'a/Notiz.md': 'eins',
      'b/Notiz.md': 'zwei',
      'Ref.md': '[[a/Notiz]] [[b/Notiz]]',
      'c/leer.md': '',
    });
    await operations.move([entry('a/Notiz.md')], folder('c'));
    // „Notiz“ allein wäre mehrdeutig; der Link zeigt weiter auf die verschobene Datei.
    expect((await contents())['Ref.md']).toBe('[[c/Notiz]] [[b/Notiz]]');
  });

  it('zieht Links nach, wenn ein Ordner umbenannt wird', async () => {
    const { operations, entry, contents } = await setup({
      'Projekt/Plan.md': 'x',
      'Projekt/Tief/Aufgabe.md': 'y',
      'Ref.md': '[[Projekt/Plan]] [[Projekt/Tief/Aufgabe]] ![[Projekt/Bild.png]]',
      'Projekt/Bild.png': 'png',
    });
    const { relinked } = await operations.rename(entry('Projekt'), 'Vorhaben');
    expect(relinked).toBe(1);
    const files = await contents();
    expect(files['Ref.md']).toBe(
      '[[Vorhaben/Plan]] [[Vorhaben/Tief/Aufgabe]] ![[Vorhaben/Bild.png]]',
    );
    expect(files['Vorhaben/Plan.md']).toBe('x');
  });

  it('rechnet relative Links einer verschobenen Notiz neu', async () => {
    const { operations, entry, folder, contents } = await setup({
      'a/Eins.md': '[Zwei](./Zwei.md) und [Drei](../Drei.md)',
      'a/Zwei.md': '',
      'Drei.md': '',
      'b/leer.md': '',
    });
    await operations.move([entry('a/Eins.md')], folder('b'));
    expect((await contents())['b/Eins.md']).toBe('[Zwei](../a/Zwei.md) und [Drei](../Drei.md)');
  });

  it('bricht ab und lässt alles, wie es war, wenn das Ziel nicht passt', async () => {
    const { operations, entry, folder, contents } = await setup({
      'a/Notiz.md': 'x',
      'b/Notiz.md': 'y',
    });
    await expect(operations.move([entry('a/Notiz.md')], folder('b'))).rejects.toThrow(
      /schon eine Datei/,
    );
    await expect(operations.move([entry('a')], folder('a'))).rejects.toThrow(/in sich selbst/);
    expect(await contents()).toEqual({ 'a/Notiz.md': 'x', 'b/Notiz.md': 'y' });
  });

  it('verschiebt mehrere Einträge zusammen und nimmt sie gemeinsam zurück', async () => {
    const files = { 'a.md': '1', 'b.md': '2', 'ziel/c.md': '3' };
    const { operations, entry, folder, contents } = await setup(files);
    const { changes } = await operations.move([entry('a.md'), entry('b.md')], folder('ziel'));
    expect(Object.keys(await contents())).toEqual(['ziel/a.md', 'ziel/b.md', 'ziel/c.md']);
    await changes.undo();
    expect(await contents()).toEqual(files);
  });

  it('lässt Einträge, die schon im Zielordner liegen, in Ruhe', async () => {
    const { operations, entry, folder } = await setup({ 'ziel/a.md': '' });
    const { changes } = await operations.move([entry('ziel/a.md')], folder('ziel'));
    expect(await changes.undo()).toEqual([]);
  });
});

describe('Löschen', () => {
  const FILES = {
    'Notiz.md': 'Text',
    'ordner/Bild.png': 'bytes',
    'ordner/Tief/Zettel.md': 'Zettel',
  };

  it('verschiebt Dateien und Ordner in den Papierkorb', async () => {
    const { operations, entry, contents, vault } = await setup(FILES);
    const { undoable } = await operations.trash([entry('Notiz.md'), entry('ordner')]);
    expect(undoable).toBe(true);
    expect(await contents()).toEqual({});
    expect(vault.getEntry('ordner')).toBeNull();
  });

  it('bringt mit Rückgängig Ordner samt Bildern und Unterordnern zurück', async () => {
    const { operations, entry, contents, vault } = await setup({
      ...FILES,
      'leer/.keep.md': '',
    });
    const { changes } = await operations.trash([entry('ordner')]);
    expect(vault.getEntry('ordner')).toBeNull();
    expect(await changes.undo()).toEqual([]);
    expect(await contents()).toMatchObject({
      'ordner/Bild.png': 'bytes',
      'ordner/Tief/Zettel.md': 'Zettel',
    });
  });

  it('sichert vorher ungespeicherten Text offener Notizen', async () => {
    const { operations, entry, workspace, vault } = await setup(FILES);
    await workspace.openFile('Notiz.md');
    await workspace.getLeaf().whenIdle();
    const view = workspace.getLeavesOfType(MARKDOWN_VIEW_TYPE)[0]?.view;
    if (!(view instanceof MarkdownView)) throw new Error('Editor fehlt');
    view.setViewData('Neuer Text');
    const { changes } = await operations.trash([entry('Notiz.md')]);
    await changes.undo();
    expect(await vault.adapter.read('Notiz.md')).toBe('Neuer Text');
  });

  it('meldet, was seither anderswo entstanden ist, statt es zu überschreiben', async () => {
    const { operations, entry, vault } = await setup(FILES);
    const { changes } = await operations.trash([entry('Notiz.md')]);
    await vault.create('Notiz.md', 'Neu angelegt');
    expect(await changes.undo()).toEqual(['Notiz.md']);
    expect(await vault.adapter.read('Notiz.md')).toBe('Neu angelegt');
  });
});

describe('Anlegen und Duplizieren', () => {
  it('legt Ordner und Notizen mit freiem Namen an', async () => {
    const { operations, folder, vault } = await setup({ 'Neuer Ordner/a.md': '' });
    const created = await operations.createFolder(folder('/'));
    expect(created.path).toBe('Neuer Ordner 1');
    const note = await operations.createNote(folder('/'));
    expect(note.path).toBe('Unbenannt.md');
    expect((await operations.createNote(folder('/'))).path).toBe('Unbenannt 1.md');
    expect(vault.getFolder('Neuer Ordner 1')).toBe(created);
  });

  it('dupliziert Notizen mit offenem Text und Bilder als Bytes', async () => {
    const { operations, entry, vault, contents } = await setup({
      'Notiz.md': 'Text',
      'Bild.png': 'px',
    });
    const note = await operations.duplicate(vault.getFile('Notiz.md')!);
    expect(note.file.path).toBe('Notiz Kopie.md');
    const image = await operations.duplicate(vault.getFile('Bild.png')!);
    expect(image.file.path).toBe('Bild Kopie.png');
    expect((await operations.duplicate(vault.getFile('Notiz.md')!)).file.path).toBe(
      'Notiz Kopie 1.md',
    );
    expect(await contents()).toMatchObject({ 'Notiz Kopie.md': 'Text', 'Bild Kopie.png': 'px' });
    await image.changes.undo();
    expect(vault.getEntry('Bild Kopie.png')).toBeNull();
    expect(entry('Bild.png')).toBeTruthy();
  });
});
