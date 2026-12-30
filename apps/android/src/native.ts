import { Buffer } from 'buffer';

/** Das Java-Objekt, das `MainActivity` in die Seite stellt; in Tests nachgebaut. */
interface NativeBridge {
  call(token: string, id: number, op: string, packed: string): void;
}

interface NativeGlobals {
  MycelNative?: NativeBridge;
  mycelReceive?: (messages: readonly Message[]) => void;
}

type Message =
  | readonly [id: number, ok: true, value: unknown]
  | readonly [id: number, ok: false, error: readonly [code: string, message: string]]
  | readonly [event: string, value: unknown];

/** Fehler mit dem Code, den Node im selben Fall nennt; `libs/host` richtet sich danach. */
export class NativeError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Die Seite der Brücke in der WebView, Gegenstück zu `Host.java`. Befehle gehen einzeln hinüber,
 * Antworten kommen gebündelt über `mycelReceive` zurück.
 */
export class Native {
  private readonly waiting = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: unknown) => void }
  >();
  private readonly listeners = new Map<string, (value: unknown) => void>();
  private next = 1;

  constructor(
    private readonly bridge: NativeBridge,
    private readonly token: string,
    scope: object = globalThis,
  ) {
    (scope as NativeGlobals).mycelReceive = (messages) => {
      for (const message of messages) this.receive(message);
    };
  }

  call<T = unknown>(op: string, ...args: readonly string[]): Promise<T> {
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
      this.bridge.call(this.token, id, op, args.map((arg) => `${arg.length}:${arg}`).join(''));
    });
  }

  on(event: string, listener: (value: unknown) => void): void {
    this.listeners.set(event, listener);
  }

  /** Adresse, unter der Java dieser Seite, und nur ihr, eine Datei des Geräts ausliefert. */
  fileUrl(file: string): string {
    return `/file/${this.token}${file.split('/').map(encodeURIComponent).join('/')}`;
  }

  /** Bytes aus einer Antwort: kleine stecken darin, große liegen in einer Datei im Cache. */
  async bytes(value: string | { readonly file: string }): Promise<Buffer> {
    if (typeof value === 'string') return Buffer.from(value, 'base64');
    try {
      return await this.download(value.file);
    } finally {
      void this.call('remove', value.file, 'file').catch(() => undefined);
    }
  }

  async download(file: string): Promise<Buffer> {
    const response = await fetch(this.fileUrl(file), { cache: 'no-store' });
    if (!response.ok) throw new NativeError('EIO', `${file}: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }

  private receive(message: Message): void {
    if (typeof message[0] === 'string') {
      this.listeners.get(message[0])?.(message[1]);
      return;
    }
    const [id, ok, value] = message as Exclude<Message, readonly [string, unknown]>;
    const call = this.waiting.get(id);
    this.waiting.delete(id);
    if (!call) return;
    if (ok) call.resolve(value);
    else call.reject(new NativeError(...value));
  }
}

let current: Native | null = null;

/** Einmal beim Laden der Seite, vor allem anderen. */
export function connectNative(token: string): Native {
  const bridge = (globalThis as NativeGlobals).MycelNative;
  if (!bridge) throw new Error('window.MycelNative is missing.');
  current = new Native(bridge, token);
  return current;
}

export function native(): Native {
  if (!current) throw new Error('connectNative() has not run yet.');
  return current;
}
