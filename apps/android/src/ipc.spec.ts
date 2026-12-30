import { describe, expect, it, vi } from 'vitest';
import { PageIpc } from './ipc';

describe('PageIpc', () => {
  it('reicht Werte als Kopie hin und zurück', async () => {
    const ipc = new PageIpc();
    const kept = { count: 1 };
    ipc.main.handle('zählen', (_event: never, value: { count: number }) => {
      value.count++;
      return kept;
    });
    const given = { count: 5 };
    const answer = await ipc.invoke('zählen', given);
    expect(given.count).toBe(5);
    expect(answer).toEqual(kept);
    expect(answer).not.toBe(kept);
  });

  it('lehnt unbekannte Kanäle ab und gibt Fehler weiter', async () => {
    const ipc = new PageIpc();
    await expect(ipc.invoke('fehlt')).rejects.toThrow("No handler registered for 'fehlt'");
    ipc.main.handle('kaputt', () => {
      throw new Error('Platte voll');
    });
    await expect(ipc.invoke('kaputt')).rejects.toThrow('Platte voll');
  });

  it('sagt, ob jemand zuhört', () => {
    const ipc = new PageIpc();
    const listener = vi.fn();
    expect(ipc.emit('zurück')).toBe(false);
    ipc.on('zurück', listener);
    expect(ipc.emit('zurück', 1)).toBe(true);
    expect(listener).toHaveBeenCalledWith(expect.anything(), 1);
    ipc.removeListener('zurück', listener);
    expect(ipc.emit('zurück')).toBe(false);
  });
});
