import { expect, test } from './fixtures';

/**
 * Bauplan 5, P2: Der Metadaten-Index parst in einem Web Worker. Geprüft wird, dass der gebündelte
 * Worker in Electron startet und mit dem echten Parser antwortet; Unit-Tests sehen nur den Kanal.
 */
test('Index-Worker startet und parst Notizen', async ({ window, consoleErrors }) => {
  await expect.poll(() => window.workers().length).toBe(1);
  const worker = window.workers()[0]!;

  // Eine Anfrage direkt im Worker auslösen und die Antwort abfangen, bevor sie zum Renderer geht.
  const response = await worker.evaluate(
    () =>
      new Promise((resolve) => {
        const scope = self as unknown as {
          postMessage: (message: unknown) => void;
          dispatchEvent: (event: Event) => boolean;
        };
        const original = scope.postMessage.bind(scope);
        scope.postMessage = (message) => {
          scope.postMessage = original;
          resolve(message);
        };
        scope.dispatchEvent(
          new MessageEvent('message', {
            data: { kind: 'mycel:parse', id: -1, text: '# Titel\n\n[[Ziel|Text]] #tag ^block' },
          }),
        );
      }),
  );

  expect(response).toMatchObject({
    kind: 'mycel:parsed',
    id: -1,
    metadata: {
      headings: [{ heading: 'Titel', level: 1 }],
      links: [{ link: 'Ziel', displayText: 'Text' }],
      tags: [{ tag: '#tag' }],
      blocks: { block: { id: 'block' } },
    },
  });
  expect(consoleErrors).toEqual([]);
});
