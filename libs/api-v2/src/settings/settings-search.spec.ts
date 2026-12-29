// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryVaultAdapter } from '@mycel/core';
import type { Disposable } from '../lifecycle/disposable';
import { Workbench, type SettingTabContribution } from '../workbench/workbench';
import { addDropdown, createSettingRow } from './setting-row';
import { SettingsModal } from './settings-modal';
import { findSettings } from './settings-search';

type Row = readonly [name: string, desc?: string, choices?: readonly string[]];

function tab(id: string, name: string, rows: readonly Row[], group?: 'app' | 'plugins') {
  const containerEl = document.createElement('div');
  return {
    id,
    name,
    containerEl,
    ...(group ? { group } : {}),
    display: vi.fn((): void | Promise<void> => {
      containerEl.replaceChildren();
      for (const [rowName, desc, choices] of rows) {
        const { controlEl } = createSettingRow(containerEl, {
          name: rowName,
          ...(desc ? { desc } : {}),
        });
        if (!choices) continue;
        addDropdown(controlEl, {
          entries: choices.map((choice) => [choice, choice] as const),
          value: choices[0] ?? '',
          label: rowName,
          onChange: () => undefined,
        });
      }
    }),
    hide: vi.fn(() => containerEl.replaceChildren()),
  } satisfies SettingTabContribution;
}

const appearance = () =>
  tab('appearance', 'Darstellung', [
    ['Farbschema', 'Wie hell Mycel ist.', ['Hell', 'Dunkel']],
    ['Schriftgröße', 'In Pixeln.'],
  ]);
const notes = () =>
  tab('daily', 'Tägliche Notizen', [
    ['Datumsformat', 'Name der Notiz.'],
    ['Vorlage', 'Womit die Notiz beginnt, auch die Schrift.'],
  ]);

let detachKeys: Disposable | undefined;

