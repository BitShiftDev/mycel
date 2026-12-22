import { afterEach, describe, expect, it } from 'vitest';
import { SearchQueryError, WorkerSearchBackend, type MessageEndpoint } from '@mycel/core';
import { extractMetadata } from '@mycel/markdown';
import { serveMetadataParser } from '../metadata/metadata-worker';
import { serveSearchIndex } from './search-worker';

const channels: MessageChannel[] = [];

/** Renderer und Worker über einen echten `MessageChannel`, wie im Index-Worker der App. */
function connect() {
  const channel = new MessageChannel();
  channels.push(channel);
  const worker = channel.port1 as unknown as MessageEndpoint;
  const renderer = channel.port2 as unknown as MessageEndpoint;
  const stop = serveSearchIndex(worker);
  return { backend: new WorkerSearchBackend(renderer), stop, worker };
}

afterEach(() => {
  for (const channel of channels.splice(0)) {
    channel.port1.close();
    channel.port2.close();
  }
});

describe('Suche im Index-Worker', () => {
  it('nimmt Notizen auf und sucht mit Metadaten aus dem eigenen Parser', async () => {
    const { backend } = connect();
    const text = '# Einkauf\n- [ ] Mehl holen #backen\n- [x] Hefe holen';
    backend.set('Liste.md', text, extractMetadata(text));
    backend.set('Andere.md', 'Mehl', extractMetadata('Mehl'));

    const [todo, tag, all] = await Promise.all([
      backend.search('task-todo:holen'),
      backend.search('tag:backen'),
      backend.search('mehl'),
    ]);
    expect(todo.map((hit) => hit.path)).toEqual(['Liste.md']);
    expect(todo[0]?.matchCount).toBe(1);
    expect(tag.map((hit) => hit.path)).toEqual(['Liste.md']);
    expect(all.map((hit) => hit.path)).toEqual(['Andere.md', 'Liste.md']);

    // So listet „Heute“ alle offenen Aufgaben.
    const [open] = await backend.search('task-todo:/.+/');
    expect(open?.excerpts.map(({ text }) => text)).toEqual(['- [ ] Mehl holen #backen']);
  });

  it('arbeitet Umbenennen, Löschen und Leeren der Reihe nach ab', async () => {
    const { backend } = connect();
    backend.set('a.md', 'Ziel', null);
    backend.set('b.md', 'Ziel', null);
    backend.rename('a.md', 'c.md');
    backend.delete('b.md');
    expect((await backend.search('ziel')).map((hit) => hit.path)).toEqual(['c.md']);
    backend.clear();
    expect(await backend.search('ziel')).toEqual([]);
  });

  it('meldet Syntaxfehler als SearchQueryError', async () => {
    const { backend } = connect();
    await expect(backend.search('/(/')).rejects.toBeInstanceOf(SearchQueryError);
  });

  it('teilt den Worker mit dem Parser, ohne dass sich die Nachrichten stören', async () => {
    const { backend, worker } = connect();
    serveMetadataParser(worker);
    backend.set('a.md', 'Text', null);
    expect(await backend.search('text')).toHaveLength(1);
  });

  it('lässt offene Anfragen nach dispose scheitern', async () => {
    const { backend, stop } = connect();
    stop();
    const pending = backend.search('x');
    backend.dispose();
    await expect(pending).rejects.toThrow('beendet');
  });

  it('nimmt die Seiten eines PDF auf', async () => {
    const { backend } = connect();
    backend.setPages('Skript.pdf', ['Titel', 'Sporen']);
    const [hit] = await backend.search('sporen');
    expect(hit?.path).toBe('Skript.pdf');
    expect(hit?.excerpts[0]?.page).toBe(2);
  });
});
