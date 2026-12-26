// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HoverLinks } from '../hover/hover-links';
import { IconRegistry } from '../icons/icon-registry';
import { MarkdownRenderService } from './markdown-render-service';
import { PostProcessorRegistry, type RenderChild } from './post-processors';

const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24"/></svg>';

async function setup(files: Record<string, string>, hoverLinks?: HoverLinks) {
  const vault = new Vault(new MemoryVaultAdapter(files));
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const postProcessors = new PostProcessorRegistry();
  const released: string[] = [];
  const service = new MarkdownRenderService({
    vault,
    metadataCache,
    postProcessors,
    ...(hoverLinks ? { hoverLinks } : {}),
    icons: new IconRegistry([
      ['pencil', ICON],
      ['triangle-alert', ICON],
      ['chevron-down', ICON],
    ]),
    resourceUrl: async (file) => ({
      url: `test://${file.path}`,
      release: () => released.push(file.path),
    }),
  });
  const children: RenderChild[] = [];
  const owner = { addChild: (child: RenderChild) => (children.push(child), child.load()) };

  async function render(markdown: string, sourcePath = 'Quelle.md'): Promise<HTMLElement> {
    const el = document.createElement('div');
    document.body.append(el);
    await service.render(markdown, el, sourcePath, owner);
    return el;
  }

  return { vault, metadataCache, postProcessors, service, children, released, render };
}

afterEach(() => document.body.replaceChildren());

