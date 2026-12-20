// @vitest-environment jsdom
import { MemoryVaultAdapter, MetadataCache, Vault, VaultConfig } from '@mycel/core';
import { extractMetadata, updateFrontMatter } from '@mycel/markdown';
import { describe, expect, it } from 'vitest';
import { Properties } from './properties';
import { PropertiesEditor, type FrontmatterData, type PropertyLinks } from './properties-editor';

async function setup(
  initial: FrontmatterData,
  files: Record<string, string> = {},
  links: PropertyLinks | null = null,
) {
  const adapter = new MemoryVaultAdapter(files);
  const vault = new Vault(adapter);
  await vault.load();
  const metadataCache = new MetadataCache(vault, {
    parser: { parse: async (text) => extractMetadata(text) },
  });
  await metadataCache.initialize();
  const config = new VaultConfig(adapter);
  await config.load();
  const properties = new Properties({ config, metadataCache });
  let text = updateFrontMatter('Text', (fm) => Object.assign(fm, initial));
  // Wie MarkdownView: Änderung in den Text schreiben, dann die Frontmatter neu zeigen.
  const editor: PropertiesEditor = new PropertiesEditor({
    document,
    properties,
    links,
    onChange: (update) => {
      text = updateFrontMatter(text, update);
      let data: FrontmatterData = {};
      updateFrontMatter(text, (fm) => void (data = { ...fm }));
      editor.setProperties(data);
    },
  });
  document.body.replaceChildren(editor.containerEl);
  editor.setProperties(initial);
  return { editor, properties, config, text: () => text };
}

function row(editor: PropertiesEditor, key: string): HTMLElement {
  const el = editor.containerEl.querySelector<HTMLElement>(
    `.metadata-property[data-property-key="${key}"]`,
  );
  if (!el) throw new Error(`Keine Zeile „${key}“`);
  return el;
}

function valueInput(editor: PropertiesEditor, key: string): HTMLInputElement {
  const input = row(editor, key).querySelector<HTMLInputElement>('.metadata-property-value input');
  if (!input) throw new Error(`Kein Wert für „${key}“`);
  return input;
}

function keyInput(editor: PropertiesEditor, key: string): HTMLInputElement {
  return row(editor, key).querySelector<HTMLInputElement>('.metadata-property-key-input')!;
}

function change(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('change'));
}

