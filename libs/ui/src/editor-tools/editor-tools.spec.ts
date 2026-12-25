import type { EnvironmentInjector } from '@angular/core';
import { openSearchPanel } from '@codemirror/search';
import {
  DisposableGroup,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  MemoryVaultAdapter,
  MetadataCache,
  Vault,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { PROFILE_TEMPLATES, useProfile } from '@mycel/i18n';
import { extractMetadata } from '@mycel/markdown';
import { WorkspaceLayout } from '@mycel/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecentChoices } from '../search-field/recent-choices';
import { editorToolsPlugin } from './editor-tools-plugin';
import { findLinkTrigger, linkRest } from './link-suggest';
import { findPersonTrigger } from './person-suggest';
import { findTagTrigger, rankTags } from './tag-suggest';
import { TOOLBAR_STORAGE_KEY } from './toolbar-settings';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.replaceChildren();
});

async function setup(text = '', files: Record<string, string> = {}) {
  const adapter = new MemoryVaultAdapter({
    ...files,
    'Uni/Mathe/Notiz.md': text,
    'Uni/Statistik.md':
      '---\naliases: [Stochastik]\n---\n# Mittelwert\n\n## Median\n\n#klausur #klausur/ws',
    'Uni/Bild.png': '',
  });
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (source) => extractMetadata(source) },
  });
  await metadataCache.initialize();
  await metadataCache.whenIdle();
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  workbench.views.register(
    MARKDOWN_VIEW_TYPE,
    (leaf) =>
      new MarkdownView(leaf, vault, {
        suggests: workbench.editorSuggests,
        extensions: workbench.editorExtensions,
      }),
  );
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const disposables = new DisposableGroup();
  const recent = new RecentChoices();
  const context = {
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: { get: () => recent } as unknown as EnvironmentInjector,
    disposables,
  };
  editorToolsPlugin.load(context);
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  document.body.append(workspace.getLeaf().containerEl);
  disposables.add(workbench.activeEditor.connect(workspace));
  const leaf = await workspace.openFile('Uni/Mathe/Notiz.md');
  await editorToolsPlugin.onLayoutReady?.(workspace);
  disposables.add(workbench.keymap.attach(document));
  const cm = (leaf.view as MarkdownView).editorView;
  cleanups.push(() => {
    disposables.dispose();
    // Sonst meldet CodeMirror den Fokus noch, wenn jsdom schon abgebaut ist.
    cm.destroy();
  });
  cm.focus();
  cm.dispatch({ selection: { anchor: cm.state.doc.length } });

  const type = (insert: string) => {
    const { head } = cm.state.selection.main;
    cm.dispatch({
      changes: { from: head, insert },
      selection: { anchor: head + insert.length },
      userEvent: 'input.type',
    });
  };
  const press = (key: string, init: KeyboardEventInit = {}) =>
    (document.activeElement ?? cm.contentDOM).dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
  const titles = () =>
    [...document.querySelectorAll('.suggestion-container .suggestion-title')].map(
      (el) => el.textContent,
    );
  const content = () => cm.state.doc.toString();
  return { workbench, vault, disposables, cm, type, press, titles, content };
}

