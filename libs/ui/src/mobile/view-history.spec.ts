import { EMPTY_VIEW_TYPE, type ViewState, type Workspace } from '@mycel/api-v2';
import { ViewHistory } from './view-history';

/** Ein Workspace mit einem Tab, der gerade `view` zeigt. */
function setUp(gone: readonly string[] = []) {
  const listeners = new Set<() => void>();
  let view: ViewState = { type: EMPTY_VIEW_TYPE };
  const show = (next: ViewState) => {
    view = next;
    listeners.forEach((listener) => listener());
  };
  const leaf = {
    model: { id: 'tab' },
    isAwaitingView: false,
    getViewState: () => view,
    setViewState: async (next: ViewState) => show(next),
  };
  const workspace = {
    getMostRecentContentLeaf: () => leaf,
    getLeafById: (id: string) => (id === 'tab' ? leaf : null),
    setActiveLeaf: () => undefined,
    on: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as Workspace;
  let moves = 0;
  const history = new ViewHistory(
    workspace,
    (path) => !gone.includes(path),
    () => moves++,
  );
  const note = (file: string | null, cursor = 0): ViewState => ({
    type: 'markdown',
    state: { file, cursor },
  });
  return { history, show, note, shown: () => view, moves: () => moves };
}

describe('ViewHistory', () => {
  it('geht Schritt für Schritt zurück und stellt den Zustand wieder her', async () => {
    const { history, show, note, shown } = setUp();
    show(note('A.md'));
    show(note('B.md'));
    show(note('C.md'));

    expect(await history.back()).toBe(true);
    expect(shown()).toEqual(note('B.md'));
    expect(await history.back()).toBe(true);
    expect(shown()).toEqual(note('A.md'));
    expect(await history.back()).toBe(false);
  });

  it('zählt weder den Cursor noch eine Ansicht, die ihre Datei noch lädt', async () => {
    const { history, show, note, shown, moves } = setUp();
    show(note('A.md'));
    show(note('A.md', 5));
    show(note(null));
    show(note('B.md'));

    expect(moves()).toBe(2);
    await history.back();
    expect(shown()).toEqual(note('A.md', 5));
  });

  it('überspringt gelöschte Dateien', async () => {
    const { history, show, note, shown } = setUp(['B.md']);
    show(note('A.md'));
    show(note('B.md'));
    show(note('C.md'));

    await history.back();
    expect(shown()).toEqual(note('A.md'));
  });
  it('verschluckt sich nicht, wenn man schnell hintereinander drückt', async () => {
    const { history, show, note, shown } = setUp();
    show(note('A.md'));
    show(note('B.md'));
    show(note('C.md'));

    expect(await Promise.all([history.back(), history.back(), history.back()])).toEqual([
      true,
      true,
      false,
    ]);
    expect(shown()).toEqual(note('A.md'));
  });
});
