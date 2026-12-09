import { ApplicationRef, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  createInlineSearchBackend,
  MemoryVaultAdapter,
  VAULT_CHANNELS,
  type MetadataParser,
  type VaultAdapter,
  type VaultMethod,
} from '@mycel/core';
import { fileExplorerPlugin } from '../file-explorer/file-explorer-plugin';
import { CORE_PLUGINS } from '../session/core-plugin';
import { METADATA_PARSER } from '../session/metadata-parser';
import { SEARCH_BACKEND } from '../session/search-backend';
import { VAULT_BRIDGE, type VaultBridge } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';
import { GlobalSearch } from './global-search';
import { SEARCH_COMMAND, SEARCH_VIEW_TYPE, searchPlugin, SearchView } from './search-plugin';

/** Findet nur `#tag`; die echte Grammatik liegt außerhalb von `libs/ui` (Schichtgrenzen). */
const tagParser: MetadataParser = {
  parse: async (text) => {
    const tags = [...text.matchAll(/#[\w/]+/g)].map((match) => {
      const at = (offset: number) => ({ line: 0, col: 0, offset });
      const start = match.index ?? 0;
      return { tag: match[0], position: { start: at(start), end: at(start + match[0].length) } };
    });
    return tags.length > 0 ? { tags } : {};
  },
};

function bridgeFor(adapter: MemoryVaultAdapter): VaultBridge {
  return {
    choose: async () => '/vaults/Test',
    open: async () => ({ root: '/vaults/Test', name: 'Test' }),
    invoke: async (channel, method, args) => {
      if (channel !== VAULT_CHANNELS.call) throw new Error(`Kanal ${channel}`);
      const fn = adapter[method as VaultMethod] as (...params: unknown[]) => Promise<unknown>;
      return fn.apply(adapter as VaultAdapter, args as unknown[]);
    },
    onChanged: () => () => undefined,
    recent: async () => [],
    forgetRecent: async () => undefined,
    onCloseRequest: () => () => undefined,
  };
}

async function openVault(files: Record<string, string>) {
  TestBed.configureTestingModule({
    providers: [
      { provide: VAULT_BRIDGE, useValue: bridgeFor(new MemoryVaultAdapter(files)) },
      { provide: CORE_PLUGINS, useValue: [fileExplorerPlugin, searchPlugin] },
      { provide: METADATA_PARSER, useValue: tagParser },
      { provide: SEARCH_BACKEND, useFactory: () => createInlineSearchBackend() },
    ],
  });
  const session = TestBed.inject(VaultSession);
  await session.open({
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  });
  await session.metadataCache()!.whenIdle();
  return session;
}

/** Wartet Ruhezeit der Suche und Änderungserkennung ab. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  await TestBed.inject(ApplicationRef).whenStable();
}

function paneOf(session: VaultSession): HTMLElement {
  const leaf = session.workspace()!.getLeavesOfType(SEARCH_VIEW_TYPE)[0]!;
  return leaf.containerEl;
}

describe('Suchansicht', () => {
  it('liegt in der linken Seitenleiste hinter dem Dateibaum und hat ein Tastenkürzel', async () => {
    const session = await openVault({ 'a.md': 'x' });
    expect(session.layout()?.left.children[0]).toMatchObject({
      leaves: [{ viewType: 'file-explorer' }, { viewType: SEARCH_VIEW_TYPE, title: 'Suche' }],
    });
    const command = session.workbench()!.commands.get(SEARCH_COMMAND);
    expect(command?.hotkeys).toEqual([{ modifiers: ['Mod', 'Shift'], key: 'F' }]);
  });

  it('führt Aufrufe nach, die vor dem Nachladen der Ansicht kamen', async () => {
    const session = await openVault({ 'a.md': 'x' });
    const leaf = session.workspace()!.getLeavesOfType(SEARCH_VIEW_TYPE)[0]!;
    const view = new SearchView(leaf, TestBed.inject(EnvironmentInjector));
    document.body.append(view.containerEl);

    view.setQuery('brot');
    view.focusInput();
    await view.open();
    await settle();

    const input = view.containerEl.querySelector<HTMLInputElement>('input')!;
    expect(input.value).toBe('brot');
    expect(document.activeElement).toBe(input);
    await view.close();
    view.containerEl.remove();
  });

  it('zeigt Treffer mit hervorgehobener Textstelle, gesetzt über GlobalSearch', async () => {
    const session = await openVault({
      'Rezepte/Brot.md': 'Sauerteig ansetzen\nMehl und Wasser mischen #backen',
      'Notiz.md': 'Nichts davon',
    });
    await TestBed.inject(GlobalSearch).open('mehl');
    await settle();

    const pane = paneOf(session);
    const titles = [...pane.querySelectorAll('.search-result-file-title .tree-item-inner')];
    expect(titles.map((el) => el.getAttribute('data-path'))).toEqual(['Rezepte/Brot.md']);
    expect(pane.querySelector('.search-results-result-count')?.textContent).toContain(
      '1 Treffer in 1 Datei',
    );
    const match = pane.querySelector('.search-result-file-match');
    expect(match?.textContent).toBe('Mehl und Wasser mischen #backen');
    expect(match?.querySelector('.search-result-file-matched-text')?.textContent).toBe('Mehl');
    expect(pane.querySelector<HTMLInputElement>('.search-input-container input')?.value).toBe(
      'mehl',
    );
  });

  it('sucht Tags über den Index und meldet Syntaxfehler', async () => {
    const session = await openVault({ 'a.md': 'Text #backen', 'b.md': 'backen ohne Tag' });
    const search = TestBed.inject(GlobalSearch);

    await search.open('tag:#backen');
    await settle();
    const pane = paneOf(session);
    const paths = [...pane.querySelectorAll('[data-path]')].map((el) =>
      el.getAttribute('data-path'),
    );
    expect(paths).toEqual(['a.md']);

    await search.open('/(/');
    await settle();
    expect(pane.querySelector('.search-error')?.textContent).toContain('Ungültiger regulärer');
  });

  it('zeigt bei leerer Abfrage die Operatoren', async () => {
    const session = await openVault({ 'a.md': 'x' });
    await TestBed.inject(GlobalSearch).open('');
    await settle();
    expect(paneOf(session).querySelectorAll('.search-help-item').length).toBeGreaterThan(3);
  });
});
