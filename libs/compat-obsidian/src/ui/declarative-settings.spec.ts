// @vitest-environment jsdom
import { MemoryVaultAdapter, Workbench, Workspace as WorkspaceRuntime } from '@mycel/api-v2';
import {
  MetadataCache as MetadataIndex,
  Vault as VaultModel,
  VaultConfig,
  WorkspaceLayout,
} from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../api/app';
import { Plugin } from '../api/plugin';
import { installDomExtensions } from '../dom/dom-extensions';
import type { SettingDefinitionItem } from './setting-definitions';
import { SettingPage } from './setting-group';
import { hideSettingTab, PluginSettingTab, SettingTab, showSettingTab } from './setting-tab';

const MANIFEST = {
  id: 'test',
  name: 'Test',
  author: '',
  version: '1.0.0',
  minAppVersion: '1.13.0',
  description: '',
};

class TestPlugin extends Plugin {
  settings: Record<string, unknown> = {};
}

afterEach(() => document.body.replaceChildren());

async function setup(settings: Record<string, unknown> = {}) {
  const adapter = new MemoryVaultAdapter({ 'Vorlagen/Notiz.md': '', 'Start.md': '' });
  const model = new VaultModel(adapter, { name: 'Test' });
  await model.load();
  const index = new MetadataIndex(model, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  const workbench = new Workbench({
    document,
    vault: adapter,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    config: new VaultConfig(adapter),
  });
  const workspace = new WorkspaceRuntime({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  const app = new App(workbench, { vault: model, metadataCache: index, workspace });
  const plugin = new TestPlugin(app, MANIFEST);
  plugin.settings = settings;
  const save = vi.spyOn(plugin, 'saveData').mockResolvedValue();

  /** Ein Tab mit den Definitionen aus `define`, eingehängt wie im Dialog. */
  function show(define: (tab: PluginSettingTab) => SettingDefinitionItem[]) {
    class Tab extends PluginSettingTab {
      override getSettingDefinitions() {
        return define(this);
      }
    }
    const tab = new Tab(app, plugin);
    document.body.append(tab.containerEl);
    showSettingTab(tab);
    return tab;
  }

  return { app, plugin, save, show };
}

const names = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>('.setting-item')]
    .filter((el) => !el.closest('[hidden]'))
    .map((el) => el.querySelector('.setting-item-name')?.textContent);

const row = (root: ParentNode, name: string) =>
  [...root.querySelectorAll<HTMLElement>('.setting-item')].find(
    (el) => el.querySelector('.setting-item-name')?.textContent === name,
  )!;

const info = (root: ParentNode, name: string) =>
  row(root, name).querySelector<HTMLElement>('.setting-item-info')!;

const type = (input: HTMLInputElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event('input'));
};

describe('deklarative Einstellungen', () => {
  it('kennzeichnet den Tab als Oberfläche eines Plugins, damit dessen eigene Klassen gewinnen', async () => {
    const { show } = await setup();
    const tab = show(() => []);
    expect(tab.containerEl.matches('.vertical-tab-content.mycel-plugin-ui')).toBe(true);
  });

  it('zeigt die Werte aus plugin.settings und speichert Änderungen sofort', async () => {
    const { plugin, save, show } = await setup({ ordner: 'Vorlagen', an: false });
    const tab = show(() => [
      { name: 'Ordner', control: { type: 'folder', key: 'ordner' } },
      { name: 'An', control: { type: 'toggle', key: 'an' } },
      {
        name: 'Art',
        control: { type: 'dropdown', key: 'art', defaultValue: 'b', options: { a: 'A', b: 'B' } },
      },
    ]);

    const input = row(tab.containerEl, 'Ordner').querySelector('input')!;
    expect(input.value).toBe('Vorlagen');
    expect(row(tab.containerEl, 'Art').querySelector('select')!.value).toBe('b');

    type(input, 'Start');
    row(tab.containerEl, 'An').querySelector<HTMLElement>('.checkbox-container')!.click();
    expect(plugin.settings).toEqual({ ordner: 'Start', an: true });
    expect(save).toHaveBeenLastCalledWith(plugin.settings);
  });

  it('speichert nicht, was validate ablehnt, und meldet es unter der Zeile', async () => {
    const { plugin, show } = await setup({ zeit: 5 });
    const tab = show(() => [
      {
        name: 'Zeit',
        control: {
          type: 'number',
          key: 'zeit',
          validate: (value) => (value > 0 ? undefined : 'Muss positiv sein'),
        },
      },
    ]);
    const input = row(tab.containerEl, 'Zeit').querySelector('input')!;

    type(input, '-1');
    expect(row(tab.containerEl, 'Zeit').textContent).toContain('Muss positiv sein');
    expect(plugin.settings['zeit']).toBe(5);

    type(input, '7');
    expect(row(tab.containerEl, 'Zeit').textContent).not.toContain('Muss positiv sein');
    expect(plugin.settings['zeit']).toBe(7);
  });

  it('wertet visible nach einer Änderung neu aus und baut Verborgenes erst dann', async () => {
    const { plugin, show } = await setup({ an: false });
    const render = vi.fn();
    const tab = show(() => [
      { name: 'An', control: { type: 'toggle', key: 'an' } },
      { name: 'Mehr', visible: () => plugin.settings['an'] === true, render },
    ]);
    expect(names(tab.containerEl)).toEqual(['An']);
    expect(render).not.toHaveBeenCalled();

    row(tab.containerEl, 'An').querySelector<HTMLElement>('.checkbox-container')!.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(names(tab.containerEl)).toEqual(['An', 'Mehr']);
    expect(render).toHaveBeenCalledOnce();
  });

  it('räumt render-Zeilen auf und ruft display() nicht, wenn es Definitionen gibt', async () => {
    const { show } = await setup();
    const cleanup = vi.fn();
    const display = vi.fn();
    const tab = show((self) => {
      self.display = display;
      return [{ name: 'Eigen', render: () => cleanup }];
    });
    expect(display).not.toHaveBeenCalled();
    hideSettingTab(tab);
    expect(cleanup).toHaveBeenCalledOnce();
    expect(tab.containerEl.childElementCount).toBe(0);
  });

  it('ruft display(), wenn es keine Definitionen gibt', async () => {
    const { show } = await setup();
    const display = vi.fn();
    show((self) => {
      self.display = display;
      return [];
    });
    expect(display).toHaveBeenCalledOnce();
  });

  it('öffnet Unterseiten, führt zurück und bleibt bei update() auf der Seite', async () => {
    const { show } = await setup();
    const tab = show(() => [
      {
        type: 'group',
        items: [
          {
            type: 'page',
            name: 'Kürzel',
            displayValue: () => '2',
            items: [{ name: 'Innen' }],
          },
        ],
      },
    ]);
    expect(row(tab.containerEl, 'Kürzel').textContent).toContain('2');

    info(tab.containerEl, 'Kürzel').click();
    expect(names(tab.containerEl)).toEqual(['Innen']);
    expect(tab.containerEl.querySelector('.setting-page-title')!.textContent).toBe('Kürzel');
    tab.update();
    expect(names(tab.containerEl)).toEqual(['Innen']);

    tab.containerEl.querySelector<HTMLElement>('.mycel-setting-back')!.click();
    expect(names(tab.containerEl)).toEqual(['Kürzel']);
    expect(document.activeElement).toBe(info(tab.containerEl, 'Kürzel'));
  });

  it('zeigt eigene SettingPage-Seiten und versteckt sie beim Verlassen', async () => {
    installDomExtensions(window);
    const { show } = await setup();
    const hide = vi.fn();
    const display = vi.fn();
    class Skripte extends SettingPage {
      display() {
        display();
        this.containerEl.textContent = 'Skripte';
      }
      override hide() {
        hide();
      }
    }
    const tab = show(() => [{ type: 'page', name: 'Skripte', page: () => new Skripte() }]);

    info(tab.containerEl, 'Skripte').click();
    tab.update();
    expect(display).toHaveBeenCalledOnce();
    expect(tab.containerEl.querySelector('.setting-page-content')!.textContent).toBe('Skripte');

    tab.containerEl.querySelector<HTMLElement>('.mycel-setting-back')!.click();
    expect(hide).toHaveBeenCalledOnce();
  });

  it('leert einen Tab erst nach seinem hide (Periodic Notes)', async () => {
    const { app } = await setup();
    const parents: (Node | null)[] = [];
    class SvelteTab extends SettingTab {
      override display() {
        this.containerEl.append(document.createElement('nav'));
      }
      override hide() {
        super.hide();
        parents.push(this.containerEl.firstChild?.parentNode ?? null);
      }
    }
    const tab = new SvelteTab(app);
    showSettingTab(tab);
    hideSettingTab(tab);
    expect(parents).toEqual([tab.containerEl]);
    expect(tab.containerEl.childElementCount).toBe(0);
  });

  it('ergänzt, entfernt und verschiebt Listeneinträge, auch per Tastatur', async () => {
    const { show } = await setup();
    const items = ['eins', 'zwei', 'drei'];
    const edit = vi.fn();
    const tab = show(() => [
      {
        type: 'list',
        heading: 'Liste',
        emptyState: 'Noch nichts.',
        addItem: { name: 'Eintrag ergänzen', action: () => undefined },
        onDelete: (index) => void items.splice(index, 1),
        onReorder: (from, to) => void items.splice(to, 0, ...items.splice(from, 1)),
        items: items.map((name) => ({ name, action: edit })),
      },
    ]);
    const key = (el: Element, name: string) =>
      el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    const handle = (name: string) =>
      row(tab.containerEl, name).querySelector<HTMLElement>('.mycel-setting-handle')!;

    info(tab.containerEl, 'zwei').click();
    expect(edit).toHaveBeenCalledWith(row(tab.containerEl, 'zwei'), 1);

    handle('zwei').focus();
    key(handle('zwei'), 'ArrowUp');
    expect(items).toEqual(['zwei', 'eins', 'drei']);
    expect(document.activeElement).toBe(handle('zwei'));

    row(tab.containerEl, 'zwei').querySelector<HTMLElement>('[aria-label="Entfernen"]')!.click();
    expect(items).toEqual(['eins', 'drei']);
    info(tab.containerEl, 'eins').focus();
    key(info(tab.containerEl, 'eins'), 'Delete');
    expect(items).toEqual(['drei']);
    expect(document.activeElement).toBe(info(tab.containerEl, 'drei'));

    key(info(tab.containerEl, 'drei'), 'Delete');
    expect(tab.containerEl.textContent).toContain('Noch nichts.');
    expect(tab.containerEl.textContent).toContain('Eintrag ergänzen');
  });

  it('filtert eine Gruppe über ihr Suchfeld und behält die Suche beim Neuzeichnen', async () => {
    const { show } = await setup();
    const tab = show(() => [
      {
        type: 'group',
        heading: 'Alle',
        search: { match: (def, query) => def.name.includes(query) },
        items: [{ name: 'Apfel' }, { name: 'Birne' }, { name: 'immer', searchable: false }],
      },
    ]);
    const search = () => tab.containerEl.querySelector<HTMLInputElement>('input[type="search"]')!;

    search().focus();
    type(search(), 'Bir');
    expect(names(tab.containerEl)).toEqual(['Alle', 'Birne', 'immer']);
    tab.update();
    expect(search().value).toBe('Bir');
    expect(document.activeElement).toBe(search());
    expect(names(tab.containerEl)).toEqual(['Alle', 'Birne', 'immer']);
  });

  it('erlaubt SettingTab ohne app und zeigt Werte aus addDisplayValue', async () => {
    const { app, show } = await setup();
    class Eigene extends SettingTab {
      constructor() {
        super();
        this.app = app;
      }
    }
    expect(new Eigene().app).toBe(app);

    const tab = show(() => [
      {
        name: 'Stand',
        render: (setting) =>
          void setting.addDisplayValue((value) => value.setValue('Fehlt').setStatus('warning')),
      },
    ]);
    expect(row(tab.containerEl, 'Stand').textContent).toContain('Fehlt');
    expect(
      row(tab.containerEl, 'Stand').querySelector('.mycel-setting-warning[hidden]'),
    ).toBeNull();
  });

  it('zeigt Beschreibungen aus demselben Fragment auch beim zweiten Mal', async () => {
    const { show } = await setup();
    const desc = document.createDocumentFragment();
    desc.append(document.createTextNode('Mit Fragment'));
    const tab = show(() => [{ name: 'A', desc }]);
    tab.update();
    expect(row(tab.containerEl, 'A').textContent).toContain('Mit Fragment');
  });
});