function setup(...tabs: SettingTabContribution[]) {
  const workbench = new Workbench({
    document,
    vault: new MemoryVaultAdapter(),
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  detachKeys = workbench.keymap.attach(document);
  for (const contribution of tabs) workbench.settingTabs.add(contribution);
  const modal = new SettingsModal(workbench);
  modal.open();
  return { workbench, modal };
}

const searchEl = () => document.querySelector<HTMLInputElement>('.mycel-settings-search')!;
function type(text: string): void {
  searchEl().value = text;
  searchEl().dispatchEvent(new Event('input'));
}
const press = (key: string, target: Element = searchEl()) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const results = () =>
  [...document.querySelectorAll('.mycel-settings-result > .setting-item-name')].map(
    (el) => el.textContent,
  );

afterEach(() => {
  detachKeys?.dispose();
  document.body.replaceChildren();
});

describe('findSettings', () => {
  const tabs = [
    { tab: appearance(), rows: [{ name: 'Schriftgröße', desc: 'In Pixeln.', extra: '' }] },
    {
      tab: notes(),
      rows: [
        { name: 'Vorlage', desc: 'Auch die Schrift.', extra: '' },
        { name: 'Neue Schrift', desc: '', extra: '' },
      ],
    },
  ];
  const find = (query: string) =>
    findSettings(tabs, query).map(({ tab: { name }, hits }) => [name, hits.map((hit) => hit.name)]);

  it('ordnet Treffer im Namen vor solche in der Erklärung', () => {
    expect(find('SCHRIFT')).toEqual([
      ['Darstellung', ['Schriftgröße']],
      ['Tägliche Notizen', ['Neue Schrift', 'Vorlage']],
    ]);
  });

  it('verlangt jedes Wort, der Name des Tabs zählt mit', () => {
    expect(find('täglich schrift vorlage')).toEqual([['Tägliche Notizen', ['Vorlage']]]);
    expect(find('schrift rakete')).toEqual([]);
    expect(find('  ')).toEqual([]);
  });

  it('findet einen Tab auch nur an seinem Namen', () => {
    expect(find('darstell')).toEqual([['Darstellung', []]]);
  });
});

describe('Suche im Einstellungsdialog', () => {
  it('zeigt Treffer aus allen Tabs, auch aus Auswahllisten', async () => {
    setup(notes(), appearance());
    expect(document.activeElement).toBe(searchEl());

    type('dunkel');
    await vi.waitFor(() => expect(results()).toEqual(['Darstellung', 'Farbschema']));
    expect(document.querySelector('.vertical-tab-nav-item.is-active')).toBeNull();

    type('gibt es nicht');
    await vi.waitFor(() =>
      expect(document.querySelector('.mycel-settings-results')?.textContent).toContain(
        'Keine Einstellung passt zu „gibt es nicht“.',
      ),
    );
  });

  it('zeigt in der Liste nur Tabs mit Treffern, in ihren Gruppen', async () => {
    const list = () =>
      [
        ...document.querySelectorAll('.vertical-tab-header-group-title, .vertical-tab-nav-item'),
      ].map((el) => el.textContent);
    const spelling = tab('spellcheck', 'Rechtschreibung', [['Sprachen']]);
    const plugin = tab('plugin', 'Kalender', [['Wochenbeginn']], 'plugins');
    setup(plugin, spelling, appearance());
    const all = ['Allgemein', 'Darstellung', 'Editor', 'Rechtschreibung', 'Plugins', 'Kalender'];
    expect(list()).toEqual(all);

    type('schriftgr');
    await vi.waitFor(() => expect(list()).toEqual(['Allgemein', 'Darstellung']));
    type('sprachen');
    await vi.waitFor(() => expect(list()).toEqual(['Editor', 'Rechtschreibung']));
    type('gibt es nicht');
    await vi.waitFor(() => expect(list()).toEqual([]));

    press('Escape');
    expect(list()).toEqual(all);
  });

  it('öffnet mit der Eingabetaste den Tab und hebt die Zeile hervor', async () => {
    const { modal } = setup(notes(), appearance());
    type('schriftgr');
    await vi.waitFor(() => expect(results()).toEqual(['Darstellung', 'Schriftgröße']));

    press('Enter');

    expect(modal.activeTabId).toBe('appearance');
    expect(searchEl().value).toBe('');
    await vi.waitFor(() =>
      expect(document.querySelector('.mycel-setting-found')?.textContent).toContain('Schriftgröße'),
    );
  });

  it('lässt sich mit den Pfeiltasten durchgehen', async () => {
    const { modal } = setup(notes(), appearance());
    type('schrift');
    await vi.waitFor(() => expect(results()).toHaveLength(4));

    press('ArrowDown');
    expect(document.activeElement?.textContent).toBe('Darstellung');
    for (let step = 0; step < 3; step++) press('ArrowDown', document.activeElement!);
    expect(document.activeElement?.textContent).toContain('Vorlage');
    (document.activeElement as HTMLElement).click();
    expect(modal.activeTabId).toBe('daily');
  });

  it('kehrt mit Escape zum Tab davor zurück und schließt erst beim zweiten Mal', async () => {
    const daily = notes();
    const { modal } = setup(appearance(), daily);
    modal.openTab('daily');
    type('farb');
    await vi.waitFor(() => expect(results()).toContain('Farbschema'));

    press('Escape');
    expect(modal.activeTabId).toBe('daily');
    expect(daily.containerEl.textContent).toContain('Datumsformat');
    press('Escape');
    expect(modal.isOpen).toBe(false);
  });

  it('liest Tabs, die ihren Inhalt erst nachladen', async () => {
    const lazy = tab('lazy', 'Rechtschreibung', [['Sprachen']]);
    const fill = lazy.display.getMockImplementation()!;
    lazy.display.mockImplementation(async () => {
      await Promise.resolve();
      setTimeout(() => void fill(), 40);
    });
    setup(appearance(), lazy);

    type('sprach');
    await vi.waitFor(() => expect(results()).toEqual(['Rechtschreibung', 'Sprachen']));
    expect(lazy.hide).toHaveBeenCalled();
  });

  it('ruft Tabs von Plugins nicht ungefragt auf und kennt sie nach dem ersten Öffnen', async () => {
    const plugin = tab('plugin', 'Kalender', [['Wochenbeginn']], 'plugins');
    const { modal } = setup(appearance(), plugin);

    type('kalender');
    await vi.waitFor(() => expect(results()).toEqual(['Kalender']));
    type('wochen');
    await vi.waitFor(() => expect(results()).toEqual([]));
    expect(plugin.display).not.toHaveBeenCalled();

    modal.openTab('plugin');
    modal.close();
    modal.open();
    type('wochen');
    await vi.waitFor(() => expect(results()).toEqual(['Kalender', 'Wochenbeginn']));
  });

  it('übersteht einen Tab, der sich nicht aufbauen lässt', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = tab('broken', 'Kaputt', []);
    setup(appearance(), broken);
    broken.display.mockImplementation(() => {
      throw new Error('kaputt');
    });

    type('farbschema');
    await vi.waitFor(() => expect(results()).toEqual(['Darstellung', 'Farbschema']));
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('nimmt neue Tabs auf, während gesucht wird', async () => {
    const { workbench } = setup(appearance());
    type('vorlage');
    await vi.waitFor(() => expect(document.querySelector('[role="status"]')).not.toBeNull());

    workbench.settingTabs.add(notes());
    await vi.waitFor(() => expect(results()).toEqual(['Tägliche Notizen', 'Vorlage']));
  });
});
