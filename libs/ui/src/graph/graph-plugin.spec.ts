import { TestBed } from '@angular/core/testing';
import {
  createInlineSearchBackend,
  MemoryVaultAdapter,
  VAULT_CHANNELS,
  type GraphLayout,
  type MetadataParser,
  type VaultAdapter,
  type VaultMethod,
} from '@mycel/core';
import type { GraphData } from '@mycel/core/graph';
import { markdownEditorPlugin } from '../markdown-editor/markdown-editor-plugin';
import { CORE_PLUGINS } from '../session/core-plugin';
import { METADATA_PARSER } from '../session/metadata-parser';
import { SEARCH_BACKEND } from '../session/search-backend';
import { VAULT_BRIDGE, type VaultBridge } from '../session/vault-bridge';
import { VaultSession } from '../session/vault-session';
import { GRAPH_LAYOUT_FACTORY } from './graph-layout-factory';
import {
  GRAPH_VIEW_TYPE,
  graphPlugin,
  LOCAL_GRAPH_VIEW_TYPE,
  localGraphPlugin,
  OPEN_GRAPH_COMMAND,
} from './graph-plugin';
import { GRAPH_RENDERER_FACTORY, type GraphRenderer } from './graph-renderer';
import type { GraphFrame } from './graph-scene';

/** Findet nur `[[Ziel]]`; die echte Grammatik liegt außerhalb von `libs/ui` (Schichtgrenzen). */
const linkParser: MetadataParser = {
  parse: async (text) => {
    const position = { start: { line: 0, col: 0, offset: 0 }, end: { line: 0, col: 0, offset: 0 } };
    const links = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map((match) => ({
      link: match[1] ?? '',
      original: match[0],
      position,
    }));
    return links.length > 0 ? { links } : {};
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

/** Layout ohne Worker: alle Knoten auf einer Linie, sofort in Ruhe. */
function lineLayout(sent: GraphData[]): GraphLayout {
  let listener: ((positions: Float32Array, running: boolean) => void) | null = null;
  return {
    setGraph(data) {
      sent.push(data);
      const positions = new Float32Array(data.nodes.flatMap((_node, i) => [i * 40, 0]));
      queueMicrotask(() => listener?.(positions, false));
    },
    setForces: () => undefined,
    pin: () => undefined,
    release: () => undefined,
    reheat: () => undefined,
    onPositions(next) {
      listener = next;
      return () => (listener = null);
    },
    dispose: () => undefined,
  };
}

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const sent: GraphData[] = [];
  const frames: GraphFrame[] = [];
  const renderer: GraphRenderer = {
    render: (frame) => frames.push(frame),
    destroy: () => undefined,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: VAULT_BRIDGE, useValue: bridgeFor(adapter) },
      { provide: CORE_PLUGINS, useValue: [markdownEditorPlugin, localGraphPlugin, graphPlugin] },
      { provide: METADATA_PARSER, useValue: linkParser },
      { provide: SEARCH_BACKEND, useFactory: () => createInlineSearchBackend() },
      { provide: GRAPH_LAYOUT_FACTORY, useValue: () => lineLayout(sent) },
      { provide: GRAPH_RENDERER_FACTORY, useValue: async () => renderer },
    ],
  });
  const session = TestBed.inject(VaultSession);
  const shell = {
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
  };
  document.body.append(shell.ribbonEl);
  await session.open(shell);
  await session.metadataCache()!.whenIdle();
  await vi.waitFor(() => expect(session.indexing()).toBe(false));
  return { session, shell, sent, frames, adapter };
}

