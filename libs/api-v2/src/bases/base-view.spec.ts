// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, WorkspaceLayout } from '@mycel/core';
import { extractMetadata, parseYaml } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkdownRenderService } from '../markdown/markdown-render-service';
import { PostProcessorRegistry } from '../markdown/post-processors';
import { ViewRegistry } from '../views/view-registry';
import { Workspace } from '../workspace/workspace';
import { createBaseCodeBlock, createBaseEmbed } from './base-embed';
import { createBaseFile } from './base-files';
import { BASE_EXTENSION, BASES_VIEW_TYPE, BaseFileView } from './base-view';
import { createBasesEnvironment } from './bases-environment';

const BASE = `# Meine Bücher
filters: file.inFolder("Bücher")
formulas:
  doppelt: price * 2
views:
  - type: table
    name: Alle
    order:
      - file.name
      - price
      - formula.doppelt
      - author
      - web
    summaries:
      price: Sum
  - type: table
    name: Nach Stand
    groupBy: status
`;

const FILES = {
  'Bücher.base': BASE,
  'Bücher/Dune.md':
    '---\nprice: 30\nstatus: gelesen\nauthor: "[[Herbert]]"\nweb: javascript://%0aalert(1)\n---\n',
  'Bücher/Emma.md': '---\nprice: 10\nstatus: offen\nweb: https://example.org\n---\n#klassiker',
  'Herbert.md': '',
  'Notiz.md': '![[Bücher.base#Nach Stand]]',
};

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

async function setup(files: Record<string, string> = FILES) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const renderer = new MarkdownRenderService({
    vault,
    metadataCache,
    postProcessors: new PostProcessorRegistry(),
  });
  const opened: string[] = [];
  renderer.linkOpener = (linktext) => opened.push(linktext);
  const env = createBasesEnvironment({ vault, metadataCache });
  const views = new ViewRegistry();
  views.register(BASES_VIEW_TYPE, (leaf) => new BaseFileView(leaf, { renderer, env }));
  views.registerExtensions([BASE_EXTENSION], BASES_VIEW_TYPE);
  const workspace = new Workspace({ document, layout: WorkspaceLayout.create(), views });
  document.body.append(workspace.getLeaf().containerEl);

  async function open(path: string) {
    const leaf = await workspace.openFile(path);
    document.body.append(leaf.containerEl);
    const view = leaf.view;
    if (!(view instanceof BaseFileView)) throw new Error('Keine Base');
    await vi.waitFor(() =>
      expect(view.viewer?.lastResult ?? view.contentEl.textContent).toBeTruthy(),
    );
    return { leaf, view, root: view.contentEl };
  }

  const read = (path: string) => vault.read(vault.getFile(path)!);
  return { vault, metadataCache, renderer, env, workspace, opened, open, read };
}

const column = (root: Element, property: string) =>
  [...root.querySelectorAll(`tbody td[data-property="${property}"]`)].map((cell) =>
    cell.textContent!.trim(),
  );

const click = (root: Element, selector: string) => {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`„${selector}“ fehlt`);
  el.click();
};

const sortButton = (property: string) => `th[data-property="${property}"] button`;

