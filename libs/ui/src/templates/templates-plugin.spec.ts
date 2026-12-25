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
import { loadLanguage, PROFILE_TEMPLATES, useProfile, type Profile } from '@mycel/i18n';
import moment from 'moment';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INSERT_DATE_COMMAND,
  INSERT_TEMPLATE_COMMAND,
  NEW_FROM_TEMPLATE_COMMAND,
  templatesPlugin,
} from './templates-plugin';
import {
  copyTemplates,
  insertTemplateText,
  minutesText,
  rankTemplates,
  templateChoices,
} from './template-picker';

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

const items = () => [...document.querySelectorAll<HTMLElement>('.prompt .suggestion-item')];
const offered = () => items().map((el) => el.querySelector('.suggestion-title')?.textContent);
const pick = (name: string) =>
  items()
    .find((el) => el.querySelector('.suggestion-title')?.textContent === name)!
    .click();
async function answer(name?: string): Promise<string> {
  const input = await vi.waitFor(() => {
    const found = document.querySelector<HTMLInputElement>('.mycel-text-dialog input');
    expect(found).not.toBeNull();
    return found!;
  });
  const before = input.value;
  if (name !== undefined) input.value = name;
  input.form!.dispatchEvent(new Event('submit', { cancelable: true }));
  return before;
}

describe('rankTemplates', () => {
  it('names templates relative to the folder and ranks them fuzzily', async () => {
    const { vault, disposables } = await setup({
      'Vorlagen/Besprechung.md': '',
      'Vorlagen/Projekt/Start.md': '',
    });
    const choices = await templateChoices(
      vault,
      templatesSettingsFromJson({ folder: 'Vorlagen' }),
      true,
    );
    const names = (query: string) => rankTemplates(choices, query).map(({ choice }) => choice.name);
    expect(names('')).toEqual(['Besprechung', 'Projekt/Start']);
    expect(names('start')).toEqual(['Projekt/Start']);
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
    expect(insertTemplateText(view, await vault.read(file), settings)).toBe(true);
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
    await vi.waitFor(() => expect(offered()).toEqual(['Gruß']));
    pick('Gruß');
    await vi.waitFor(() => expect(view.getViewData()).toBe('Hallo Notiz'));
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

describe('Vorlagen im Profil „Arbeit“', () => {
  beforeEach(() => useProfile(PROFILE_TEMPLATES.work));
  afterEach(() => loadLanguage('de'));

  const INCLUDED = ['Protokoll', 'Projekt', 'Entscheidung', 'Anleitung', 'Einarbeitung'];

  it('bringt Vorlagen mit; im Studium gibt es ohne eigenen Ordner keine', async () => {
    const { workbench, disposables } = await setup({ 'Notiz.md': '' });
    const { isEnabled } = workbench.commands.get(NEW_FROM_TEMPLATE_COMMAND)!;
    expect(isEnabled?.()).toBe(true);
    await useProfile(PROFILE_TEMPLATES.study);
    expect(isEnabled?.()).toBe(false);
    disposables.dispose();
  });

  it('legt eine Notiz mit Namen und eingesetztem Datum an', async () => {
    const { workbench, vault, workspace, disposables } = await setup({ 'Notiz.md': '' });
    workbench.commands.execute(NEW_FROM_TEMPLATE_COMMAND);
    await vi.waitFor(() => expect(offered()).toEqual(INCLUDED));
    pick('Entscheidung');
    expect(await answer('Neues: Kassensystem')).toBe('');
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('Neues Kassensystem.md'));
    const text = await vault.read(vault.getFile('Neues Kassensystem.md')!);
    expect(text).toContain(`datum: ${moment().format('YYYY-MM-DD')}\n`);
    expect(text).toContain('# Neues Kassensystem\n');
    disposables.dispose();
  });

  it('nimmt keinen Namen, den Windows nicht anlegen kann', async () => {
    const { workbench, workspace, disposables } = await setup({ 'Notiz.md': '' });
    workbench.commands.execute(NEW_FROM_TEMPLATE_COMMAND);
    await vi.waitFor(() => expect(offered()).toEqual(INCLUDED));
    pick('Entscheidung');
    await answer('CON');
    const problem = document.querySelector('.mycel-text-dialog-problem');
    expect(problem?.textContent).toContain('„CON“ ist unter Windows');
    expect(document.querySelector('.mycel-text-dialog input')?.getAttribute('aria-invalid')).toBe(
      'true',
    );
    await answer('Konzept');
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('Konzept.md'));
    disposables.dispose();
  });

  it('legt für ein Projekt einen Ordner mit Terminen in „Projekte“ an', async () => {
    const { workbench, vault, workspace, disposables } = await setup({
      'Projekte/Umzug/Plan.md': '',
    });
    workbench.commands.execute(NEW_FROM_TEMPLATE_COMMAND);
    await vi.waitFor(() => expect(offered()).toContain('Projekt'));
    pick('Projekt');
    await answer('Umzug');
    // Den Ordner „Umzug“ gibt es schon.
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('Projekte/Umzug 1/Umzug 1.md'));
    const sessions = await vault.read(vault.getFile('Projekte/Umzug 1/Termine.md')!);
    expect(sessions).toMatch(/^---\nfrist:\n---\n/);
    disposables.dispose();
  });

  it('legt Protokolle in den Ordner dafür und schlägt das Datum vor', async () => {
    const { workbench, workspace, disposables } = await setup({
      'Kunde/Plan.md': '',
      'Kunde/Protokolle/Alt.md': '',
    });
    await workspace.openFile('Kunde/Plan.md');
    workbench.commands.execute(NEW_FROM_TEMPLATE_COMMAND);
    await vi.waitFor(() => expect(offered()).toContain('Protokoll'));
    pick('Protokoll');
    const name = `Protokoll ${moment().format('DD.MM.YYYY')}`;
    expect(await answer()).toBe(name);
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe(`Kunde/Protokolle/${name}.md`));
    disposables.dispose();
  });

  it('kopiert die Vorlagen, und die Kopien gehen dann vor', async () => {
    const { workbench, vault, workspace, disposables } = await setup({
      'Vorlagen/Protokoll.md': 'Runde am {{date:DD.MM.}}: {{title}}',
    });
    const host = { workbench, vault };
    expect(await minutesText(host, 'P', '2026-12-24')).toContain('datum: 2026-12-24\n');
    await copyTemplates(host, workspace);
    const settings = templatesSettingsFromJson(workbench.config.pluginOptions('templates'));
    expect(settings.folder).toBe('Vorlagen');
    expect(
      vault
        .markdownFiles()
        .map(({ name }) => name.slice(0, -3))
        .sort(),
    ).toEqual([...INCLUDED].sort());
    expect(await minutesText(host, 'P', '2026-12-24')).toBe('Runde am 24.12.: P');
    const choices = await templateChoices(vault, settings, false);
    expect(choices.map(({ id }) => id).sort()).toEqual([
      'decision',
      'guide',
      'minutes',
      'onboarding',
      'project',
    ]);
    await useProfile(PROFILE_TEMPLATES.study);
    expect(await minutesText(host, 'P', null)).toBe('');
    disposables.dispose();
  });
});

