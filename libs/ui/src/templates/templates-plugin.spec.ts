import type { EnvironmentInjector } from '@angular/core';
import {
  DisposableGroup,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  MemoryVaultAdapter,
  MetadataCache,
  templatesSettingsFromJson,
  Vault,
  VaultConfig,
  Workbench,
  Workspace,
} from '@mycel/api-v2';
import { WorkspaceLayout } from '@mycel/core';
import moment from 'moment';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  INSERT_DATE_COMMAND,
  INSERT_TEMPLATE_COMMAND,
  insertTemplateFile,
  rankTemplates,
  templatesPlugin,
} from './templates-plugin';

beforeAll(() => {
  // jsdom misst keinen Text; CodeMirror braucht die Rechtecke beim Scrollen und Fokussieren.
  const empty = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
  Range.prototype.getClientRects ??= empty as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

afterEach(() => document.body.replaceChildren());

async function setup(files: Record<string, string>) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const config = new VaultConfig(adapter);
  await config.load();
  const metadataCache = new MetadataCache(vault, { parser: { parse: async () => ({}) } });
  const workbench = new Workbench({
    document,
    vault: adapter,
    config,
    ribbonEl: document.createElement('div'),
    statusBarEl: document.createElement('div'),
    isMac: false,
  });
  workbench.views.register(MARKDOWN_VIEW_TYPE, (leaf) => new MarkdownView(leaf, vault));
  workbench.views.registerExtensions(['md'], MARKDOWN_VIEW_TYPE);
  const disposables = new DisposableGroup();
  disposables.add(workbench.keymap.attach(document));
  templatesPlugin.load({
    info: { name: 'Test', root: '/test' },
    workbench,
    vault,
    metadataCache,
    search: null,
    injector: {} as EnvironmentInjector,
    disposables,
  });
  const workspace = new Workspace({
    document,
    layout: WorkspaceLayout.create(),
    views: workbench.views,
  });
  document.body.append(workspace.getLeaf().containerEl);
  await templatesPlugin.onLayoutReady?.(workspace);
  const open = async (path: string) => {
    const view = (await workspace.openFile(path)).view;
    if (!(view instanceof MarkdownView)) throw new Error('Keine MarkdownView');
    return view;
  };
  return { vault, workbench, workspace, disposables, open };
}

describe('rankTemplates', () => {
  it('names templates relative to the folder and ranks them fuzzily', async () => {
    const { vault, disposables } = await setup({
      'Vorlagen/Besprechung.md': '',
      'Vorlagen/Projekt/Start.md': '',
    });
    const files = vault.markdownFiles();
    expect(
      rankTemplates(files, 'Vorlagen', '')
        .map((item) => item.name)
        .sort(),
    ).toEqual(['Besprechung', 'Projekt/Start']);
    expect(rankTemplates(files, 'Vorlagen', 'start').map((item) => item.name)).toEqual([
      'Projekt/Start',
    ]);
    disposables.dispose();
  });
});

describe('templatesPlugin', () => {
  it('inserts a template with variables and merged properties at the cursor', async () => {
    const { vault, open, disposables } = await setup({
      'Vorlagen/Plan.md': '---\ntags: [plan]\n---\n## {{title}} am {{date:YYYY}}\n',
      'Projekt.md': '---\ntags: [arbeit]\n---\nText\n',
    });
    const view = await open('Projekt.md');
    const editor = view.editorView;
    editor.dispatch({ selection: { anchor: editor.state.doc.length } });
    const file = vault.getFile('Vorlagen/Plan.md');
    if (!file) throw new Error('Vorlage fehlt');
    const settings = templatesSettingsFromJson({ folder: 'Vorlagen' });
    expect(await insertTemplateFile(vault, view, file, settings)).toBe(true);
    expect(view.getViewData()).toBe(
      `---\ntags:\n  - arbeit\n  - plan\n---\nText\n## Projekt am ${moment().format('YYYY')}\n`,
    );
    disposables.dispose();
  });

  it('opens the template picker from the command and inserts the chosen one', async () => {
    const { workbench, open, disposables } = await setup({
      '.obsidian/templates.json': JSON.stringify({ folder: 'Vorlagen' }),
      'Vorlagen/Gruß.md': 'Hallo {{title}}',
      'Notiz.md': '',
    });
    const view = await open('Notiz.md');
    expect(workbench.commands.execute(INSERT_TEMPLATE_COMMAND)).toBe(true);
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve));
    const items = [...document.querySelectorAll('.prompt .suggestion-item')];
    expect(items.map((el) => el.textContent)).toEqual(['Gruß']);
    (items[0] as HTMLElement).click();
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve));
    expect(view.getViewData()).toBe('Hallo Notiz');
    disposables.dispose();
  });

  it('inserts the current date in the configured format and only while editing', async () => {
    const { workbench, open, disposables } = await setup({
      '.mycel/templates.json': JSON.stringify({ dateFormat: 'DD.MM.YYYY' }),
      'Notiz.md': '',
    });
    expect(workbench.commands.get(INSERT_DATE_COMMAND)?.isEnabled?.()).toBe(false);
    const view = await open('Notiz.md');
    expect(workbench.commands.execute(INSERT_DATE_COMMAND)).toBe(true);
    expect(view.getViewData()).toBe(moment().format('DD.MM.YYYY'));
    disposables.dispose();
  });
});