describe('PropertiesEditor', () => {
  it('baut die Struktur, die Themes und Plugins erwarten', async () => {
    const { editor } = await setup({ status: 'offen', seiten: 3, fertig: true, tags: ['a', 'b'] });
    const el = editor.containerEl;
    expect(el.classList.contains('metadata-container')).toBe(true);
    expect(el.querySelector('.metadata-properties-title')?.textContent).toBe('Eigenschaften');
    expect(el.querySelectorAll('.metadata-properties > .metadata-property')).toHaveLength(4);
    expect(row(editor, 'seiten').dataset['propertyType']).toBe('number');
    expect(valueInput(editor, 'fertig').type).toBe('checkbox');
    const pills = row(editor, 'tags').querySelectorAll('.multi-select-pill-content');
    expect([...pills].map((pill) => pill.textContent)).toEqual(['a', 'b']);
    expect(el.dataset['propertyCount']).toBe('4');
  });

  it('schreibt bearbeitete Werte in die Frontmatter', async () => {
    const { editor, text } = await setup({ status: 'offen', seiten: 3, fertig: false });

    change(valueInput(editor, 'status'), 'erledigt');
    change(valueInput(editor, 'seiten'), '12');
    const checkbox = valueInput(editor, 'fertig');
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));

    expect(text()).toBe('---\nstatus: erledigt\nseiten: 12\nfertig: true\n---\nText');
  });

  it('benennt an Ort und Stelle um und entfernt Eigenschaften mit leerem Namen', async () => {
    const { editor, text } = await setup({ a: 1, b: 2, c: 3 });

    change(keyInput(editor, 'b'), 'zwei');
    expect(text()).toBe('---\na: 1\nzwei: 2\nc: 3\n---\nText');

    change(keyInput(editor, 'zwei'), 'a');
    expect(text()).toBe('---\na: 1\nzwei: 2\nc: 3\n---\nText');
    expect(keyInput(editor, 'zwei').value).toBe('zwei');

    change(keyInput(editor, 'a'), '');
    expect(text()).toBe('---\nzwei: 2\nc: 3\n---\nText');
  });

  it('fügt Listeneinträge hinzu und entfernt sie', async () => {
    const { editor, text } = await setup({ tags: ['a'] });
    const input = row(editor, 'tags').querySelector<HTMLInputElement>('.multi-select-input')!;
    input.value = '#b, c';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(text()).toBe('---\ntags:\n  - a\n  - b\n  - c\n---\nText');

    row(editor, 'tags')
      .querySelector<HTMLElement>('.multi-select-pill-remove-button')
      ?.dispatchEvent(new MouseEvent('click'));
    expect(text()).toBe('---\ntags:\n  - b\n  - c\n---\nText');
  });

  it('legt eine Eigenschaft über eine neue Zeile an', async () => {
    const { editor, text } = await setup(
      {},
      {
        '.obsidian/types.json': JSON.stringify({ types: { fertig: 'checkbox' } }),
      },
    );
    editor.addProperty();
    const key = editor.containerEl.querySelector<HTMLInputElement>(
      '.metadata-property.is-pending .metadata-property-key-input',
    )!;
    expect(document.activeElement).toBe(key);
    change(key, 'fertig');
    expect(text()).toBe('---\nfertig: false\n---\nText');
    expect(editor.containerEl.querySelector('.is-pending')).toBeNull();
  });

  it('zeigt Werte, die nicht zum Typ passen, als Text', async () => {
    const { editor, config } = await setup({ frist: 'bald' });
    await config.setPropertyType('frist', 'date');
    editor.refresh();
    const value = row(editor, 'frist').querySelector('.metadata-property-value')!;
    expect(value.classList.contains('is-invalid')).toBe(true);
    expect(valueInput(editor, 'frist').value).toBe('bald');
  });

  it('behält den Fokus, wenn dieselben Daten zurückkommen', async () => {
    const { editor } = await setup({ status: 'offen' });
    const input = valueInput(editor, 'status');
    input.focus();
    editor.setProperties({ status: 'offen' });
    expect(document.activeElement).toBe(input);
    editor.setProperties({ status: 'anders' });
    expect(document.activeElement).toBe(valueInput(editor, 'status'));
  });

  describe('Links in Werten', () => {
    function recorder(existing: string[] = []) {
      const opened: string[] = [];
      const links: PropertyLinks = {
        click: (event) => {
          const target = event.target as HTMLElement;
          opened.push(target.closest<HTMLElement>('a.internal-link')!.dataset['href']!);
        },
        resolves: (linktext) => existing.includes(linktext),
      };
      return { links, opened };
    }

    it('zeigt Wiki-Links in Textwerten ohne Klammern und lässt den Quelltext im Feld', async () => {
      const { editor } = await setup({ modul: '[[Betriebliche Informationssysteme]]' });
      const value = row(editor, 'modul').querySelector<HTMLElement>('.metadata-property-value')!;
      expect(value.classList.contains('has-links')).toBe(true);
      const display = value.querySelector<HTMLElement>('.metadata-link-display')!;
      expect(display.textContent).toBe('Betriebliche Informationssysteme');
      const link = display.querySelector<HTMLAnchorElement>('a.internal-link')!;
      expect(link.dataset['href']).toBe('Betriebliche Informationssysteme');
      expect(valueInput(editor, 'modul').value).toBe('[[Betriebliche Informationssysteme]]');
    });

    it('zeigt Alias, Abschnitt und Text um den Link herum', async () => {
      const { editor } = await setup({ quelle: 'siehe [[Notiz#Teil]] und [[Ziel|hier]].' });
      const display = row(editor, 'quelle').querySelector<HTMLElement>('.metadata-link-display')!;
      expect(display.textContent).toBe('siehe Notiz > Teil und hier.');
      const hrefs = [...display.querySelectorAll<HTMLElement>('a.internal-link')].map(
        (link) => link.dataset['href'],
      );
      expect(hrefs).toEqual(['Notiz#Teil', 'Ziel']);
    });

    it('legt ohne Link keine Anzeige über das Feld', async () => {
      const { editor } = await setup({ titel: 'Nur [Text] ohne Link' });
      expect(row(editor, 'titel').querySelector('.metadata-link-display')).toBeNull();
    });

    it('öffnet einen Link per Klick und markiert fehlende Ziele', async () => {
      const { links, opened } = recorder(['Da']);
      const { editor } = await setup({ a: '[[Da]] [[Fehlt]]' }, {}, links);
      const [present, missing] = row(editor, 'a').querySelectorAll<HTMLElement>('a.internal-link');
      expect(present!.classList.contains('is-unresolved')).toBe(false);
      expect(missing!.classList.contains('is-unresolved')).toBe(true);
      const outside: Event[] = [];
      editor.containerEl.addEventListener('click', (event) => outside.push(event));
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      present!.dispatchEvent(click);
      expect(opened).toEqual(['Da']);
      expect(click.defaultPrevented).toBe(true);
      // Sonst öffnete die Leseansicht denselben Link ein zweites Mal.
      expect(outside).toHaveLength(0);
    });

    it('setzt beim Klick neben den Link den Fokus ins Feld', async () => {
      const { editor } = await setup({ a: 'vor [[Ziel]]' });
      const display = row(editor, 'a').querySelector<HTMLElement>('.metadata-link-display')!;
      display.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(valueInput(editor, 'a'));
    });

    it('zeigt Links in Listen als Link in der Pille', async () => {
      const { links, opened } = recorder();
      const { editor, text } = await setup({ related: ['[[Eins]]', 'zwei'] }, {}, links);
      const pills = row(editor, 'related').querySelectorAll<HTMLElement>('.multi-select-pill');
      expect([...pills].map((pill) => pill.textContent)).toEqual(['Eins', 'zwei']);
      const link = pills[0]!.querySelector<HTMLElement>('a.internal-link')!;
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(opened).toEqual(['Eins']);
      // Rücktaste auf dem Link entfernt nicht die Pille.
      link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
      expect(text()).toContain('[[Eins]]');
    });
  });
});
