// @vitest-environment jsdom
import { history, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { SpellContextMenuRequest } from '@mycel/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorContextMenu } from './editor-context-menu';
import type { MarkdownView } from './markdown-view';

// jsdom kennt keine Layoutmessung; CodeMirror fragt sie beim ersten Zeichnen.
const empty = () => [];
Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;

const fakeView = { name: 'markdown-view' } as unknown as MarkdownView;
const views: EditorView[] = [];

const ERROR: SpellContextMenuRequest = {
  misspelledWord: 'Tesstwort',
  suggestions: ['Testwort', 'Tastwort'],
  editable: true,
  spellcheckEnabled: true,
};

/** Ein Editor mit dem Rechtsklick-Fänger; `posAtCoords` braucht Layout, also eine feste Stelle. */
function setup(options: { now?: () => number; pos?: number | null } = {}) {
  const menu = new EditorContextMenu(options.now ? { now: options.now } : {});
  const view = new EditorView({
    state: EditorState.create({
      doc: 'Ein Tesstwort im Satz.',
      extensions: [history(), menu.extensionFor(fakeView)],
    }),
    parent: document.body,
  });
  views.push(view);
  view.posAtCoords = (() =>
    options.pos === undefined ? 7 : options.pos) as typeof view.posAtCoords;
  const rightClick = (target: Element = view.contentDOM) =>
    target.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 }),
    );
  return { menu, view, rightClick };
}

const items = () =>
  [...document.querySelectorAll('.menu .menu-item')].map((el) => el.textContent?.trim());

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('EditorContextMenu', () => {
  it('zeigt nach Rechtsklick und Meldung das Menü mit Vorschlägen', async () => {
    const { menu, rightClick } = setup();
    const event = rightClick();
    // Kein preventDefault: sonst erführe der Main-Prozess nie vom Rechtsklick.
    expect(event).toBe(true);
    expect(await menu.request(ERROR)).toBe(true);
    expect(items()).toEqual([
      'Testwort',
      'Tastwort',
      'Ausschneiden',
      'Kopieren',
      'Einsetzen',
      'Alles auswählen',
    ]);
  });

  it('bietet „Zum Wörterbuch hinzufügen“ nur mit bereitgestellter Funktion an', async () => {
    const { menu, rightClick } = setup();
    const addWord = vi.fn();
    menu.provideSpellActions({ addWord });
    rightClick();
    await menu.request(ERROR);
    expect(items()).toContain('Zum Wörterbuch hinzufügen');
    const entry = [...document.querySelectorAll<HTMLElement>('.menu-item')].find(
      (el) => el.textContent?.trim() === 'Zum Wörterbuch hinzufügen',
    );
    entry?.click();
    expect(addWord).toHaveBeenCalledWith('Tesstwort', document);
  });

  it('ersetzt mit einem Vorschlag das Wort, Rückgängig nimmt es zurück', async () => {
    const { menu, view, rightClick } = setup();
    rightClick();
    await menu.request(ERROR);
    const entry = [...document.querySelectorAll<HTMLElement>('.menu-item')].find(
      (el) => el.textContent?.trim() === 'Testwort',
    );
    entry?.click();
    expect(view.state.doc.toString()).toBe('Ein Testwort im Satz.');
    expect(document.querySelector('.menu')).toBeNull();
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Ein Tesstwort im Satz.');
  });

  it('zeigt ohne Fehler nur den Block der Zwischenablage, bei ausgeschalteter Prüfung mit Hinweis', async () => {
    const { menu, rightClick } = setup();
    rightClick();
    await menu.request({
      misspelledWord: '',
      suggestions: [],
      editable: true,
      spellcheckEnabled: false,
    });
    expect(items()).toEqual([
      'Rechtschreibprüfung ist ausgeschaltet',
      'Ausschneiden',
      'Kopieren',
      'Einsetzen',
      'Alles auswählen',
    ]);
  });

  it('lässt Plugins Einträge anhängen (`editor-menu`) und meldet Fehler eines Beitrags', async () => {
    const { menu, rightClick } = setup();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const context = vi.fn();
    menu.add(() => {
      throw new Error('kaputt');
    });
    const registration = menu.add((entries, ctx) => {
      context(ctx);
      entries.addItem({ title: 'Von Plugin', onClick: () => undefined });
    });
    rightClick();
    await menu.request(ERROR);
    expect(items().at(-1)).toBe('Von Plugin');
    expect(context).toHaveBeenCalledWith({ view: fakeView });
    expect(error).toHaveBeenCalled();

    registration.dispose();
    document.body.querySelector('.menu')?.remove();
    rightClick();
    await menu.request(ERROR);
    expect(items()).not.toContain('Von Plugin');
  });

  it('ignoriert eine Meldung ohne Rechtsklick im Editor', async () => {
    const { menu } = setup();
    expect(await menu.request(ERROR)).toBe(false);
    expect(document.querySelector('.menu')).toBeNull();
  });

  it('ignoriert eine Meldung, die zu einem älteren Rechtsklick gehört', async () => {
    let now = 1000;
    const { menu, rightClick } = setup({ now: () => now });
    rightClick();
    now += 5000;
    expect(await menu.request(ERROR)).toBe(false);
  });

  it('verbraucht den Rechtsklick: Eine zweite Meldung zeigt nichts', async () => {
    const { menu, rightClick } = setup();
    rightClick();
    expect(await menu.request(ERROR)).toBe(true);
    document.querySelector('.menu')?.remove();
    expect(await menu.request(ERROR)).toBe(false);
  });

  it('übergeht Rechtsklicks in Eingabefeldern im Editor, etwa Tabellenzellen', async () => {
    const { menu, view, rightClick } = setup();
    const cell = document.createElement('textarea');
    view.contentDOM.append(cell);
    rightClick(cell);
    expect(await menu.request(ERROR)).toBe(false);
  });

  it('zeigt nichts, wenn der Main-Prozess kein bearbeitbares Feld meldet', async () => {
    const { menu, rightClick } = setup();
    rightClick();
    expect(await menu.request({ ...ERROR, editable: false })).toBe(false);
  });

  it('bietet keine Vorschläge an, wenn der Editor keine Textstelle fand', async () => {
    const { menu, rightClick } = setup({ pos: null });
    rightClick();
    await menu.request(ERROR);
    // Ohne Stelle gilt der Cursor (am Anfang), und dort steht das Wort nicht.
    expect(items()[0]).toBe('Das Wort ließ sich im Text nicht finden');
  });

  it('ersetzt ein geöffnetes Menü durch das neue', async () => {
    const { menu, rightClick } = setup();
    rightClick();
    await menu.request(ERROR);
    rightClick();
    await menu.request(ERROR);
    expect(document.querySelectorAll('.menu')).toHaveLength(1);
  });
});
