import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VaultFile } from '@mycel/core';
import type { ActiveEditor, ActiveEditorEvent } from '../editor/active-editor';
import type { Workspace } from '../workspace/workspace';
import { HeadingRename, type HeadingRenameSettings } from './heading-rename';

/** Ein Editor, der nur das liefert, was `HeadingRename` liest. */
class FakeView {
  text = '';
  dirty = false;
  readonly workspace = {} as Workspace;
  readonly leaf = { workspace: this.workspace };
  constructor(public file: { path: string; basename: string; extension: string }) {}
  getViewData(): string {
    return this.text;
  }
  hasUnsavedChanges(): boolean {
    return this.dirty;
  }
}

class FakeEditor {
  view: FakeView | null = null;
  private listener: ((event: ActiveEditorEvent) => void) | null = null;
  on(listener: (event: ActiveEditorEvent) => void): () => void {
    this.listener = listener;
    return () => (this.listener = null);
  }
  emit(type: ActiveEditorEvent['type']): void {
    this.listener?.({ type });
  }
}

function note(name: string): FakeView['file'] {
  return { path: `${name}.md`, basename: name, extension: 'md' };
}

describe('HeadingRename', () => {
  let editor: FakeEditor;
  let view: FakeView;
  let enabled: boolean;
  let problem: string | null;
  const rename = vi.fn<(workspace: Workspace, file: VaultFile, name: string) => Promise<unknown>>();
  const notify = vi.fn<(message: string) => void>();
  let heading: HeadingRename;

  /** Tippt neuen Text: ungespeichert, `document` kommt nach der Ruhezeit des Editors. */
  function type(text: string): void {
    view.text = text;
    view.dirty = true;
    editor.emit('document');
  }

  beforeEach(() => {
    vi.useFakeTimers();
    rename.mockReset().mockResolvedValue(true);
    notify.mockReset();
    enabled = true;
    problem = null;
    editor = new FakeEditor();
    view = new FakeView(note('Unbenannt'));
    editor.view = view;
    heading = new HeadingRename({
      activeEditor: editor as unknown as ActiveEditor,
      settings: {
        get enabled() {
          return enabled;
        },
      } as HeadingRenameSettings,
      problem: () => problem,
      rename,
      notify,
      delay: 1000,
    });
    editor.emit('editor');
  });

  afterEach(() => {
    heading.dispose();
    vi.useRealTimers();
  });

  it('benennt nach der Ruhezeit nach der Überschrift um', async () => {
    type('# Pilzzucht');
    await vi.advanceTimersByTimeAsync(999);
    expect(rename).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(rename).toHaveBeenCalledExactlyOnceWith(view.workspace, view.file, 'Pilzzucht.md');
  });

  it('wartet bei weiterer Eingabe und nimmt den letzten Stand', async () => {
    type('# Pil');
    await vi.advanceTimersByTimeAsync(600);
    type('# Pilzzucht');
    await vi.advanceTimersByTimeAsync(600);
    expect(rename).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(rename).toHaveBeenCalledExactlyOnceWith(view.workspace, view.file, 'Pilzzucht.md');
  });

  it('benennt beim Laden einer Notiz nie um', async () => {
    view.text = '# Anderer Titel\n';
    view.dirty = false;
    editor.emit('document');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rename).not.toHaveBeenCalled();
  });

  it('benennt beim Wechsel auf einen Tab mit abweichender Überschrift nicht um', async () => {
    view.text = '# Anderer Titel\n';
    editor.emit('editor');
    type('# Anderer Titel\nmehr Text');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rename).not.toHaveBeenCalled();
  });

  it('ignoriert Änderungen am Text unterhalb der Überschrift', async () => {
    view.text = '# Titel\n';
    editor.emit('editor');
    type('# Titel\nNeuer Absatz');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rename).not.toHaveBeenCalled();
  });

  it('tut nichts, solange die Einstellung aus ist', async () => {
    enabled = false;
    type('# Pilzzucht');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rename).not.toHaveBeenCalled();
  });

  it('tut nichts, wenn die Überschrift fehlt oder schon dem Namen entspricht', async () => {
    type('kein Titel');
    await vi.advanceTimersByTimeAsync(5000);
    type('# Unbenannt');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rename).not.toHaveBeenCalled();
  });

  it('bricht ab, wenn man die Überschrift vor Ablauf zurücksetzt', async () => {
    view.file = note('Alt');
    view.text = '# Alt\n';
    editor.emit('editor');
    type('# Neu');
    await vi.advanceTimersByTimeAsync(500);
    type('# Alt');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rename).not.toHaveBeenCalled();
  });

  it('lässt den Namen stehen und meldet den Grund einmal je Titel', async () => {
    problem = 'Im Ordner gibt es schon eine Datei „Pilzzucht.md“.';
    type('# Pilzzucht');
    await vi.advanceTimersByTimeAsync(1000);
    expect(rename).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledExactlyOnceWith(`„Unbenannt“ behält den Namen: ${problem}`);

    type('# Pilzzucht\nWeiter');
    await vi.advanceTimersByTimeAsync(1000);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('benennt nicht um, wenn der Tab inzwischen wechselte', async () => {
    type('# Pilzzucht');
    editor.view = new FakeView(note('Andere'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(rename).not.toHaveBeenCalled();
  });

  it('übergeht andere Dateien als Notizen', async () => {
    view.file = { path: 'a.txt', basename: 'a', extension: 'txt' };
    type('# Titel');
    await vi.advanceTimersByTimeAsync(5000);
    expect(rename).not.toHaveBeenCalled();
  });

  it('folgt der Überschrift nach einer Umbenennung weiter', async () => {
    type('# Eins');
    await vi.advanceTimersByTimeAsync(1000);
    // Die Umbenennung ändert den Pfad; der Editor meldet sich neu.
    view.file = note('Eins');
    view.dirty = false;
    editor.emit('editor');
    type('# Zwei');
    await vi.advanceTimersByTimeAsync(1000);
    expect(rename).toHaveBeenLastCalledWith(view.workspace, view.file, 'Zwei.md');
    expect(rename).toHaveBeenCalledTimes(2);
  });

  it('hört nach dispose auf', async () => {
    type('# Pilzzucht');
    heading.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(rename).not.toHaveBeenCalled();
  });
});
