// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VaultChanges } from '../editor/vault-changes';
import { Workbench } from '../workbench/workbench';
import { BaseView } from '../views/view';
import { Workspace } from '../workspace/workspace';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import { FileActions } from './file-actions';
import { FileOperations } from './file-operations';
import {
  FILE_EXPLORER_VIEW_TYPE,
  FileExplorerView,
  type FileExplorerOptions,
} from './file-explorer-view';
import { sortedChildren } from './sort-entries';

class NoteView extends BaseView {
  file = '';

  getViewType(): string {
    return 'note';
  }

  getDisplayText(): string {
    return this.file;
  }

  override getState(): Record<string, unknown> {
    return { file: this.file };
  }

  override async setState(state: Readonly<Record<string, unknown>>): Promise<void> {
    this.file = String(state['file'] ?? '');
  }
}

const FILES = {
  'Notiz 10.md': '',
  'notiz 2.md': '',
  'Bild.png': '',
  'Zettel/Tief/a.md': '',
  'archiv/b.md': '',
};

async function setup(
  openInSystem?: (path: string) => Promise<void>,
  files: Record<string, string> = FILES,
  openFolder?: FileExplorerOptions['openFolder'],
) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  const onError = vi.fn();
  const offerUndo = vi.fn<(document: Document, message: string, changes: VaultChanges) => void>();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  workbench.views.register('note', (leaf: WorkspaceLeaf) => new NoteView(leaf));
  workbench.views.registerExtensions(['md'], 'note');
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
    ...(openInSystem ? { openInSystem } : {}),
  });
  const operations = new FileOperations({ vault, workspace, metadataCache });
  const actions = new FileActions({
    workbench,
    vault,
    operations,
    offerUndo,
    onError: (what, error) => onError(new Error(`${what}: ${String(error)}`)),
  });
  workbench.views.register(
    FILE_EXPLORER_VIEW_TYPE,
    (leaf) =>
      new FileExplorerView(leaf, {
        workbench,
        vault,
        actions,
        onError,
        ...(openFolder ? { openFolder } : {}),
      }),
  );
  const leaf = await workspace.ensureDockLeaf('left', FILE_EXPLORER_VIEW_TYPE);
  const view = leaf.view as FileExplorerView;
  document.body.append(leaf.containerEl);
  const rows = () =>
    [...view.contentEl.querySelectorAll<HTMLElement>('.tree-item-self')].map(
      (row) => row.dataset['path'],
    );
  const row = (path: string) =>
    view.contentEl.querySelector<HTMLElement>(`.tree-item-self[data-path="${path}"]`)!;
  const press = (path: string, key: string) =>
    row(path).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  return { vault, workbench, workspace, view, rows, row, press, onError, offerUndo };
}

afterEach(() => document.body.replaceChildren());

describe('sortedChildren', () => {
  it('lists folders first and sorts names naturally', async () => {
    const vault = new Vault(new MemoryVaultAdapter(FILES));
    await vault.load();
    expect(sortedChildren(vault.root).map((entry) => entry.name)).toEqual([
      'archiv',
      'Zettel',
      'Bild.png',
      'notiz 2.md',
      'Notiz 10.md',
    ]);
  });
});

