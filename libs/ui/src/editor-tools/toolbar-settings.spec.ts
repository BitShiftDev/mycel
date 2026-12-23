import { describe, expect, it, vi } from 'vitest';
import {
  ALL_ENTRIES,
  DEFAULT_TOOLBAR,
  moveEntry,
  SEPARATOR,
  SLIM_ENTRIES,
  snippetEntry,
  TOOLBAR_STORAGE_KEY,
  ToolbarSettingsStore,
  visibleEntries,
  withOwnEntries,
  type ToolbarEntry,
} from './toolbar-settings';

const entry = (id: string, isHidden = false): ToolbarEntry => ({ id, isHidden });
const ids = (entries: readonly ToolbarEntry[]) => entries.map(({ id }) => id);
const visibleIds = (entries: readonly ToolbarEntry[]) => ids(visibleEntries(entries));

function storage(raw?: string) {
  const data = new Map<string, string>(raw === undefined ? [] : [[TOOLBAR_STORAGE_KEY, raw]]);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    raw: () => data.get(TOOLBAR_STORAGE_KEY),
  };
}

describe('visibleEntries', () => {
  it('lässt Ausgeblendetes weg und Trenner, die dann nichts mehr trennen', () => {
    expect(
      visibleIds([
        entry(SEPARATOR),
        entry('a'),
        entry(SEPARATOR),
        entry('b', true),
        entry(SEPARATOR),
        entry('c'),
        entry(SEPARATOR),
        entry('d', true),
        entry(SEPARATOR),
      ]),
    ).toEqual(['a', SEPARATOR, 'c']);
    expect(visibleIds([entry(SEPARATOR), entry('a', true), entry(SEPARATOR)])).toEqual([]);
  });

  it('zeigt mit „Schlank“ sieben Knöpfe', () => {
    expect(visibleIds(SLIM_ENTRIES).filter((id) => id !== SEPARATOR)).toHaveLength(7);
    expect(ids(SLIM_ENTRIES)).toEqual(ids(ALL_ENTRIES));
  });
});

describe('moveEntry', () => {
  const list = ['a', 'b', 'c'].map((id) => entry(id));

  it('verschiebt nach vorn und hinten', () => {
    expect(ids(moveEntry(list, 0, 2))).toEqual(['b', 'c', 'a']);
    expect(ids(moveEntry(list, 2, 0))).toEqual(['c', 'a', 'b']);
  });

  it('lässt alles stehen, wo es nicht weitergeht', () => {
    expect(moveEntry(list, 0, -1)).toBe(list);
    expect(moveEntry(list, 2, 3)).toBe(list);
    expect(moveEntry(list, 1, 1)).toBe(list);
  });
});

const template: ToolbarEntry = {
  id: 'templates:insert-template',
  isHidden: false,
  command: { name: 'Vorlage einfügen' },
};
const snippet = { name: 'Taste', icon: 'star', before: '<kbd>', after: '</kbd>' };

describe('withOwnEntries', () => {
  it('stellt eigene Knöpfe hinter die Vorlage, ein- wie ausgeblendet', () => {
    const own = { ...snippetEntry(snippet), isHidden: true };
    const entries = withOwnEntries(SLIM_ENTRIES, [own, ...moveEntry(ALL_ENTRIES, 0, 3), template]);
    expect(entries).toEqual([...SLIM_ENTRIES, own, template]);
  });
});

describe('ToolbarSettingsStore', () => {
  it('merkt sich eigene Knöpfe samt Text und Icon', () => {
    const saved = storage();
    const entries = [
      template,
      ...ALL_ENTRIES,
      { ...template, id: 'x:y', isHidden: true, command: { name: 'X', icon: 'pin' } },
      snippetEntry(snippet),
    ];
    new ToolbarSettingsStore(saved).update({ entries });
    expect(new ToolbarSettingsStore(saved).settings.entries).toEqual(entries);
  });

  it('übergeht unvollständige eigene Knöpfe', () => {
    const { settings } = new ToolbarSettingsStore(
      storage(
        JSON.stringify({
          entries: [
            { id: 'mycel-snippet:1', snippet: { name: 'Ohne Text', icon: 'star' } },
            { id: 'mycel-snippet:2' },
            { id: 'a:b', command: null },
            { id: 'a:c', command: { name: 'C', icon: 3 } },
          ],
        }),
      ),
    );
    expect(settings.entries[0]).toEqual({ id: 'a:c', isHidden: false, command: { name: 'C' } });
    expect(settings.entries).toHaveLength(1 + new Set(ids(ALL_ENTRIES)).size - 1);
  });

  it('speichert nur Abweichungen und liest sie wieder', () => {
    const saved = storage();
    const store = new ToolbarSettingsStore(saved);
    const changed = vi.fn();
    const stop = store.onChange(changed);
    expect(store.settings).toBe(DEFAULT_TOOLBAR);
    store.update({ position: 'floating' });
    expect(saved.raw()).toBe('{"position":"floating"}');
    const entries = [entry('link'), entry(SEPARATOR), ...moveEntry(SLIM_ENTRIES, 0, 3)].filter(
      ({ id }, index) => index === 0 || id !== 'link',
    );
    store.update({ isEnabled: false, entries });
    expect(new ToolbarSettingsStore(saved).settings).toEqual({
      isEnabled: false,
      position: 'floating',
      entries,
    });
    store.update(DEFAULT_TOOLBAR);
    expect(saved.raw()).toBeUndefined();
    expect(changed).toHaveBeenCalledTimes(3);
    stop();
    store.update({ isEnabled: false });
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it('übergeht Unbekanntes und Doppeltes und hängt neue Knöpfe ausgeblendet an', () => {
    const { settings } = new ToolbarSettingsStore(
      storage(
        JSON.stringify({
          position: 'links',
          entries: [
            { id: 'heading' },
            { id: 'gibt-es-nicht' },
            { id: 'heading', hidden: true },
            { id: SEPARATOR },
            { id: SEPARATOR },
            { id: 'link', hidden: true },
            null,
          ],
        }),
      ),
    );
    expect(settings.position).toBe('top');
    expect(settings.entries.slice(0, 4)).toEqual([
      entry('heading'),
      entry(SEPARATOR),
      entry(SEPARATOR),
      entry('link', true),
    ]);
    expect(settings.entries.slice(4).every(({ isHidden }) => isHidden)).toBe(true);
    expect(new Set(ids(settings.entries))).toEqual(new Set(ids(ALL_ENTRIES)));
  });

  it.each(['kaputt', '[]', 'null', '{"entries":3}'])(
    'fällt bei %s auf die Vorgabe zurück',
    (raw) => {
      expect(new ToolbarSettingsStore(storage(raw)).settings).toEqual(DEFAULT_TOOLBAR);
    },
  );

  it('gilt ohne Speicher bis zum Neustart', () => {
    const store = new ToolbarSettingsStore(null);
    store.update({ isEnabled: false });
    expect(store.settings.isEnabled).toBe(false);
  });
});
