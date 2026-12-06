import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-vault-adapter';
import { Vault } from '../vault/vault';
import type { CachedMetadata } from './cached-metadata';
import { MetadataCache, type MetadataEvent, type MetadataParser } from './metadata-cache';

const POSITION = { start: { line: 0, col: 0, offset: 0 }, end: { line: 0, col: 0, offset: 0 } };

/** Einfacher Parser für Tests: findet `[[Ziel]]` und `![[Ziel]]`, ohne Lezer. */
const regexParser: MetadataParser = {
  async parse(text) {
    const links = [...text.matchAll(/(!?)\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)];
    const toRef = (match: RegExpMatchArray) => {
      const offset = match.index ?? 0;
      const at = (value: number) => ({ line: 0, col: value, offset: value });
      return {
        link: match[2] ?? '',
        original: match[0],
        position: { start: at(offset), end: at(offset + match[0].length) },
      };
    };
    const metadata: CachedMetadata = {};
    const plain = links.filter((match) => match[1] === '').map(toRef);
    const embeds = links.filter((match) => match[1] === '!').map(toRef);
    if (plain.length > 0) metadata.links = plain;
    if (embeds.length > 0) metadata.embeds = embeds;
    return metadata;
  },
};

/** Parser, dessen Ergebnisse der Test von Hand freigibt, um Überholvorgänge zu prüfen. */
function manualParser() {
  const pending: { text: string; release: () => void }[] = [];
  const parser: MetadataParser = {
    parse: (text) =>
      new Promise((resolve) => {
        pending.push({ text, release: () => void regexParser.parse(text).then(resolve) });
      }),
  };
  return { parser, pending };
}

async function setup(files: Record<string, string>, parser: MetadataParser = regexParser) {
  let time = 1;
  const vault = new Vault(new MemoryVaultAdapter(files, () => time++));
  await vault.load();
  const cache = new MetadataCache(vault, {
    parser,
    onError: (error) => {
      throw error;
    },
  });
  const events: string[] = [];
  cache.on((event: MetadataEvent) =>
    events.push(event.type === 'resolved' ? 'resolved' : `${event.type} ${event.file.path}`),
  );
  return { vault, cache, events };
}

