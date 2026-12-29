import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

/** Vitest und Playwright starten beide im Stamm des Projekts. */
const app = path.resolve('apps/android');

const javaFiles = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.java'))
    .map((name) => path.join(folder, name));

/** Ob es hier ein JDK gibt; ohne eines lassen sich die Tests nicht ausführen. */
export function hasJava(): boolean {
  try {
    execFileSync('javac', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Übersetzt die Teile der App, die kein Android brauchen, samt `HostServer`. */
export function compileHost(): string {
  const classes = path.join(tmpdir(), 'mycel-android-host');
  const needsAndroid = /import android\./;
  const sources = [...javaFiles(path.join(app, 'java')), ...javaFiles(path.join(app, 'test/java'))];
  const plain = sources.filter(
    (file) => !needsAndroid.test(execFileSync('cat', [file], { encoding: 'utf8' })),
  );
  const marker = path.join(classes, 'de/bitshiftdev/mycel/HostServer.class');
  const newest = Math.max(...plain.map((file) => statSync(file).mtimeMs));
  if (existsSync(marker) && statSync(marker).mtimeMs > newest) return classes;
  execFileSync('javac', ['--release', '17', '-d', classes, ...plain], { stdio: 'pipe' });
  return classes;
}

export interface HostProcessOptions {
  readonly profile?: string;
  /** Ordner mit `index.html`; ohne ihn gibt es nur die Brücke. */
  readonly site?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly git?: string;
}

/** `HostServer` als eigener Prozess und die Brücke dorthin. */
export class HostProcess {
  static readonly token = 'test-token';
  port = 0;
  /** Bekommt jede Nachricht an die Oberfläche als JSON. */
  onMessage: (json: string) => void = () => undefined;
  readonly events: string[][] = [];

  private constructor(private readonly process: ChildProcess) {}

  static async start(options: HostProcessOptions = {}): Promise<HostProcess> {
    const profile = options.profile ?? mkdtempSync(path.join(tmpdir(), 'mycel-profile-'));
    const child = spawn(
      'java',
      [
        '-cp',
        compileHost(),
        'de.bitshiftdev.mycel.HostServer',
        profile,
        path.join(profile, 'cache'),
        options.git ?? execFileSync('which', ['git'], { encoding: 'utf8' }).trim(),
        options.site ?? profile,
        HostProcess.token,
      ],
      {
        stdio: ['pipe', 'pipe', 'inherit'], // Android schreibt Dateinamen immer in UTF-8, Java hier nur mit passender Sprache.
        env: { ...process.env, LC_ALL: 'C.UTF-8', ...options.env },
      },
    );
    const host = new HostProcess(child);
    await new Promise<void>((resolve, reject) => {
      child.once('exit', (code) => reject(new Error(`HostServer endete mit ${code}`)));
      createInterface({ input: child.stdout! }).on('line', (line) => {
        const message = JSON.parse(line) as { port: number } | [string, string];
        if (!Array.isArray(message)) {
          host.port = message.port;
          resolve();
        } else if (String(message[0]).startsWith('test:')) host.events.push(message);
        else host.onMessage(line);
      });
    });
    return host;
  }

  call(token: string, id: number, op: string, packed: string): void {
    this.write('call', token, `${id} ${op}`, packed);
  }

  /** Was der Ordnerdialog als Nächstes ergibt. */
  choose(folder: string): void {
    this.write('choice', '', '', folder);
  }

  /** Ein Ereignis des Systems, etwa `back`. */
  tell(event: string, lines: readonly string[] = []): void {
    this.write('tell', event, '', lines.join('\n'));
  }

  stop(): void {
    this.process.kill();
  }

  private write(kind: string, first: string, second: string, text: string): void {
    this.process.stdin!.write(
      `${kind}\t${first}\t${second}\t${Buffer.from(text).toString('base64')}\n`,
    );
  }
}
