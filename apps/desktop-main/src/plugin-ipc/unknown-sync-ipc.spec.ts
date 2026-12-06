import { describe, expect, it, vi } from 'vitest';
import { answerUnknownSyncMessages, type SyncMessageEvent } from './unknown-sync-ipc';

function setup(known: readonly string[]) {
  let listener: (event: SyncMessageEvent, channel: string) => void = () => undefined;
  const onUnknown = vi.fn();
  answerUnknownSyncMessages(
    { on: (_name, added) => (listener = added) },
    { listenerCount: (channel) => (known.includes(channel) ? 1 : 0) },
    onUnknown,
  );
  return {
    onUnknown,
    send(channel: string): unknown {
      const event: SyncMessageEvent = { returnValue: undefined };
      listener(event, channel);
      return event.returnValue;
    },
  };
}

describe('answerUnknownSyncMessages', () => {
  it('antwortet auf unbekannte Kanäle mit null', () => {
    expect(setup([]).send('cli')).toBeNull();
  });

  it('lässt beantwortete Kanäle in Ruhe', () => {
    const ipc = setup(['mycel:remote:sync']);
    expect(ipc.send('mycel:remote:sync')).toBeUndefined();
    expect(ipc.onUnknown).not.toHaveBeenCalled();
  });

  it('meldet jeden unbekannten Kanal nur einmal', () => {
    const ipc = setup([]);
    ipc.send('cli');
    ipc.send('cli');
    ipc.send('version');
    expect(ipc.onUnknown.mock.calls).toEqual([['cli'], ['version']]);
  });
});
