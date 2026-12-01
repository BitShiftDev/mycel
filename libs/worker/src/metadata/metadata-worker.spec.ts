import { afterEach, describe, expect, it } from 'vitest';
import { WorkerMetadataParser, type MessageEndpoint } from '@mycel/core';
import { inlineMetadataParser, serveMetadataParser } from './metadata-worker';

const channels: MessageChannel[] = [];

/** Zwei verbundene Endpunkte wie Renderer und Worker, über einen echten `MessageChannel`. */
function connect() {
  const channel = new MessageChannel();
  channels.push(channel);
  const worker = channel.port1 as unknown as MessageEndpoint;
  const renderer = channel.port2 as unknown as MessageEndpoint;
  const stop = serveMetadataParser(worker);
  return { parser: new WorkerMetadataParser(renderer), stop, renderer };
}

afterEach(() => {
  for (const channel of channels.splice(0)) {
    channel.port1.close();
    channel.port2.close();
  }
});

describe('Index-Worker', () => {
  it('parst über den Kanal und ordnet Antworten ihren Anfragen zu', async () => {
    const { parser } = connect();
    const [first, second] = await Promise.all([
      parser.parse('[[Eins]]'),
      parser.parse('# Zwei\n#tag'),
    ]);
    expect(first.links?.[0]?.link).toBe('Eins');
    expect(second.headings?.[0]?.heading).toBe('Zwei');
    expect(second.tags?.[0]?.tag).toBe('#tag');
  });

  it('liefert dasselbe Ergebnis wie der Parser im selben Thread', async () => {
    const { parser } = connect();
    const text = '---\ntags: [a]\n---\n- [ ] Aufgabe ^id\n\n![[Bild.png]]';
    expect(await parser.parse(text)).toEqual(await inlineMetadataParser.parse(text));
  });

  it('lässt offene Anfragen nach dispose scheitern', async () => {
    const { parser, stop } = connect();
    stop();
    const pending = parser.parse('x');
    parser.dispose();
    await expect(pending).rejects.toThrow('beendet');
    await expect(parser.parse('y')).rejects.toThrow('beendet');
  });

  it('ignoriert fremde Nachrichten', async () => {
    const { parser, renderer } = connect();
    renderer.postMessage({ kind: 'etwas anderes' });
    expect((await parser.parse('[[a]]')).links).toHaveLength(1);
  });
});