describe('MarkdownRenderService', () => {
  it('markiert Links ohne Ziel', async () => {
    const { render } = await setup({ 'Quelle.md': '', 'Da.md': '' });
    const el = await render('[[Da]] [[Fehlt]] [[#Abschnitt]] [md](Da.md)');
    const links = [...el.querySelectorAll('a.internal-link')];
    expect(links.map((link) => link.classList.contains('is-unresolved'))).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  it('bettet Notizen ohne Frontmatter und Abschnitte daraus ein', async () => {
    const { render } = await setup({
      'Quelle.md': '',
      'Ziel.md': '---\ntitel: x\n---\n# Eins\nerster\n# Zwei\nzweiter',
    });
    const el = await render('![[Ziel]]\n\n![[Ziel#Zwei]]');
    const [whole, part] = el.querySelectorAll<HTMLElement>('.internal-embed');
    expect(whole?.classList).toContain('markdown-embed');
    expect(whole?.querySelector('.markdown-embed-content .markdown-preview-view')).not.toBeNull();
    expect(whole?.textContent).toContain('erster');
    expect(whole?.textContent).not.toContain('titel');
    expect(part?.textContent).toContain('zweiter');
    expect(part?.textContent).not.toContain('erster');
  });

  it('meldet fehlende Ziele und Abschnitte', async () => {
    const { render } = await setup({ 'Quelle.md': '', 'Ziel.md': '# Eins' });
    const el = await render('![[Fehlt]]\n\n![[Ziel#Nirgends]]');
    const [missing, section] = el.querySelectorAll<HTMLElement>('.internal-embed');
    expect(missing?.classList).toContain('mod-empty');
    expect(missing?.textContent).toContain('Fehlt');
    expect(section?.classList).toContain('mod-empty');
  });

  it('bricht Einbettungen im Kreis ab', async () => {
    const { render } = await setup({
      'A.md': 'A bettet ![[B]] ein',
      'B.md': 'B bettet ![[A]] ein',
    });
    const el = await render('![[A]]', 'A.md');
    expect(el.querySelectorAll('.markdown-embed').length).toBeLessThan(4);
    expect(el.querySelector('.markdown-embed.mod-empty')).not.toBeNull();
  });

  it('liest Bilder selbst, wenn es für sie keine Ressourcen-URL gibt', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ersatz');
    const { vault, metadataCache, postProcessors } = await setup({
      'Quelle.md': '',
      'Bild.png': '',
    });
    const service = new MarkdownRenderService({
      vault,
      metadataCache,
      postProcessors,
      resourceUrl: async () => null,
    });
    const el = document.createElement('div');
    await service.render('![[Bild.png]]', el, 'Quelle.md', { addChild: () => {} });
    expect(el.querySelector('img')?.getAttribute('src')).toBe('blob:ersatz');
    create.mockRestore();
  });

  it('zeigt Bilder über die Ressourcen-URL und gibt sie beim Entladen frei', async () => {
    const { render, children, released } = await setup({ 'Quelle.md': '', 'Bild.png': '' });
    const el = await render('![[Bild.png|120]]');
    const img = el.querySelector<HTMLImageElement>('.image-embed img');
    expect(img?.getAttribute('src')).toBe('test://Bild.png');
    expect(img?.getAttribute('width')).toBe('120');
    for (const child of children) child.unload();
    expect(released).toEqual(['Bild.png']);
  });

  it('setzt Icons in Callouts und klappt sie per Klick', async () => {
    const { render } = await setup({ 'Quelle.md': '' });
    const el = await render('> [!warning]- Achtung\n> Inhalt');
    const callout = el.querySelector<HTMLElement>('.callout');
    expect(callout?.querySelector('.callout-icon svg')).not.toBeNull();
    expect(callout?.querySelector('.callout-fold svg')).not.toBeNull();
    callout?.querySelector<HTMLElement>('.callout-title-inner')?.click();
    expect(callout?.classList.contains('is-collapsed')).toBe(false);
  });

  it('öffnet Links per Klick, mit Strg im neuen Tab', async () => {
    const { render, service } = await setup({ 'Quelle.md': '', 'Da.md': '' });
    const opener = vi.fn();
    service.linkOpener = opener;
    const el = await render('[[Da#Abschnitt|Text]]');
    const link = el.querySelector<HTMLElement>('a.internal-link');
    link?.click();
    link?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(opener.mock.calls).toEqual([
      ['Da#Abschnitt', 'Quelle.md', false],
      ['Da#Abschnitt', 'Quelle.md', 'tab'],
    ]);
  });

  it('reicht Klicks auf Tags an den Tag-Öffner weiter', async () => {
    const { render, service } = await setup({ 'Quelle.md': '' });
    const opener = vi.fn();
    service.tagOpener = opener;
    const el = await render('Text #projekt/unter');
    el.querySelector<HTMLElement>('a.tag')?.click();
    expect(opener.mock.calls[0]?.[0]).toBe('#projekt/unter');
  });

  it('meldet Hover über internen Links mit Quelle und Pfad', async () => {
    const hoverLinks = new HoverLinks();
    const { render } = await setup({ 'Quelle.md': '', 'Da.md': '' }, hoverLinks);
    const seen: unknown[] = [];
    hoverLinks.on((event) => seen.push([event.source, event.linktext, event.sourcePath]));
    const el = await render('[[Da]]');
    el.querySelector('a.internal-link')?.dispatchEvent(
      new MouseEvent('mouseover', { bubbles: true }),
    );
    expect(seen).toEqual([['preview', 'Da', 'Quelle.md']]);
  });

  it('lässt Post-Processor mit Kontext und Abschnittszeilen laufen', async () => {
    const { render, postProcessors } = await setup({
      'Quelle.md': '---\nart: test\n---\nText',
    });
    const seen: unknown[] = [];
    postProcessors.register((el, context) => {
      seen.push({
        tag: el.firstElementChild?.tagName,
        sourcePath: context.sourcePath,
        frontmatter: context.frontmatter,
        info: context.getSectionInfo(el),
      });
    });
    await render('# Titel\n\nAbsatz');
    expect(seen).toEqual([
      {
        tag: 'H1',
        sourcePath: 'Quelle.md',
        frontmatter: { art: 'test' },
        info: { text: '# Titel\n\nAbsatz', lineStart: 0, lineEnd: 0 },
      },
      {
        tag: 'P',
        sourcePath: 'Quelle.md',
        frontmatter: { art: 'test' },
        info: { text: '# Titel\n\nAbsatz', lineStart: 2, lineEnd: 2 },
      },
    ]);
  });

  it('nennt Post-Processorn das Element um alle Abschnitte', async () => {
    const { postProcessors, render } = await setup({ 'Quelle.md': '', 'Ziel.md': 'innen' });
    const seen = new Map<string, HTMLElement>();
    postProcessors.register((_section, ctx) => void seen.set(ctx.sourcePath, ctx.containerEl));
    const el = await render('![[Ziel]]');
    expect(seen.get('Quelle.md')).toBe(el);
    expect(seen.get('Ziel.md')).toBe(el.querySelector('.markdown-embed .markdown-preview-view'));
  });

  it('meldet Fehler eines Post-Processors, ohne die übrigen aufzuhalten', async () => {
    const errors: unknown[] = [];
    const { vault, metadataCache, postProcessors } = await setup({ 'Quelle.md': '' });
    const service = new MarkdownRenderService({
      vault,
      metadataCache,
      postProcessors,
      onError: (error) => errors.push(error),
    });
    postProcessors.register(() => {
      throw new Error('kaputt');
    });
    const after = vi.fn();
    postProcessors.register(after);
    await service.render('Text', document.createElement('div'), 'Quelle.md', {
      addChild: () => undefined,
    });
    expect(errors).toHaveLength(1);
    expect(after).toHaveBeenCalledOnce();
  });
});
