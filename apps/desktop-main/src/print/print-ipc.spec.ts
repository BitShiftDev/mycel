import { PRINT_CHANNELS } from '@mycel/core';
import { describe, expect, it, vi } from 'vitest';
import { registerPrintIpc, type PrintPage } from './print-ipc';

function setup(target: string | null = '/ziel/Zettel.pdf') {
  const handlers = new Map<string, (event: never, job?: unknown) => Promise<unknown>>();
  const page = {
    toPdf: vi.fn(async () => new Uint8Array([1])),
    print: vi.fn(async () => true),
    close: vi.fn(async () => undefined),
  } satisfies PrintPage;
  const options = {
    openPage: vi.fn(async () => page),
    choosePath: vi.fn(async () => target),
    writeFile: vi.fn(async () => undefined),
    reveal: vi.fn(),
  };
  registerPrintIpc({
    ipcMain: { handle: (channel, listener) => handlers.set(channel, listener as never) },
    ...options,
  });
  const call = (channel: string, job?: unknown) =>
    handlers.get(channel)!({ sender: { id: 7 } } as never, job);
  return { call, page, ...options };
}

describe('registerPrintIpc', () => {
  it('speichert das PDF unter dem gewählten Namen und zeigt es im Ordner', async () => {
    const { call, page, choosePath, writeFile, reveal } = setup();
    await call(PRINT_CHANNELS.reveal);
    expect(reveal).not.toHaveBeenCalled();
    const job = { title: 'Teil 1: a/b?', html: '<p>x</p>' };
    expect(await call(PRINT_CHANNELS.savePdf, job)).toBe('Zettel.pdf');
    expect(choosePath).toHaveBeenCalledWith(7, 'Teil 1 a b.pdf');
    expect(writeFile).toHaveBeenCalledWith('/ziel/Zettel.pdf', new Uint8Array([1]));
    expect(page.close).toHaveBeenCalledOnce();
    await call(PRINT_CHANNELS.reveal);
    expect(reveal).toHaveBeenCalledWith('/ziel/Zettel.pdf');
  });

  it('öffnet bei Abbruch keine Seite', async () => {
    const { call, openPage } = setup(null);
    expect(await call(PRINT_CHANNELS.savePdf, { title: '', html: '' })).toBeNull();
    expect(openPage).not.toHaveBeenCalled();
  });

  it('schließt die Seite auch nach einem Fehler', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { call, page } = setup();
    page.print.mockRejectedValueOnce(new Error('kein Drucker'));
    await expect(call(PRINT_CHANNELS.print, { title: 'a', html: 'b' })).rejects.toThrow(
      'kein Drucker',
    );
    expect(page.close).toHaveBeenCalledOnce();
    await expect(call(PRINT_CHANNELS.print, { title: 'a' })).rejects.toThrow('Die Seite fehlt.');
    error.mockRestore();
  });
});