describe('Vorschläge für Links', () => {
  it('erkennt den Auslöser und was hinter dem Cursor zum Link gehört', () => {
    expect(findLinkTrigger('siehe [[Mat')).toEqual({ offset: 8, query: 'Mat' });
    expect(findLinkTrigger('![[')).toEqual({ offset: 3, query: '' });
    expect(findLinkTrigger('[[Mathe]] und')).toBeNull();
    expect(findLinkTrigger('[[Mathe|Al')).toBeNull();
    expect(linkRest('he]] Text')).toEqual({ length: 4, hasAlias: false });
    expect(linkRest('he|Alias]]')).toEqual({ length: 2, hasAlias: true });
    expect(linkRest(' Text')).toEqual({ length: 0, hasAlias: false });
  });

  it('verlinkt Notizen und Aliasse', async () => {
    const { type, press, titles, content } = await setup('siehe ');
    type('[[Statis');
    expect(titles()).toEqual(['Statistik']);
    press('Enter');
    expect(content()).toBe('siehe [[Statistik]]');
    type(' und [[Stoch');
    expect(titles()).toEqual(['Stochastik']);
    press('Enter');
    expect(content()).toBe('siehe [[Statistik]] und [[Statistik|Stochastik]]');
  });

  it('bietet hinter # die Überschriften an, auch die der eigenen Notiz', async () => {
    const { type, press, titles, content } = await setup('# Eigene\n\n');
    type('[[Statistik#');
    expect(titles()).toEqual(['Mittelwert', 'Median']);
    type('med');
    press('Enter');
    type(' [[#');
    expect(titles()).toEqual(['Eigene']);
    press('Enter');
    expect(content()).toBe('# Eigene\n\n[[Statistik#Median]] [[#Eigene]]');
  });

  it('schweigt in Code', async () => {
    const { type, titles } = await setup('```sh\nif ');
    type('[[ ');
    expect(titles()).toEqual([]);
  });
});

describe('Vorschläge für Tags', () => {
  it('unterscheidet Tags von Überschriften', () => {
    expect(findTagTrigger('#')).toBeNull();
    expect(findTagTrigger('##')).toBeNull();
    expect(findTagTrigger('#kl')).toEqual({ offset: 1, query: 'kl' });
    expect(findTagTrigger('Text #')).toEqual({ offset: 6, query: '' });
    expect(findTagTrigger('a#b')).toBeNull();
  });

  it('zeigt nichts mehr, wenn nur der fertige Tag passt', () => {
    expect(rankTags({ '#a': 1, '#b': 3 }, '').map(({ tag }) => tag)).toEqual(['b', 'a']);
    expect(rankTags({ '#klausur': 1 }, 'klausur')).toEqual([]);
  });

  it('fügt den gewählten Tag mit Leerzeichen ein', async () => {
    const { type, press, titles, content, cm } = await setup('Text ');
    type('#kl');
    expect(titles()).toEqual(['klausur', 'klausur/ws']);
    press('Enter');
    expect(content()).toBe('Text #klausur ');
    expect(cm.state.selection.main.head).toBe(content().length);
  });
});

describe('Vorschläge für Personen', () => {
  const FILES = {
    'Projekt.md':
      '- [ ] Angebot @Ben\n- [x] Texte @Ben\n- [ ] Fotos @[[Personen/Carla Voss|Carla]]',
    'Personen/Carla Voss.md': '',
    'Personen/Anna Berger.md': '---\naliases: [Änne]\n---\n',
    '@Dora.md': '',
    'Notiz.md': 'Kein Name in einer Aufgabe: @Emil',
  };
  beforeEach(() => useProfile(PROFILE_TEMPLATES.work));
  afterEach(() => useProfile(PROFILE_TEMPLATES.study));

  it('erkennt den Auslöser, aber keine Adressen', () => {
    expect(findPersonTrigger('- [ ] Texte @An')).toEqual({ offset: 12, query: 'An' });
    expect(findPersonTrigger('(@')).toEqual({ offset: 1, query: '' });
    expect(findPersonTrigger('@Anna Be')).toEqual({ offset: 0, query: 'Anna Be' });
    expect(findPersonTrigger('info@fir')).toBeNull();
    expect(findPersonTrigger('@Anna fragt nach')).toBeNull();
  });

  it('nennt Personen aus Aufgaben und Notizen und behält ihre Schreibweise', async () => {
    const { type, press, titles, content } = await setup('- [ ] Texte ', FILES);
    type('@');
    await vi.waitFor(() => expect(titles()).toEqual(['Ben', 'Carla Voss', 'Anna Berger', 'Dora']));
    type('car');
    await vi.waitFor(() => expect(titles()).toEqual(['Carla Voss']));
    press('Enter');
    type('und @änn');
    await vi.waitFor(() => expect(titles()).toEqual(['Änne']));
    press('Enter');
    type('und @Dor');
    await vi.waitFor(() => expect(titles()).toEqual(['Dora']));
    press('Tab');
    expect(content()).toBe(
      '- [ ] Texte @[[Personen/Carla Voss|Carla]] und @[[Anna Berger]] und [[@Dora]] ',
    );
  });

  it('schweigt bei fertigen Namen und im Profil „Studium“', async () => {
    const { type, titles } = await setup('- [ ] Texte ', FILES);
    type('@Be');
    await vi.waitFor(() => expect(titles()).toEqual(['Ben', 'Anna Berger']));
    type('n');
    await vi.waitFor(() => expect(titles()).toEqual([]));
    // Ein Tippfehler findet trotzdem, wer gemeint ist.
    type(' @Crla');
    await vi.waitFor(() => expect(titles()).toEqual(['Carla Voss']));
    await useProfile(PROFILE_TEMPLATES.study);
    type(' @');
    await Promise.resolve();
    expect(titles()).toEqual([]);
  });
});