describe('MetadataCache', () => {
  it('gilt erst nach dem ersten vollständigen Durchlauf als initialisiert', async () => {
    const { cache } = await setup({ 'a.md': '' });
    expect(cache.initialized).toBe(false);
    await cache.initialize();
    expect(cache.initialized).toBe(true);
  });

  it('indiziert beim Start alle Notizen und löst ihre Links auf', async () => {
    const { vault, cache, events } = await setup({
      'a.md': '[[b]] [[b|zwei]] ![[Bild.png]] [[Fehlt]] [[#Abschnitt]]',
      'Ordner/b.md': 'nichts',
      'Bild.png': '',
    });

    await cache.initialize();

    expect(cache.getFileCache(vault.getFile('a.md')!)?.links).toHaveLength(4);
    expect(cache.getCache('Bild.png')).toBeNull();
    expect(cache.resolvedLinks).toEqual({
      'a.md': { 'Ordner/b.md': 2, 'Bild.png': 1 },
      'Ordner/b.md': {},
    });
    expect(cache.unresolvedLinks).toEqual({ 'a.md': { Fehlt: 1 }, 'Ordner/b.md': {} });
    expect(events.filter((event) => event.startsWith('changed'))).toHaveLength(2);
    expect(events.filter((event) => event.startsWith('resolve '))).toEqual([
      'resolve Ordner/b.md',
      'resolve a.md',
    ]);
    expect(events.at(-1)).toBe('resolved');
  });

  it('zieht eine eben angelegte Notiz auf Wunsch vor und meldet sie nur einmal', async () => {
    const { vault, cache, events } = await setup({});
    await cache.initialize();
    events.length = 0;

    const file = await vault.create('neu.md', '[[a]]');
    await cache.ensureIndexed(file);

    expect(cache.getCache('neu.md')?.links).toHaveLength(1);
    expect(cache.ensureIndexed(file)).toBeNull();
    await cache.whenIdle();
    expect(events.filter((event) => event === 'changed neu.md')).toHaveLength(1);
  });

  it('übernimmt Änderungen einer Notiz', async () => {
    const { vault, cache, events } = await setup({ 'a.md': '[[b]]', 'b.md': '' });
    await cache.initialize();
    events.length = 0;

    await vault.modify(vault.getFile('a.md')!, '[[c]]');
    await cache.whenIdle();

    expect(cache.getCache('a.md')?.links?.[0]?.link).toBe('c');
    expect(cache.resolvedLinks['a.md']).toEqual({});
    expect(cache.unresolvedLinks['a.md']).toEqual({ c: 1 });
    expect(events).toEqual(['changed a.md', 'resolve a.md', 'resolved']);
  });

  it('löst offene Links auf, sobald die Zieldatei entsteht', async () => {
    const { vault, cache } = await setup({ 'a.md': '[[Neu]]' });
    await cache.initialize();

    await vault.create('Ordner/Neu.md', '');
    await cache.whenIdle();

    expect(cache.resolvedLinks['a.md']).toEqual({ 'Ordner/Neu.md': 1 });
    expect(cache.unresolvedLinks['a.md']).toEqual({});
    expect(cache.getCache('Ordner/Neu.md')).toEqual({});
  });

  it('vergisst gelöschte Notizen und meldet den letzten Stand', async () => {
    const { vault, cache } = await setup({ 'a.md': '[[b]]', 'b.md': '[[a]]' });
    await cache.initialize();
    const deleted: (CachedMetadata | null)[] = [];
    cache.on((event) => {
      if (event.type === 'deleted') deleted.push(event.prevCache);
    });

    await vault.trash(vault.getFile('b.md')!);
    await cache.whenIdle();

    expect(deleted).toHaveLength(1);
    expect(deleted[0]?.links?.[0]?.link).toBe('a');
    expect(cache.getCache('b.md')).toBeNull();
    expect(cache.resolvedLinks).toEqual({ 'a.md': {} });
    expect(cache.unresolvedLinks).toEqual({ 'a.md': { b: 1 } });
  });

  it('zieht Pfade beim Umbenennen eines Ordners nach', async () => {
    const { vault, cache, events } = await setup({
      'Alt/a.md': '[[b]]',
      'Alt/b.md': '',
      'c.md': '[[Alt/b]]',
    });
    await cache.initialize();
    events.length = 0;

    await vault.rename(vault.getFolder('Alt')!, 'Neu');
    await cache.whenIdle();

    expect(cache.getCache('Neu/a.md')?.links).toHaveLength(1);
    expect(cache.getCache('Alt/a.md')).toBeNull();
    expect(cache.resolvedLinks).toEqual({
      'Neu/a.md': { 'Neu/b.md': 1 },
      'Neu/b.md': {},
      'c.md': {},
    });
    expect(cache.unresolvedLinks['c.md']).toEqual({ 'Alt/b': 1 });
    // Eine Auflösung für den ganzen Ordner, nicht eine je Datei.
    expect(events.filter((event) => event === 'resolved')).toHaveLength(1);
  });

  it('verwirft veraltete Ergebnisse, wenn eine neuere Änderung schneller ist', async () => {
    const { parser, pending } = manualParser();
    const { vault, cache } = await setup({ 'a.md': '[[alt]]' }, parser);
    const ready = cache.initialize();
    await Promise.resolve();
    await vault.modify(vault.getFile('a.md')!, '[[neu]]');
    await Promise.resolve();

    expect(pending.map((entry) => entry.text)).toEqual(['[[alt]]', '[[neu]]']);
    pending[1]?.release();
    pending[0]?.release();
    await ready;

    expect(cache.getCache('a.md')?.links?.[0]?.link).toBe('neu');
    expect(cache.unresolvedLinks['a.md']).toEqual({ neu: 1 });
  });

  it('erzeugt Link-Text aus dem Namen, wenn er eindeutig ist', async () => {
    const { vault, cache } = await setup({ 'a/Name.md': '', 'b/Name.md': '', 'c/Solo.md': '' });
    expect(cache.fileToLinktext(vault.getFile('c/Solo.md')!, 'x.md')).toBe('Solo');
    expect(cache.fileToLinktext(vault.getFile('c/Solo.md')!, 'x.md', false)).toBe('Solo.md');
    expect(cache.fileToLinktext(vault.getFile('a/Name.md')!, 'x.md')).toBe('a/Name');
  });

  it('nimmt nach dispose keine Ergebnisse mehr an', async () => {
    const { vault, cache } = await setup({ 'a.md': '[[b]]' });
    void cache.initialize();
    cache.dispose();
    await vault.modify(vault.getFile('a.md')!, '[[c]]');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cache.getCache('a.md')).toBeNull();
  });

  it('liefert Backlinks je Quelle in Textreihenfolge, auch Einbettungen', async () => {
    const { vault, cache } = await setup({
      'Ziel.md': '',
      'a.md': '![[Ziel]] und [[Ziel|Alias]] und [[Anderes]]',
      'b.md': '[[Ziel#Abschnitt]]',
      'c.md': '[[Anderes]]',
      'Anderes.md': '',
    });
    await cache.initialize();
    const backlinks = cache.getBacklinksForFile(vault.getFile('Ziel.md')!);
    expect([...backlinks.keys()].sort()).toEqual(['a.md', 'b.md']);
    expect(backlinks.get('a.md')?.map((reference) => reference.original)).toEqual([
      '![[Ziel]]',
      '[[Ziel|Alias]]',
    ]);
    expect(backlinks.get('b.md')?.[0]?.link).toBe('Ziel#Abschnitt');
  });

  it('fasst ausgehende Links je Ziel zusammen, fehlende Ziele nach Link-Pfad', async () => {
    const { vault, cache } = await setup({
      'a.md': '[[b]] [[Fehlt]] [[b#Teil]] [[fehlt]] [[#Hier]]',
      'b.md': '',
    });
    await cache.initialize();
    const outgoing = cache.getOutgoingLinks(vault.getFile('a.md')!);
    expect(
      outgoing.map((link) => [link.linkpath, link.target?.path ?? null, link.references.length]),
    ).toEqual([
      ['b', 'b.md', 2],
      ['Fehlt', null, 2],
    ]);
    expect(cache.getOutgoingLinks(vault.getFile('b.md')!)).toEqual([]);
  });

  it('zählt Tags aus Text und Frontmatter über alle Notizen', async () => {
    const tagParser: MetadataParser = {
      async parse(text) {
        const tags = [...text.matchAll(/#[\w/]+/g)].map((match) => ({
          tag: match[0],
          position: POSITION,
        }));
        return { tags, frontmatter: { tags: ['projekt'] } };
      },
    };
    const { cache } = await setup({ 'a.md': '#idee #idee/neu', 'b.md': '#idee' }, tagParser);
    await cache.initialize();
    expect(cache.getTags()).toEqual({ '#projekt': 2, '#idee': 2, '#idee/neu': 1 });
  });
});