describe('FileExplorerView', () => {
  it('shows the tree with the theme classes, folders closed', async () => {
    const { view, rows, row } = await setup();
    expect(view.contentEl.classList.contains('nav-files-container')).toBe(true);
    expect(rows()).toEqual(['archiv', 'Zettel', 'Bild.png', 'notiz 2.md', 'Notiz 10.md']);
    expect(row('archiv').className).toContain('nav-folder-title');
    expect(row('Bild.png').querySelector('.nav-file-tag')?.textContent).toBe('png');
    expect(row('notiz 2.md').querySelector('.nav-file-title-content')?.textContent).toBe('notiz 2');
  });

  it('shows Myko and „Neue Notiz“ only while the vault has no entries', async () => {
    const { vault, view, workspace } = await setup(undefined, {});
    const emptyEl = () => view.containerEl.querySelector('.mycel-file-explorer-empty');
    // Hinter `.nav-files-container`, damit die Kinder, die Plugins kennen, an ihrem Platz bleiben.
    expect(view.containerEl.lastElementChild).toBe(emptyEl());
    expect(view.contentEl.nextElementSibling).toBe(emptyEl());
    expect(emptyEl()?.querySelector('img.mycel-mascot')?.getAttribute('data-pose')).toBe(
      'schlaeft',
    );
    expect(emptyEl()?.textContent).toContain('Der Vault ist noch leer.');

    emptyEl()!.querySelector<HTMLButtonElement>('button')!.click();
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('Unbenannt.md'));
    expect(vault.getFile('Unbenannt.md')).toBeTruthy();
    expect(emptyEl()).toBeNull();

    await vault.trash(vault.getFile('Unbenannt.md')!);
    expect(emptyEl()).not.toBeNull();
    await vault.createFolder('Ordner');
    expect(emptyEl()).toBeNull();
  });

  it('says how many files are hidden when only hidden formats lie in the vault', async () => {
    const { vault, workbench, view, rows } = await setup(undefined, {
      'Bericht.docx': '',
      'Plan.docx': '',
      'Daten.csv': '',
    });
    const open = vi.fn<(tabId?: string) => void>();
    workbench.provideSettingsDialog({
      isOpen: false,
      activeTabId: null,
      open,
      openTab: vi.fn(),
      close: vi.fn(),
    });
    const hintEl = () => view.containerEl.querySelector('.mycel-file-explorer-empty');
    // Der Hinweis entstand beim Öffnen ohne Dialog; eine Änderung baut ihn mit Knopf neu.
    await vault.create('Notiz.txt', '');
    expect(rows()).toEqual([]);
    expect(hintEl()?.classList.contains('mod-hidden-files')).toBe(true);
    expect(view.contentEl.nextElementSibling).toBe(hintEl());
    expect(hintEl()?.querySelector('img.mycel-mascot')?.getAttribute('data-pose')).toBe('staunt');
    expect(hintEl()?.textContent).toContain('4 Dateien sind ausgeblendet.');
    expect(hintEl()?.textContent).toContain('.docx, .csv und .txt');
    hintEl()!.querySelector<HTMLButtonElement>('button')!.click();
    expect(open).toHaveBeenCalledWith('file-explorer');

    await workbench.fileVisibility.setExtensionShown('csv', true);
    expect(rows()).toEqual(['Daten.csv']);
    expect(hintEl()).toBeNull();
    await workbench.fileVisibility.setExtensionShown('csv', false);
    expect(hintEl()?.textContent).toContain('4 Dateien sind ausgeblendet.');
    // Ordner stehen immer da: Mit einem zeigt der Baum etwas, der Hinweis entfällt.
    await vault.createFolder('Ordner');
    expect(hintEl()).toBeNull();
  });

  it('names a single hidden file and its format', async () => {
    const { view } = await setup(undefined, { 'Bericht.docx': '' });
    const hintEl = view.containerEl.querySelector('.mycel-file-explorer-empty.mod-hidden-files');
    expect(hintEl?.textContent).toContain('Eine Datei ist ausgeblendet.');
    expect(hintEl?.textContent).toContain('im Format .docx, das Mycel nicht selbst öffnet');
    // Ohne Einstellungsdialog fehlt der Knopf, statt ins Leere zu führen.
    expect(hintEl?.querySelector('button')).toBeNull();
  });

  it('leaves the DOM of a vault with entries as it was', async () => {
    const { view } = await setup();
    expect(view.containerEl.querySelector('.mycel-file-explorer-empty')).toBeNull();
    expect(view.containerEl.lastElementChild).toBe(view.contentEl);
  });

  it('knows closed entries and keeps what plugins added to them', async () => {
    const { view, rows, row } = await setup();
    const hidden = view.items['archiv/b.md']!;
    const badge = document.createElement('div');
    badge.className = 'plugin-icon';
    hidden.selfEl.prepend(badge);
    expect(rows()).not.toContain('archiv/b.md');

    row('archiv').click();
    expect(rows().slice(0, 2)).toEqual(['archiv', 'archiv/b.md']);
    expect(row('archiv/b.md').querySelector('.plugin-icon')).toBe(badge);
    row('archiv').click();
    expect(rows()).not.toContain('archiv/b.md');
  });

  it('follows the vault and keeps the element of renamed entries', async () => {
    const { vault, view, rows, row } = await setup();
    const element = row('Bild.png');
    await vault.rename(vault.getFile('Bild.png')!, 'Zzz.png');
    await vault.create('Anfang.md', '');
    expect(rows()).toEqual([
      'archiv',
      'Zettel',
      'Anfang.md',
      'notiz 2.md',
      'Notiz 10.md',
      'Zzz.png',
    ]);
    expect(row('Zzz.png')).toBe(element);
    expect(view.items['Bild.png']).toBeUndefined();

    await vault.rename(vault.getFolder('Zettel')!, 'archiv/Zettel');
    expect(rows()).not.toContain('Zettel');
    expect(view.reveal('archiv/Zettel/Tief/a.md')).toBe(true);
    expect(rows()).toContain('archiv/Zettel/Tief/a.md');

    await vault.trash(vault.getFolder('archiv')!);
    expect(rows()).toEqual(['Anfang.md', 'notiz 2.md', 'Notiz 10.md', 'Zzz.png']);
    expect(Object.keys(view.items)).not.toContain('archiv/b.md');
  });

  it('hides formats without support until a plugin or the settings allow them', async () => {
    const { vault, workbench, view, rows, row } = await setup();
    await vault.create('Bericht.docx', '');
    await vault.create('Daten.csv', '');
    await vault.create('archiv/Tabelle.CSV', '');
    const visible = ['archiv', 'Zettel', 'Bild.png', 'notiz 2.md', 'Notiz 10.md'];
    expect(rows()).toEqual(visible);
    expect(view.reveal('Bericht.docx')).toBe(false);
    expect(view.items['Bericht.docx']).toBeDefined();

    await workbench.fileVisibility.setExtensionShown('.CSV', true);
    await Promise.resolve();
    expect(rows()).toEqual([
      'archiv',
      'Zettel',
      'Bild.png',
      'Daten.csv',
      'notiz 2.md',
      'Notiz 10.md',
    ]);
    expect(view.reveal('archiv/Tabelle.CSV')).toBe(true);
    expect(rows()).toContain('archiv/Tabelle.CSV');

    // Ein Plugin meldet eine Ansicht für die Endung an: Die Dateien erscheinen ohne Einstellung.
    const registration = workbench.views.registerExtensions(['docx'], 'note');
    await Promise.resolve();
    expect(rows()).toContain('Bericht.docx');
    row('Bericht.docx').click();
    registration.dispose();
    await Promise.resolve();
    expect(rows()).not.toContain('Bericht.docx');

    await workbench.fileVisibility.setShowAllFiles(true);
    await Promise.resolve();
    expect(rows()).toContain('Bericht.docx');
    await workbench.fileVisibility.setShowAllFiles(false);
    await workbench.fileVisibility.setExtensionShown('csv', false);
    await Promise.resolve();
    // `archiv` ist seit `reveal` aufgeklappt; die CSV-Datei darin ist wieder verborgen.
    expect(rows()).toEqual(['archiv', 'archiv/b.md', ...visible.slice(1)]);
  });

  it('opens files on click and marks the active one', async () => {
    const { workspace, row } = await setup();
    row('notiz 2.md').click();
    await workspace.whenIdle();
    expect(workspace.getActiveFile()).toBe('notiz 2.md');
    expect(row('notiz 2.md').classList.contains('is-active')).toBe(true);
  });

  it('hands shown files without a view to the default app', async () => {
    const openInSystem = vi.fn(async (_path: string) => {});
    const { vault, workspace, workbench, row, onError } = await setup(openInSystem);
    await vault.create('Bericht.docx', '');
    await vault.create('Daten.csv', '');
    await workbench.fileVisibility.setShowAllFiles(true);
    await Promise.resolve();

    row('Bericht.docx').click();
    await workspace.whenIdle();
    expect(openInSystem).toHaveBeenCalledWith('Bericht.docx');
    expect(workspace.getActiveFile()).toBeNull();

    openInSystem.mockRejectedValueOnce(new Error('Kein Programm'));
    row('Daten.csv').click();
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(new Error('Kein Programm')));
  });

  it('can be used with the keyboard', async () => {
    const { workspace, view, rows, row, press } = await setup();
    expect(view.contentEl.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    press('archiv', 'ArrowRight');
    expect(rows()).toContain('archiv/b.md');
    press('archiv', 'ArrowRight');
    expect(document.activeElement).toBe(row('archiv/b.md'));
    press('archiv/b.md', 'ArrowLeft');
    expect(document.activeElement).toBe(row('archiv'));
    press('archiv', 'ArrowLeft');
    expect(rows()).not.toContain('archiv/b.md');
    press('archiv', 'ArrowDown');
    expect(document.activeElement).toBe(row('Zettel'));
    press('notiz 2.md', 'Enter');
    await workspace.whenIdle();
    expect(workspace.getActiveFile()).toBe('notiz 2.md');
  });

  it('offers a menu with entries from contributors', async () => {
    const { vault, workbench, rows, row } = await setup();
    const seen: string[] = [];
    workbench.fileMenus.add((menu, { entry }) => {
      seen.push(entry.path);
      menu.addItem({ title: 'Beitrag', onClick: () => undefined });
    });
    row('archiv').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    const titles = () =>
      [...document.querySelectorAll('.menu-item-title')].map((el) => el.textContent);
    expect(titles()).toEqual([
      'Neue Notiz',
      'Neuer Ordner',
      'Alle Ordner zuklappen',
      'Umbenennen',
      'Verschieben nach …',
      'Pfad kopieren',
      'Beitrag',
      'In den Papierkorb',
    ]);
    expect(seen).toEqual(['archiv']);

    document.querySelector<HTMLElement>('.menu-item')!.click();
    await vi.waitFor(() => expect(rows()).toContain('archiv/Unbenannt.md'));
    expect(vault.getFile('archiv/Unbenannt.md')).not.toBeNull();
  });

  it('arbeitet im Dokument eines Popout-Fensters: Menü und Umbenennen entstehen dort', async () => {
    const { workspace, view, vault } = await setup();
    const leaf = workspace.getLeavesOfType(FILE_EXPLORER_VIEW_TYPE)[0]!;
    // Ein Popout ist ein zweites Dokument im selben JavaScript-Kontext; der Tab wandert hinein.
    const frame = document.body.appendChild(document.createElement('iframe'));
    const popout = frame.contentDocument!;
    popout.body.append(popout.adoptNode(leaf.containerEl));
    leaf.syncDocument();
    expect(view.document).toBe(popout);

    const row = (path: string) =>
      view.contentEl.querySelector<HTMLElement>(`.tree-item-self[data-path="${path}"]`)!;
    row('notiz 2.md').dispatchEvent(
      new popout.defaultView!.MouseEvent('contextmenu', { bubbles: true }),
    );
    expect(popout.querySelector('.menu')).not.toBeNull();
    expect(document.querySelector('.menu')).toBeNull();

    popout.querySelectorAll<HTMLElement>('.menu-item').forEach((item) => {
      if (item.textContent === 'Umbenennen') item.click();
    });
    const input = popout.querySelector<HTMLInputElement>('.nav-rename-input');
    expect(input).not.toBeNull();
    input!.value = 'Neu';
    input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() => expect(vault.getFile('Neu.md')).not.toBeNull());
  });

  it('öffnet mit dem Namen die Ordnerseite und klappt mit dem Pfeil', async () => {
    const openFolder = vi.fn<NonNullable<FileExplorerOptions['openFolder']>>(() => true);
    const { vault, rows, row } = await setup(undefined, FILES, openFolder);
    const isOpen = () => rows().includes('archiv/b.md');
    row('archiv').click();
    expect(openFolder).toHaveBeenCalledWith(vault.getFolder('archiv'), false);
    expect(isOpen()).toBe(true);
    row('archiv').click();
    expect(isOpen()).toBe(true);

    row('archiv').querySelector<HTMLElement>('.collapse-icon')!.click();
    expect(isOpen()).toBe(false);
    expect(openFolder).toHaveBeenCalledTimes(2);

    // Mit Zusatztaste bleibt der Baum, wie er ist.
    row('archiv').dispatchEvent(new MouseEvent('click', { ctrlKey: true, bubbles: true }));
    expect(openFolder).toHaveBeenLastCalledWith(vault.getFolder('archiv'), 'tab');
    expect(isOpen()).toBe(false);
  });

  it('klappt Ordner wie gewohnt, solange es keine Ordnerseiten gibt', async () => {
    const { rows, row } = await setup(undefined, FILES, () => false);
    row('archiv').click();
    expect(rows()).toContain('archiv/b.md');
    row('archiv').click();
    expect(rows()).not.toContain('archiv/b.md');
  });

  describe('Dateien verwalten', () => {
    const input = (view: FileExplorerView) =>
      view.contentEl.querySelector<HTMLInputElement>('.nav-rename-input');

    it('benennt mit F2 um, übernimmt mit Eingabe und folgt dem neuen Platz', async () => {
      const { vault, view, rows, row, press } = await setup();
      row('notiz 2.md').focus();
      press('notiz 2.md', 'F2');
      const field = input(view)!;
      expect(field.value).toBe('notiz 2');
      expect(document.activeElement).toBe(field);
      field.value = 'Zebra';
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await vi.waitFor(() => expect(vault.getFile('Zebra.md')).not.toBeNull());
      await vi.waitFor(() => expect(rows()).toContain('Zebra.md'));
      expect(input(view)).toBeNull();
      expect(document.activeElement).toBe(row('Zebra.md'));
    });

    it('markiert bei Dateien mit Endung nur den Namen davor', async () => {
      const { view, press } = await setup();
      press('Bild.png', 'F2');
      const field = input(view)!;
      expect(field.value).toBe('Bild.png');
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Bild'.length]);
    });

    it('zeigt den Grund in Klartext und lässt das Feld offen, solange der Name nicht geht', async () => {
      const { vault, view, press } = await setup();
      press('notiz 2.md', 'F2');
      const field = input(view)!;
      field.value = 'Notiz 10';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      const error = view.contentEl.querySelector('.nav-rename-error')!;
      expect(error.textContent).toMatch(/schon eine Datei „Notiz 10.md“/);
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(input(view)).toBe(field);
      expect(vault.getFile('notiz 2.md')).not.toBeNull();
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(input(view)).toBeNull();
    });

    it('löscht mit Entf, bietet Rückgängig an und setzt den Fokus auf den Nachbarn', async () => {
      const { vault, view, rows, row, press, offerUndo } = await setup();
      row('Bild.png').focus();
      press('Bild.png', 'Delete');
      await vi.waitFor(() => expect(vault.getFile('Bild.png')).toBeNull());
      expect(offerUndo).toHaveBeenCalledTimes(1);
      const [, message, changes] = offerUndo.mock.calls[0]!;
      expect(message).toBe('„Bild.png“ in den Papierkorb verschoben.');
      expect(document.activeElement).toBe(row('notiz 2.md'));
      await changes.undo();
      await vi.waitFor(() => expect(rows()).toContain('Bild.png'));
      expect(view.items['Bild.png']).toBeDefined();
    });

    it('lässt Plugins zur Mehrfachauswahl beitragen (files-menu)', async () => {
      const { workbench, row } = await setup();
      const seen: string[][] = [];
      const single = vi.fn();
      workbench.fileMenus.add(single);
      workbench.fileMenus.addMany((menu, { entries, source }) => {
        seen.push([source, ...entries.map((entry) => entry.path)]);
        menu.addItem({ title: 'Beitrag für viele', onClick: () => undefined });
      });
      row('Bild.png').click();
      row('Notiz 10.md').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      row('notiz 2.md').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      const titles = [...document.querySelectorAll('.menu-item-title')].map((el) => el.textContent);
      expect(titles).toEqual([
        '3 Einträge',
        'Verschieben nach …',
        'Beitrag für viele',
        'In den Papierkorb',
      ]);
      expect(seen).toEqual([
        ['file-explorer-context-menu', 'Bild.png', 'notiz 2.md', 'Notiz 10.md'],
      ]);
      expect(single).not.toHaveBeenCalled();
    });

    it('wählt mit Umschalt Bereiche und löscht sie zusammen', async () => {
      const { vault, row, offerUndo } = await setup();
      row('Bild.png').click();
      row('Notiz 10.md').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      for (const path of ['Bild.png', 'notiz 2.md', 'Notiz 10.md']) {
        expect(row(path).classList.contains('is-selected')).toBe(true);
      }
      expect(row('Zettel').classList.contains('is-selected')).toBe(false);
      row('notiz 2.md').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }),
      );
      await vi.waitFor(() => expect(offerUndo).toHaveBeenCalled());
      expect(offerUndo.mock.calls[0]![1]).toBe('3 Einträge in den Papierkorb verschoben.');
      expect(vault.getFile('Bild.png')).toBeNull();
      expect(vault.getFile('Notiz 10.md')).toBeNull();
    });

    it('legt einen Ordner an und zeigt ihn gleich im Umbenennen-Modus', async () => {
      const { view, row } = await setup();
      row('archiv').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      const item = [...document.querySelectorAll<HTMLElement>('.menu-item')].find(
        (el) => el.textContent === 'Neuer Ordner',
      )!;
      item.click();
      await vi.waitFor(() =>
        expect(view.contentEl.querySelector('.nav-rename-input')).not.toBeNull(),
      );
      expect((view.contentEl.querySelector('.nav-rename-input') as HTMLInputElement).value).toBe(
        'Neuer Ordner',
      );
    });

    describe('Knopfleiste', () => {
      const button = (view: FileExplorerView, label: string) =>
        view.containerEl.querySelector<HTMLButtonElement>(`.nav-header [aria-label="${label}"]`)!;

      it('steht über dem Baum, nicht darin, und hat beschriftete Knöpfe', async () => {
        const { view } = await setup();
        const header = view.containerEl.querySelector('.nav-header')!;
        expect(header.nextElementSibling).toBe(view.contentEl);
        expect(view.contentEl.contains(header)).toBe(false);
        expect(
          [...header.querySelectorAll('.nav-action-button')].map((el) =>
            el.getAttribute('aria-label'),
          ),
        ).toEqual(['Neue Notiz', 'Neuer Ordner', 'Alle Ordner zuklappen']);
      });

      it('legt die Notiz im gewählten Ordner an, sonst im Ordner der gewählten Datei', async () => {
        const { vault, view, row } = await setup();
        row('archiv').click();
        button(view, 'Neue Notiz').click();
        await vi.waitFor(() => expect(vault.getFile('archiv/Unbenannt.md')).not.toBeNull());

        row('notiz 2.md').click();
        button(view, 'Neue Notiz').click();
        await vi.waitFor(() => expect(vault.getFile('Unbenannt.md')).not.toBeNull());
      });

      it('legt einen Ordner an und klappt alles wieder zu', async () => {
        const { view, rows, row } = await setup();
        row('Zettel').click();
        await vi.waitFor(() => expect(rows()).toContain('Zettel/Tief'));
        button(view, 'Neuer Ordner').click();
        await vi.waitFor(() =>
          expect(view.contentEl.querySelector('.nav-rename-input')).not.toBeNull(),
        );
        (view.contentEl.querySelector('.nav-rename-input') as HTMLInputElement).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
        button(view, 'Alle Ordner zuklappen').click();
        await vi.waitFor(() =>
          expect(rows()).toEqual(['archiv', 'Zettel', 'Bild.png', 'notiz 2.md', 'Notiz 10.md']),
        );
      });
    });

    describe('Ziehen', () => {
      function dragEvent(type: string, data: Map<string, string>): Event {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'dataTransfer', {
          value: {
            effectAllowed: 'none',
            dropEffect: 'none',
            setData: (key: string, value: string) => data.set(key, value),
            getData: (key: string) => data.get(key) ?? '',
            types: [...data.keys()],
          },
        });
        return event;
      }

      it('verschiebt eine Datei auf einen Ordner und bietet Rückgängig an', async () => {
        const { vault, row, offerUndo } = await setup();
        const data = new Map<string, string>();
        row('notiz 2.md').dispatchEvent(dragEvent('dragstart', data));
        expect(data.get('text/plain')).toBe('[[notiz 2]]');
        const over = dragEvent('dragover', data);
        row('archiv').dispatchEvent(over);
        expect(over.defaultPrevented).toBe(true);
        expect(row('archiv').classList.contains('is-being-dragged-over')).toBe(true);
        row('archiv').dispatchEvent(dragEvent('drop', data));
        await vi.waitFor(() => expect(vault.getFile('archiv/notiz 2.md')).not.toBeNull());
        expect(row('archiv').classList.contains('is-being-dragged-over')).toBe(false);
        expect(offerUndo.mock.calls[0]![1]).toBe('„notiz 2“ nach „archiv“ verschoben.');
      });

      it('nimmt einen Ordner nicht in sich selbst auf', async () => {
        const { vault, row, press } = await setup();
        press('Zettel', 'ArrowRight');
        const data = new Map<string, string>();
        row('Zettel').dispatchEvent(dragEvent('dragstart', data));
        const over = dragEvent('dragover', data);
        row('Zettel/Tief').dispatchEvent(over);
        expect(over.defaultPrevented).toBe(false);
        row('Zettel/Tief').dispatchEvent(dragEvent('drop', data));
        expect(vault.getFolder('Zettel')).not.toBeNull();
      });

      it('legt auf freier Fläche im Stamm ab', async () => {
        const { vault, view, row } = await setup();
        const data = new Map<string, string>();
        row('archiv').click();
        row('archiv/b.md').dispatchEvent(dragEvent('dragstart', data));
        const over = dragEvent('dragover', data);
        view.contentEl.dispatchEvent(over);
        expect(over.defaultPrevented).toBe(true);
        expect(view.contentEl.classList.contains('is-drop-root')).toBe(true);
        view.contentEl.dispatchEvent(dragEvent('drop', data));
        await vi.waitFor(() => expect(vault.getFile('b.md')).not.toBeNull());
      });
    });
  });
});