describe('BaseFileView', () => {
  it('zeigt Ansichten, Spalten, Formeln, Summen und die Trefferzahl', async () => {
    const { open } = await setup();
    const { root } = await open('Bücher.base');

    expect([...root.querySelectorAll('.bases-view-tab')].map((tab) => tab.textContent)).toEqual([
      'Alle',
      'Nach Stand',
    ]);
    expect(column(root, 'file.name')).toEqual(['Dune', 'Emma']);
    expect(column(root, 'formula.doppelt')).toEqual(['60', '20']);
    expect(root.querySelector('tfoot')!.textContent).toContain('Summe40');
    expect(root.querySelector('.bases-result-count')!.textContent).toBe('2 Dateien');
  });

  it('bewahrt eine fremde Fassung, wenn im Quelltext Ungespeichertes steht', async () => {
    const { vault, open, read } = await setup();
    const { view, root } = await open('Bücher.base');
    view.viewer!.toggleSource();
    const source = root.querySelector('textarea')!;
    source.value = `${BASE}# eigen\n`;
    source.dispatchEvent(new Event('input'));
    await vault.modify(vault.getFile('Bücher.base')!, `# fremd\n${BASE}`);
    await view.viewer!.flush();

    expect(await read('Bücher.base')).toBe(`${BASE}# eigen\n`);
    const copies = vault.files().filter((file) => file.name.includes('Konflikt'));
    expect(copies).toHaveLength(1);
    expect(await vault.read(copies[0]!)).toBe(`# fremd\n${BASE}`);
  });

  it('macht nur sichere Adressen zu Verweisen und öffnet Notizen', async () => {
    const { open, opened } = await setup();
    const { root } = await open('Bücher.base');

    const external = [...root.querySelectorAll('a.external-link')].map((a) => a.textContent);
    expect(external).toEqual(['https://example.org']);
    expect(column(root, 'note.web')[0]).toBe('javascript://%0aalert(1)');
    click(root, 'td[data-property="note.author"] a.internal-link');
    click(root, 'td[data-property="file.name"] a.internal-link');
    expect(opened).toEqual(['Herbert.md', 'Bücher/Dune.md']);
  });

  it('setzt nie ein Schema als Ziel eines Verweises auf eine Datei', async () => {
    const { open } = await setup({
      'Link.base': 'formulas:\n  x: link("javascript:alert(1)")\nviews:\n  - order: [formula.x]\n',
    });
    const { root } = await open('Link.base');
    const link = root.querySelector('td a.internal-link')!;
    expect(link.getAttribute('href')).toBe('#');
    expect(link.getAttribute('data-href')).toBe('javascript:alert(1)');
  });

  it('sortiert über die Überschrift und schreibt nur die Sortierung in die Datei', async () => {
    const { open, read } = await setup();
    const { root } = await open('Bücher.base');

    click(root, sortButton('note.price'));
    expect(column(root, 'file.name')).toEqual(['Emma', 'Dune']);
    expect(root.querySelector('th[data-property="note.price"]')!.getAttribute('aria-sort')).toBe(
      'ascending',
    );
    click(root, sortButton('note.price'));
    expect(column(root, 'file.name')).toEqual(['Dune', 'Emma']);
    await vi.waitFor(async () => expect(await read('Bücher.base')).toContain('direction: DESC'));
    expect(await read('Bücher.base')).toContain('# Meine Bücher');

    click(root, sortButton('note.price'));
    await vi.waitFor(async () => expect(await read('Bücher.base')).not.toContain('sort:'));
    expect(parseYaml(await read('Bücher.base'))).toEqual(parseYaml(BASE));
  });

  it('wechselt die Ansicht, gruppiert und klappt Gruppen zu', async () => {
    const { open } = await setup();
    const { root, view } = await open('Bücher.base');

    click(root, '.bases-view-tab[data-view="Nach Stand"]');
    const groups = () =>
      [...root.querySelectorAll('.bases-group-name')].map((name) => name.textContent);
    expect(groups()).toEqual(['status: gelesen', 'status: offen']);
    expect(view.getState()).toEqual({ file: 'Bücher.base', view: 'Nach Stand' });

    click(root, '.bases-group-toggle');
    expect(column(root, 'file.name')).toEqual(['Emma']);
    expect(root.querySelector('.bases-group-toggle')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('zeigt eine fremde Ansichtsart als Tabelle mit Namen und ohne unbekannte Dateifelder', async () => {
    const { open } = await setup({
      ...FILES,
      'Aufgaben.base':
        'filters: file.inFolder("Bücher")\nviews:\n  - type: tasknotesTaskList\n    name: Liste\n    order: [price, file.tasks]\n',
    });
    const { root } = await open('Aufgaben.base');

    expect(root.textContent).toContain('tasknotesTaskList');
    expect(column(root, 'file.name')).toEqual(['Dune', 'Emma']);
    expect(column(root, 'note.price')).toEqual(['30', '10']);
    expect(root.querySelector('[data-property="file.tasks"]')).toBeNull();
  });

  it('durchsucht die Ergebnisse', async () => {
    const { open } = await setup();
    const { root } = await open('Bücher.base');
    const search = root.querySelector<HTMLInputElement>('.bases-search')!;

    search.value = 'emm';
    search.dispatchEvent(new Event('input'));
    expect(column(root, 'file.name')).toEqual(['Emma']);
    expect(root.querySelector('.bases-result-count')!.textContent).toBe('1 von 2 Dateien');
    search.value = 'nichts davon';
    search.dispatchEvent(new Event('input'));
    expect(root.querySelector('.bases-empty')!.textContent).toBe('Kein Ergebnis passt zur Suche.');
  });

  it('folgt Änderungen an Notizen', async () => {
    const { open, vault } = await setup();
    const { root } = await open('Bücher.base');

    await vault.create('Bücher/Faust.md', '---\nprice: 5\n---\n');
    await vi.waitFor(() => expect(column(root, 'file.name')).toEqual(['Dune', 'Emma', 'Faust']));
  });

  it('bearbeitet den Quelltext, meldet Fehler und speichert beim Schließen', async () => {
    const { open, read } = await setup();
    const { root, view, leaf } = await open('Bücher.base');
    view.viewer!.toggleSource();
    const source = root.querySelector<HTMLTextAreaElement>('.bases-source')!;
    expect(source.value).toBe(BASE);

    source.value = 'filters: price >';
    source.dispatchEvent(new Event('input'));
    await vi.waitFor(() =>
      expect(root.querySelector('.bases-message.mod-error')!.textContent).toContain('price >'),
    );

    source.value = 'filters: price > 20';
    source.dispatchEvent(new Event('input'));
    leaf.detach();
    await vi.waitFor(async () => expect(await read('Bücher.base')).toBe('filters: price > 20'));
  });

  it('lässt eine unlesbare Datei unverändert', async () => {
    const broken = 'views: [';
    const { open, read } = await setup({ 'Kaputt.base': broken });
    const { root, leaf } = await open('Kaputt.base');

    expect(root.querySelector('[role="alert"]')!.textContent).toContain('bleibt unverändert');
    leaf.detach();
    expect(await read('Kaputt.base')).toBe(broken);
  });

  it('schreibt beim Sortieren einer Base ohne Ansichten eine Tabelle hinein', async () => {
    const { open, read } = await setup({ 'Leer.base': '', 'a.md': '' });
    const { root } = await open('Leer.base');

    click(root, sortButton('file.name'));
    await vi.waitFor(async () =>
      expect(parseYaml(await read('Leer.base'))).toEqual({
        views: [
          {
            type: 'table',
            name: 'Tabelle',
            order: ['file.name'],
            sort: [{ property: 'file.name', direction: 'ASC' }],
          },
        ],
      }),
    );
  });

  it('legt neue Bases mit freiem Namen an, die sich öffnen lassen', async () => {
    const { vault, open } = await setup({ 'Unbenannt.base': '', 'a.md': '' });
    const file = await createBaseFile(vault);
    expect(file.path).toBe('Unbenannt 1.base');
    const { root } = await open(file.path);
    expect(column(root, 'file.name')).toEqual(['a']);
    expect(root.querySelector('.bases-message')).toBeNull();
  });
});

describe('Bases in Notizen', () => {
  it('bettet die genannte Ansicht ein und ändert beim Sortieren nichts an der Datei', async () => {
    const { renderer, env, read } = await setup();
    renderer.registerFileEmbed('base', (embed, file, subpath, context) =>
      createBaseEmbed(embed, file, subpath, context, { renderer, env }),
    );
    const el = document.body.appendChild(document.createElement('div'));
    const children: { unload(): void }[] = [];
    await renderer.render('![[Bücher.base#Nach Stand]]', el, 'Notiz.md', {
      addChild: (child) => children.push(child),
    });

    expect(el.querySelector('.bases-view-tab[aria-pressed="true"]')!.textContent).toBe(
      'Nach Stand',
    );
    expect(el.querySelector('.bases-source')).toBeNull();
    click(el, sortButton('file.name'));
    click(el, sortButton('file.name'));
    expect(column(el, 'file.name')).toEqual(['Dune', 'Emma']);
    expect(await read('Bücher.base')).toBe(BASE);

    for (const child of children) child.unload();
    expect(el.querySelector('.bases-container')).toBeNull();
  });

  it('zeigt einen Codeblock `base` und kennt darin `this`', async () => {
    const { renderer, env } = await setup();
    renderer.postProcessors.registerCodeBlock('base', (source, el, context) =>
      createBaseCodeBlock(source, el, context, { renderer, env }),
    );
    const el = document.body.appendChild(document.createElement('div'));
    await renderer.render('```base\nfilters: file.hasLink(this.file)\n```', el, 'Herbert.md', {
      addChild: () => {},
    });
    expect(column(el, 'file.name')).toEqual(['Dune']);
  });
});