describe('Formatbefehle', () => {
  it('formatieren per Kürzel, aber nicht aus einem anderen Feld heraus', async () => {
    const { press, content, workbench, cm } = await setup('Wort');
    press('b', { ctrlKey: true, code: 'KeyB' });
    expect(content()).toBe('**Wort**');
    press('i', { ctrlKey: true, code: 'KeyI' });
    expect(content()).toBe('***Wort***');
    const inputEl = document.body.appendChild(document.createElement('input'));
    inputEl.focus();
    press('b', { ctrlKey: true, code: 'KeyB' });
    expect(content()).toBe('***Wort***');
    cm.focus();
    workbench.commands.execute('editor:toggle-highlight');
    expect(content()).toContain('==');
  });
});

describe('Suchen und Ersetzen', () => {
  it('ist deutsch, zählt Treffer und ersetzt', async () => {
    const { cm, content, press } = await setup('Test eins, test zwei');
    cm.dispatch({ selection: { anchor: 0 } });
    openSearchPanel(cm);
    const panel = cm.dom.querySelector<HTMLElement>('.cm-search')!;
    const field = (name: string) => panel.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
    const button = (label: string) =>
      panel.querySelector<HTMLButtonElement>(`button[aria-label^="${label}"]`)!;
    const count = () => panel.querySelector('.mycel-find-count')!.textContent;
    const enter = (el: HTMLInputElement, value: string) => {
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    expect(panel.textContent).not.toMatch(/match|replace|next/i);
    expect(document.activeElement).toBe(field('search'));
    enter(field('search'), 'test');
    expect(count()).toBe('2 Treffer');
    press('Enter');
    expect(count()).toMatch(/^[12] von 2$/);
    button('Groß- und').click();
    expect(count()).toMatch(/^1 (?:von 1|Treffer)$/);
    button('Groß- und').click();
    button('Regulärer').click();
    enter(field('search'), '(');
    expect(count()).toBe('Ungültig');
    button('Regulärer').click();
    enter(field('search'), 'test');
    button('Ersetzen einblenden').click();
    enter(field('replace'), 'Probe');
    button('Alle ersetzen').click();
    expect(content()).toBe('Probe eins, Probe zwei');
    expect(count()).toBe('Keine Treffer');
    button('Schließen').click();
    expect(cm.dom.querySelector('.cm-search')).toBeNull();
  });
});

describe('Bilder einfügen', () => {
  const paste = (el: HTMLElement, files: File[], text = '') => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { files, items: [], types: [], getData: () => text } });
    el.dispatchEvent(event);
    return event;
  };

  it('legt das Bild im eingestellten Ordner ab und bettet es an der Stelle ein', async () => {
    const { cm, vault, workbench, type, content } = await setup('Vorher ');
    await workbench.config.updatePluginOptions('attachments', { folder: 'images/{1}/{2}' });
    const file = new File(['x'], 'image.png', { type: 'image/png' });
    expect(paste(cm.contentDOM, [file]).defaultPrevented).toBe(true);
    // Weitertippen, während die Datei noch geschrieben wird, verschiebt die Stelle nicht.
    cm.dispatch({ selection: { anchor: 0 } });
    type('>> ');
    await vi.waitFor(() =>
      expect(content()).toMatch(/^>> Vorher !\[\[Eingefügt [\d-]+ \d{6}\.png\]\]$/),
    );
    const added = vault.files().find((each) => each.name.startsWith('Eingefügt'));
    expect(added?.parent?.path).toBe('images/Uni/Mathe');
  });

  it('behält Namen, macht sie einmalig und überlässt Text dem Editor', async () => {
    const { cm, vault, content } = await setup('');
    paste(cm.contentDOM, [new File(['x'], 'Bild.png', { type: 'image/png' })]);
    await vi.waitFor(() => expect(content()).toBe('![[Bild 1.png]]'));
    expect(vault.getFile('Uni/Mathe/Bild 1.png')).not.toBeNull();
    const before = vault.files().length;
    paste(cm.contentDOM, [new File(['x'], 'a.png', { type: 'image/png' })], 'Text');
    paste(cm.contentDOM, [new File(['x'], 'a.exe')]);
    await Promise.resolve();
    expect(vault.files().length).toBe(before);
  });
});

