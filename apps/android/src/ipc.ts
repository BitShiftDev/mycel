import type { HostIpc } from '@mycel/core';

type Listener = (event: unknown, ...args: unknown[]) => void;
type Handler = (event: never, ...args: never[]) => unknown;

/**
 * `ipcMain` und `ipcRenderer` in einer Seite: Auf dem Handy gibt es keinen zweiten Prozess, der
 * Unterbau aus `libs/host` spricht aber über Kanäle. Werte gehen wie bei Electron als Kopie hinüber,
 * damit keine Seite an Objekten der anderen dreht.
 */
export class PageIpc implements HostIpc {
  private readonly handlers = new Map<string, Handler>();
  private readonly listeners = new Map<string, Set<Listener>>();
  /** Der Absender, den `libs/host` zu jedem Aufruf erwartet; es gibt nur dieses eine Fenster. */
  readonly sender = {
    id: 1,
    isDestroyed: () => false,
    once: () => undefined,
    send: (channel: string, ...args: unknown[]) => this.emit(channel, ...args),
  };

  readonly main = {
    handle: (channel: string, handler: Handler): void => {
      this.handlers.set(channel, handler);
    },
    removeHandler: (channel: string): void => {
      this.handlers.delete(channel);
    },
  };

  async invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    const handler = this.handlers.get(channel) as
      ((event: unknown, ...args: unknown[]) => unknown) | undefined;
    if (!handler) throw new Error(`No handler registered for '${channel}'`);
    return structuredClone(await handler({ sender: this.sender }, ...structuredClone(args)));
  }

  /** Nachrichten ohne Antwort; auf dem Desktop melden sie das Schließen des Fensters. */
  send(): void {}

  on(channel: string, listener: Listener): void {
    const all = this.listeners.get(channel) ?? new Set();
    this.listeners.set(channel, all.add(listener));
  }

  removeListener(channel: string, listener: Listener): void {
    this.listeners.get(channel)?.delete(listener);
  }

  /** Main → Renderer; `false`, wenn niemand zuhört. */
  emit(channel: string, ...args: unknown[]): boolean {
    const listeners = [...(this.listeners.get(channel) ?? [])];
    for (const listener of listeners) listener({ sender: null }, ...structuredClone(args));
    return listeners.length > 0;
  }
}