describe('Graph-Ansicht', () => {
  afterEach(() => document.body.replaceChildren());

  it('öffnet über Befehl und Ribbon einen Tab mit dem ganzen Vault', async () => {
    const { session, shell } = await setup({
      'a.md': '[[b]] [[fehlt]]',
      'b.md': '[[a]]',
      'allein.md': '',
    });
    const ribbon = shell.ribbonEl.querySelector('[aria-label="Graph öffnen"]');
    expect(ribbon).not.toBeNull();

    expect(session.workbench()!.commands.execute(OPEN_GRAPH_COMMAND)).toBe(true);
    await vi.waitFor(() =>
      expect(session.workspace()!.getLeavesOfType(GRAPH_VIEW_TYPE)).toHaveLength(1),
    );
    const leaf = session.workspace()!.getLeavesOfType(GRAPH_VIEW_TYPE)[0]!;
    document.body.append(leaf.containerEl);
    await vi.waitFor(() =>
      expect(leaf.containerEl.querySelector('.graph-status')?.textContent).toContain(
        '4 Knoten · 3 Verbindungen',
      ),
    );

    // Ein zweiter Aufruf zeigt denselben Tab statt eines neuen.
    session.workbench()!.commands.execute(OPEN_GRAPH_COMMAND);
    await session.workspace()!.whenIdle();
    expect(session.workspace()!.getLeavesOfType(GRAPH_VIEW_TYPE)).toHaveLength(1);
    await session.close();
  });

  it('speichert Änderungen der Steuerung in graph.json unter .mycel', async () => {
    const { session, adapter } = await setup({ 'a.md': '[[fehlt]]' });
    session.workbench()!.commands.execute(OPEN_GRAPH_COMMAND);
    await vi.waitFor(() =>
      expect(
        session
          .workspace()!
          .getLeavesOfType(GRAPH_VIEW_TYPE)[0]
          ?.containerEl.querySelector('.graph-toolbar'),
      ).toBeTruthy(),
    );
    const el = session.workspace()!.getLeavesOfType(GRAPH_VIEW_TYPE)[0]!.containerEl;
    document.body.append(el);

    el.querySelector<HTMLButtonElement>('[aria-label="Steuerung"]')!.click();
    await vi.waitFor(() => expect(el.querySelector('.graph-controls')).not.toBeNull());
    const toggle = [...el.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find(
      (button) => button.getAttribute('aria-label') === 'Nur vorhandene Notizen',
    )!;
    toggle.click();
    await vi.waitFor(() =>
      expect(el.querySelector('.graph-status')?.textContent).toContain('1 Knoten'),
    );
    await vi.waitFor(async () =>
      expect(JSON.parse(await adapter.read('.mycel/graph.json'))).toEqual({ hideUnresolved: true }),
    );
    await session.close();
  });

  it('filtert über die Suche und zeigt Fehler der Abfrage im Klartext', async () => {
    const { session } = await setup({ 'a.md': '[[b]] Apfel', 'b.md': 'Birne', 'c.md': '[[a]]' });
    session.workbench()!.commands.execute(OPEN_GRAPH_COMMAND);
    await vi.waitFor(() =>
      expect(
        session
          .workspace()!
          .getLeavesOfType(GRAPH_VIEW_TYPE)[0]
          ?.containerEl.querySelector('.graph-toolbar'),
      ).toBeTruthy(),
    );
    const el = session.workspace()!.getLeavesOfType(GRAPH_VIEW_TYPE)[0]!.containerEl;
    document.body.append(el);
    el.querySelector<HTMLButtonElement>('[aria-label="Steuerung"]')!.click();
    await vi.waitFor(() => expect(el.querySelector('.graph-controls input')).not.toBeNull());
    const input = el.querySelector<HTMLInputElement>('.graph-controls input[type="search"]')!;

    input.value = 'apfel OR birne';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() =>
      expect(el.querySelector('.graph-status')?.textContent).toContain('2 Knoten · 1 Verbindung'),
    );

    // Passt nichts, staunt Myko im großen Graphen.
    input.value = 'kirsche';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() =>
      expect(el.querySelector('.graph-empty-state')?.textContent).toContain(
        'Keine Notiz passt zum Filter.',
      ),
    );
    expect(el.querySelector('.graph-empty-state .mycel-mascot')?.getAttribute('data-pose')).toBe(
      'staunt',
    );

    input.value = '/[a/';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(el.querySelector('.graph-control-error')).not.toBeNull());
    await session.close();
  });

  it('zeigt den lokalen Graph der aktiven Notiz in der rechten Seitenleiste', async () => {
    const { session } = await setup({ 'a.md': '[[b]]', 'b.md': '[[c]]', 'c.md': '' });
    const workspace = session.workspace()!;
    const local = workspace.getLeavesOfType(LOCAL_GRAPH_VIEW_TYPE)[0]!;
    document.body.append(local.containerEl);
    await vi.waitFor(() =>
      expect(local.containerEl.querySelector('.graph-empty-state')?.textContent).toContain(
        'Öffne eine Notiz',
      ),
    );
    // In der Seitenleiste bleibt Myko weg.
    expect(local.containerEl.querySelector('.graph-empty-state .mycel-mascot')).toBeNull();

    await workspace.openFile('b.md');
    await vi.waitFor(() =>
      expect(local.containerEl.querySelector('.graph-status')?.textContent).toContain(
        '3 Knoten · 2 Verbindungen',
      ),
    );
    await local.view!.setState({ options: { localJumps: 1, localBacklinks: false } });
    await vi.waitFor(() =>
      expect(local.containerEl.querySelector('.graph-status')?.textContent).toContain('2 Knoten'),
    );
    expect(local.view!.getState()).toMatchObject({ options: { localBacklinks: false } });
    await session.close();
  });
});