describe('In einer Tabellenzelle', () => {
  const TABLE = '| Name | Ort |\n| ---- | --- |\n| Ada  |     |';

  async function openCell(row: number, column: number) {
    const tools = await setup(`Text\n\n${TABLE}\n\n`);
    const { cm } = tools;
    const find = () =>
      cm.dom.querySelector<HTMLTextAreaElement>(
        `textarea[data-row="${row}"][data-column="${column}"]`,
      );
    await vi.waitFor(() => expect(find()).not.toBeNull());
    const cell = find()!;
    cell.closest<HTMLElement>('.table-cell')!.click();
    const write = (text: string) => {
      cell.setRangeText(text, cell.selectionStart, cell.selectionEnd, 'end');
      cell.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    };
    const line = () => cm.state.doc.line(5).text.replace(/ +/g, ' ');
    return { ...tools, cell, write, line };
  }

  it('schlägt nach [[ Notizen vor und schreibt weiter, wo der Link endet', async () => {
    const { cell, write, press, titles, line } = await openCell(1, 1);
    write('in [[Statis');
    expect(titles()).toEqual(['Statistik']);
    press('Enter');
    expect(line()).toBe('| Ada | in [[Statistik]] |');
    expect(document.activeElement).toBe(cell);
    expect(cell.value).toBe('in [[Statistik]]');
    expect(cell.selectionStart).toBe(cell.value.length);
    write(', auch [[Stoch');
    press('Tab');
    // Im Text der Tabelle trennte ein bloßes `|` zwei Zellen.
    expect(line()).toBe('| Ada | in [[Statistik]], auch [[Statistik\\|Stochastik]] |');
    expect(document.querySelector('.cm-table-widget')).not.toBeNull();
    write(' #klau');
    press('Enter');
    write('neu');
    expect(cell.value).toMatch(/ #klausur neu$/);
  });

  it('schließt die Vorschläge mit Escape und beim Verlassen der Zelle', async () => {
    const { cell, write, press, titles } = await openCell(1, 0);
    write(' [[Statis');
    press('Escape');
    expect(titles()).toEqual([]);
    expect(document.activeElement).toBe(cell);
    write('t');
    expect(titles()).toEqual(['Statistik']);
    cell.blur();
    expect(titles()).toEqual([]);
  });

  it('formatiert per Kürzel und nimmt es einzeln zurück', async () => {
    const { cell, press, line } = await openCell(1, 0);
    cell.setSelectionRange(0, 3);
    press('b', { ctrlKey: true });
    expect(line()).toBe('| **Ada** | |');
    expect([cell.selectionStart, cell.selectionEnd]).toEqual([2, 5]);
    press('i', { ctrlKey: true });
    expect(line()).toBe('| ***Ada*** | |');
    press('z', { ctrlKey: true });
    expect(line()).toBe('| **Ada** | |');
  });

  it('öffnet mit Strg+F die Suche der Notiz', async () => {
    const { cm, press } = await openCell(1, 0);
    press('f', { ctrlKey: true, keyCode: 70 });
    expect(cm.dom.querySelector('.mycel-find')).not.toBeNull();
  });

  it('nimmt eingefügte und hineingezogene Bilder an', async () => {
    const { cell, cm, vault, line } = await openCell(1, 1);
    const send = (type: string, key: string, target: Element, name: string) => {
      const file = new File([new Uint8Array([1])], name, { type: 'image/png' });
      Object.assign(file, { arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) });
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { [key]: { files: [file], types: ['Files'], getData: () => '' } });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(send('paste', 'clipboardData', cell, 'Skizze.png')).toBe(true);
    await vi.waitFor(() => expect(line()).toBe('| Ada | ![[Skizze.png]] |'));
    expect(vault.files().some((file) => file.name === 'Skizze.png')).toBe(true);
    cell.blur();
    const other = cm.dom.querySelector('textarea[data-row="0"]')!.parentElement!;
    expect(send('dragover', 'dataTransfer', other, 'x.png')).toBe(true);
    expect(send('drop', 'dataTransfer', other, 'Foto.png')).toBe(true);
    await vi.waitFor(() => expect(cm.state.doc.line(3).text).toContain('Name![[Foto.png]]'));
  });
});