describe('Vorlagen mit eigenen Begriffen', () => {
  const former: Profile = {
    ...PROFILE_TEMPLATES.work,
    id: 'baustellen',
    terms: {
      area: ['Baustelle', 'Baustellen'],
      deadline: ['Abnahme', 'Abnahmen'],
      notes: 'Bericht',
    },
  };
  const current: Profile = { ...former, terms: { ...former.terms, notes: 'Vermerk' } };
  afterEach(() => loadLanguage('de'));

  it('heißen wie im Profil und legen eine Baustelle in „Baustellen“ an', async () => {
    await useProfile(former);
    const { workbench, vault, workspace, disposables } = await setup({
      'Baustellen/Umbau/Plan.md': '',
    });
    workbench.commands.execute(NEW_FROM_TEMPLATE_COMMAND);
    await vi.waitFor(() =>
      expect(offered()).toEqual([
        'Bericht',
        'Baustelle',
        'Entscheidung',
        'Anleitung',
        'Einarbeitung',
      ]),
    );
    pick('Baustelle');
    await answer('Rathaus');
    await vi.waitFor(() => expect(workspace.getActiveFile()).toBe('Baustellen/Rathaus/Rathaus.md'));
    const read = (name: string) => vault.read(vault.getFile(`Baustellen/Rathaus/${name}.md`)!);
    expect(await read('Termine')).toMatch(/^---\nabnahme:\n---\n/);
    expect(await read('Rathaus')).not.toContain('Projekt');
    disposables.dispose();
  });

  it('erkennen Kopien mit früheren Namen, und der heutige geht vor', async () => {
    await useProfile(current, [former]);
    const { workbench, vault, workspace, disposables } = await setup({
      '.mycel/templates.json': JSON.stringify({ folder: 'Vorlagen' }),
      'Vorlagen/Bericht.md': 'Alt: {{title}}',
      'Vorlagen/Projekt.md': '',
    });
    const host = { workbench, vault };
    const settings = templatesSettingsFromJson({ folder: 'Vorlagen' });
    const choices = await templateChoices(vault, settings, false);
    expect(choices.map(({ id, name }) => [id, name])).toEqual([
      ['minutes', 'Bericht'],
      ['project', 'Projekt'],
      ['decision', 'Entscheidung'],
      ['guide', 'Anleitung'],
      ['onboarding', 'Einarbeitung'],
    ]);
    expect(await minutesText(host, 'P', null)).toBe('Alt: P');
    await copyTemplates(host, workspace);
    expect(vault.getFile('Vorlagen/Vermerk.md')).toBeNull();
    expect(vault.getFile('Vorlagen/Baustelle.md')).toBeNull();
    expect(vault.getFile('Vorlagen/Anleitung.md')).not.toBeNull();
    await vault.create('Vorlagen/Vermerk.md', 'Neu: {{title}}');
    expect(await minutesText(host, 'P', null)).toBe('Neu: P');
    disposables.dispose();
  });
});
