import { afterAll } from 'vitest';
import { connectNative } from '../src/native';
import { HostProcess } from './host-process';

/** Verbindet die Brücke mit dem Java-Teil der App, der hier als eigener Prozess läuft. */
const host = await HostProcess.start();
Object.assign(globalThis, {
  MycelNative: {
    call: (token: string, id: number, op: string, packed: string) =>
      host.call(token, id, op, packed),
  },
});
connectNative(HostProcess.token);
host.onMessage = (json) =>
  (globalThis as unknown as { mycelReceive(messages: unknown[]): void }).mycelReceive([
    JSON.parse(json),
  ]);

// In der App stehen Seite und Dateien unter derselben Adresse.
const browserFetch = globalThis.fetch;
globalThis.fetch = (input, init) =>
  browserFetch(
    typeof input === 'string' && input.startsWith('/')
      ? `http://127.0.0.1:${host.port}${input}`
      : input,
    init,
  );

afterAll(() => host.stop());