describe('Formatierungsleiste', () => {
  const bar = () => document.querySelector<HTMLElement>('.mycel-format-toolbar')!;
  const button = (label: string) =>
    bar().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  const isDisabled = (label: string) => button(label).getAttribute('aria-disabled') === 'true';
  /** Wie mit der Maus; ohne `detail` hielte die Leiste den Klick für einen von der Tastatur. */
  const click = (el: Element) => {
    if (el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))) {
      (document.activeElement as HTMLElement).blur();
    }
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  };
  const items = () =>
    [...document.querySelectorAll('.menu .menu-item')].map((el) => el.textContent.trim());
  const choose = (title: string) =>
    click(
      [...document.querySelectorAll('.menu .menu-item')].find((el) => el.textContent === title)!,
    );

  it('formatiert die Auswahl, zeigt es an und nimmt es zurück', async () => {
    const { cm, content } = await setup('Wort');
    cm.dispatch({ selection: { anchor: 0, head: 4 } });
    click(button('Fett'));
    expect(content()).toBe('**Wort**');
    expect(button('Fett').getAttribute('aria-pressed')).toBe('true');
    expect(button('Kursiv').getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(cm.contentDOM);
    click(button('Fett'));
    expect(content()).toBe('Wort');
    expect(button('Fett').classList.contains('is-active')).toBe(false);
    click(button('Aufzählung'));
    expect(content()).toBe('- Wort');
    click(button('Aufgabenliste'));
    expect(content()).toBe('- [ ] Wort');
    expect(button('Aufzählung').classList.contains('is-active')).toBe(false);
  });

  it('wählt die Ebene der Überschrift im Menü', async () => {
    const { cm, content } = await setup('Titel');
    click(button('Überschrift'));
    expect(items()).toHaveLength(7);
    choose('Überschrift 2');
    expect(content()).toBe('## Titel');
    expect(document.activeElement).toBe(cm.contentDOM);
    expect(button('Überschrift').classList.contains('is-active')).toBe(true);
    click(button('Überschrift'));
    expect(document.querySelector('.menu [aria-checked="true"]')?.textContent).toBe(
      'Überschrift 2',
    );
    choose('Überschrift entfernen');
    expect(content()).toBe('Titel');
  });

  it('arbeitet auch, wenn der Cursor gerade in der Suche steht', async () => {
    const { cm, content } = await setup('Wort');
    openSearchPanel(cm);
    expect(document.activeElement).not.toBe(cm.contentDOM);
    click(button('Durchstreichen'));
    expect(content()).toBe('~~Wort~~');
    const panels = [...cm.dom.querySelectorAll('.cm-panels-top > .cm-panel')];
    expect(panels.map((el) => el.classList[0])).toEqual(['mycel-format-toolbar', 'cm-search']);
  });

  it('sperrt in Code, was dort nichts bedeutet', async () => {
    const { cm, content } = await setup('Text\n\n```\ncode\n```');
    expect(isDisabled('Fett')).toBe(true);
    click(button('Fett'));
    expect(content()).toBe('Text\n\n```\ncode\n```');
    cm.dispatch({ selection: { anchor: 2 } });
    expect(isDisabled('Fett')).toBe(false);
  });

  it('schreibt nach dem Öffnen in den Text, nicht in die Eigenschaften', async () => {
    const { cm, content } = await setup('---\nart: Pilz\n---\nWort');
    cm.dispatch({ selection: { anchor: 0 } });
    expect(isDisabled('Fett')).toBe(false);
    click(button('Aufzählung'));
    expect(content()).toBe('---\nart: Pilz\n---\n- Wort');
    cm.dispatch({ selection: { anchor: 6 } });
    expect(isDisabled('Fett')).toBe(true);
  });

  it('formatiert in einer Tabellenzelle, auch über ein Menü', async () => {
    const { cm } = await setup('Text\n\n| Name |\n| ---- |\n| Ada  |\n\n');
    const find = () => cm.dom.querySelector<HTMLTextAreaElement>('textarea[data-row="1"]');
    await vi.waitFor(() => expect(find()).not.toBeNull());
    const cell = find()!;
    cell.closest<HTMLElement>('.table-cell')!.click();
    cell.setSelectionRange(0, 3);
    expect(isDisabled('Aufzählung')).toBe(true);
    expect(isDisabled('Trennlinie einfügen')).toBe(true);
    click(button('Fett'));
    expect(cell.value).toBe('**Ada**');
    expect(button('Fett').classList.contains('is-active')).toBe(true);
    click(button('Formel'));
    choose('Formel im Text');
    expect(cell.value).toBe('**$Ada$**');
    expect(document.activeElement).toBe(cell);
    cell.blur();
    expect(isDisabled('Aufzählung')).toBe(false);
  });

  it('ist mit der Tastatur bedienbar und gibt sie mit Escape zurück', async () => {
    const { cm, press } = await setup('Wort');
    const stops = () => bar().querySelectorAll('button[tabindex="0"]');
    expect([...stops()]).toEqual([button('Fett')]);
    button('Fett').focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(button('Kursiv'));
    expect([...stops()]).toEqual([button('Kursiv')]);
    press('ArrowLeft');
    press('ArrowLeft');
    expect(document.activeElement).toBe(button('Trennlinie einfügen'));
    press('Escape');
    expect(document.activeElement).toBe(cm.contentDOM);
  });

  it.each([
    ['Wort', 'Wort\n\n![[Hut.png]]\n'],
    ['- Wort', '- Wort![[Hut.png]]'],
  ])(
    'bettet ausgewählte Dateien unter dem Text oder im Listenpunkt ein: %s',
    async (text, result) => {
      const { cm, content, vault } = await setup(text);
      cm.dispatch({ selection: { anchor: 0, head: text.length } });
      const opened = vi
        .spyOn(HTMLInputElement.prototype, 'click')
        .mockImplementation(() => undefined);
      click(button('Bild'));
      choose('Bild oder Datei vom Computer einfügen …');
      const input = opened.mock.contexts[0] as HTMLInputElement;
      opened.mockRestore();
      const file = new File(['x'], 'Hut.png', { type: 'image/png' });
      Object.defineProperty(input, 'files', { value: [file] });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(content()).toBe(result));
      expect(vault.files().some(({ name }) => name === 'Hut.png')).toBe(true);
    },
  );

  it('bleibt dieselbe, wenn ein Plugin eine Erweiterung anmeldet', async () => {
    const { workbench } = await setup('Wort');
    const before = bar();
    workbench.editorExtensions.register([]);
    expect(bar()).toBe(before);
  });

  describe('nach den Einstellungen', () => {
    const save = (settings: object) =>
      localStorage.setItem(TOOLBAR_STORAGE_KEY, JSON.stringify(settings));
    const labels = () =>
      [...bar().querySelectorAll('button:not([hidden])')].map((el) =>
        el.getAttribute('aria-label'),
      );
    afterEach(() => localStorage.removeItem(TOOLBAR_STORAGE_KEY));

    it('zeigt nur gewählte Knöpfe in eigener Reihenfolge, unten', async () => {
      save({
        position: 'bottom',
        entries: [{ id: 'link' }, { id: 'separator' }, { id: 'editor:toggle-bold' }],
      });
      const { cm } = await setup('Wort');
      expect(labels()).toEqual(['Link', 'Fett']);
      expect(cm.dom.querySelector('.cm-panels-bottom')?.contains(bar())).toBe(true);
    });

    it.each([{ enabled: false }, { entries: [] }])('fehlt mit %j', async (settings) => {
      save(settings);
      await setup('Wort');
      expect(bar()).toBeNull();
    });

    it('übernimmt Änderungen aus dem Tab sofort', async () => {
      const { workbench } = await setup('Wort');
      const tab = workbench.settingTabs.get('format-toolbar')!;
      document.body.append(tab.containerEl);
      await tab.display();
      tab.containerEl.querySelector<HTMLElement>('[aria-label="„Fett“ anzeigen"]')!.click();
      expect(labels()[0]).toBe('Kursiv');
      tab.containerEl.querySelector<HTMLElement>('[aria-label="Leiste anzeigen"]')!.click();
      expect(bar()).toBeNull();
      tab.hide();
    });

    describe('mit eigenen Knöpfen', () => {
      const saveOwn = (...entries: object[]) => save({ entries });
      const snippet = (name: string, before: string, after: string) => ({
        id: `mycel-snippet:${name}`,
        snippet: { name, icon: 'star', before, after },
      });

      it('setzt einen Baustein und nimmt ihn zurück', async () => {
        saveOwn(snippet('Taste', '<kbd>', '</kbd>'));
        const { cm, content, workbench } = await setup('Strg');
        cm.dispatch({ selection: { anchor: 0, head: 4 } });
        click(button('Taste'));
        expect(content()).toBe('<kbd>Strg</kbd>');
        expect(button('Taste').getAttribute('aria-pressed')).toBe('true');
        // Auch als Befehl, für ein eigenes Tastenkürzel.
        workbench.commands.execute('mycel-snippet:Taste');
        expect(content()).toBe('Strg');
        expect(button('Taste').getAttribute('aria-pressed')).toBe('false');
      });

      it('sperrt Befehle und mehrzeilige Bausteine in Zellen, in Formeln aber nichts', async () => {
        saveOwn(
          { id: 'app:x', command: { name: 'X' } },
          snippet('Kasten', '> [!note]\n> ', ''),
          snippet('Bruch', '\\frac{', '}{}'),
        );
        const text = 'Text\n\n| Name |\n| ---- |\n| Ada  |\n\n$$\ny\n$$\n';
        const { cm, content, workbench } = await setup(text);
        workbench.commands.register({ id: 'app:x', name: 'X', run: () => undefined });
        cm.dispatch({ selection: { anchor: text.indexOf('y'), head: text.indexOf('y') + 1 } });
        expect(isDisabled('Kasten')).toBe(false);
        expect(isDisabled('X')).toBe(false);
        click(button('Bruch'));
        expect(content()).toContain('$$\n\\frac{y}{}\n$$');
        const find = () => cm.dom.querySelector<HTMLTextAreaElement>('textarea[data-row="1"]');
        await vi.waitFor(() => expect(find()).not.toBeNull());
        const cell = find()!;
        cell.closest<HTMLElement>('.table-cell')!.click();
        cell.setSelectionRange(0, 3);
        cell.dispatchEvent(new Event('selectionchange', { bubbles: true }));
        expect(isDisabled('Kasten')).toBe(true);
        expect(isDisabled('X')).toBe(true);
        click(button('Bruch'));
        expect(cell.value).toBe('\\frac{Ada}{}');
      });

      it('sperrt Bausteine in den Eigenschaften', async () => {
        saveOwn(snippet('Taste', '<kbd>', '</kbd>'));
        const { cm } = await setup('---\nart: Pilz\n---\nWort');
        cm.dispatch({ selection: { anchor: 6 } });
        expect(isDisabled('Taste')).toBe(true);
      });

      it('zeigt Befehle von Plugins, sobald es sie gibt', async () => {
        saveOwn(
          { id: 'editor:toggle-bold' },
          { id: 'separator' },
          { id: 'plugin:x', command: { name: 'Alt', icon: 'bell' } },
        );
        const { workbench, content, cm } = await setup('---\nart: Pilz\n---\nWort');
        expect(labels()).toEqual(['Fett']);
        expect(bar().querySelector('[role="separator"]')).toBeNull();
        let isEnabled = true;
        const registration = workbench.commands.register({
          id: 'plugin:x',
          name: 'Einfügen',
          isEnabled: () => isEnabled,
          run: () => cm.dispatch(cm.state.replaceSelection('Neu ')),
        });
        expect(labels()).toEqual(['Fett', 'Einfügen']);
        const before = bar();
        workbench.commands.register({ id: 'plugin:y', name: 'Y', run: () => undefined });
        expect(bar()).toBe(before);
        // Nach dem Öffnen steht der Cursor noch vor den Eigenschaften.
        cm.dispatch({ selection: { anchor: 0 } });
        click(button('Einfügen'));
        expect(content()).toBe('---\nart: Pilz\n---\nNeu Wort');
        isEnabled = false;
        click(button('Einfügen'));
        expect(document.querySelector('.notice')?.textContent).toContain(
          '„Einfügen“ geht hier gerade nicht.',
        );
        registration.dispose();
        expect(labels()).toEqual(['Fett']);
      });
    });

    it('schwebt, solange im Text etwas markiert ist', async () => {
      save({ position: 'floating' });
      const { cm, content, press } = await setup('Wort und `Code`');
      expect(bar()).toBeNull();
      cm.dispatch({ selection: { anchor: 0, head: 4 } });
      await vi.waitFor(() => expect(bar()).not.toBeNull());
      click(button('Fett'));
      expect(content()).toBe('**Wort** und `Code`');
      expect(button('Fett').getAttribute('aria-pressed')).toBe('true');
      press('Escape');
      await vi.waitFor(() => expect(bar()).toBeNull());
      cm.dispatch({ selection: { anchor: 9, head: 12 } });
      await vi.waitFor(() => expect(bar()).not.toBeNull());
      cm.dispatch({ selection: { anchor: 9 } });
      expect(bar()).toBeNull();
    });

    it('wartet beim Markieren mit der Maus auf das Loslassen', async () => {
      save({ position: 'floating' });
      const { cm } = await setup('Wort');
      cm.contentDOM.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      cm.focus();
      cm.dispatch({ selection: { anchor: 0, head: 4 } });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(bar()).toBeNull();
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      await vi.waitFor(() => expect(bar()).not.toBeNull());
    });

    it('schwebt auch an einer Tabellenzelle', async () => {
      save({ position: 'floating' });
      const { cm } = await setup('Text\n\n| Name |\n| ---- |\n| Ada  |\n\n');
      const find = () => cm.dom.querySelector<HTMLTextAreaElement>('textarea[data-row="1"]');
      await vi.waitFor(() => expect(find()).not.toBeNull());
      const cell = find()!;
      cell.closest<HTMLElement>('.table-cell')!.click();
      cell.setSelectionRange(0, 3);
      cell.dispatchEvent(new Event('selectionchange', { bubbles: true }));
      await vi.waitFor(() => expect(bar()).not.toBeNull());
      click(button('Fett'));
      expect(cell.value).toBe('**Ada**');
      expect(isDisabled('Aufzählung')).toBe(true);
      cell.blur();
      await vi.waitFor(() => expect(bar()).toBeNull());
    });
  });
});
