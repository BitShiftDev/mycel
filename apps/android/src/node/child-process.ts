import { Buffer } from 'buffer';
import { native, NativeError } from '../native';

type Listener = (value: never) => void;

/** So viel von `EventEmitter`, wie `Git.run` braucht. */
class Events {
  private readonly listeners = new Map<string, Listener[]>();

  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }

  emit(event: string, value: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(value as never);
  }
}

interface Finished {
  readonly code: number;
  readonly out: string | { readonly file: string };
  readonly err: string | { readonly file: string };
}

let nextId = 1;

/** Startet ein Programm, sobald `stdin` zu Ende ist; die Ausgabe kommt danach in einem Stück. */
export class ChildProcess extends Events {
  readonly stdout = new Events();
  readonly stderr = new Events();
  readonly stdin = Object.assign(new Events(), {
    end: (input: string | Uint8Array) => void this.run(input),
  });
  private readonly id = String(nextId++);

  constructor(
    private readonly program: string,
    private readonly args: readonly string[],
    private readonly env: Readonly<Record<string, string | undefined>>,
  ) {
    super();
  }

  kill(): void {
    void native().call('kill', this.id);
  }

  private async run(input: string | Uint8Array): Promise<void> {
    const environment = Object.entries(this.env)
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => `${name}=${value}`);
    try {
      const done = await native().call<Finished>(
        'run',
        this.id,
        this.program,
        this.args.join('\0'),
        environment.join('\0'),
        Buffer.from(input as Uint8Array).toString('base64'),
      );
      this.stdout.emit('data', await native().bytes(done.out));
      this.stderr.emit('data', await native().bytes(done.err));
      this.emit('close', done.code);
    } catch (error) {
      this.emit('error', error instanceof NativeError ? error : new NativeError('EIO', `${error}`));
    }
  }
}

export function spawn(
  program: string,
  args: readonly string[],
  options: { readonly env: Readonly<Record<string, string | undefined>> },
): ChildProcess {
  return new ChildProcess(program, args, options.env);
}
