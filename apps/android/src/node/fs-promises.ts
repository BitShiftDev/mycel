import { Buffer } from 'buffer';
import { native, NativeError } from '../native';

/**
 * `node:fs/promises` auf Android, so weit `libs/host` es braucht. Jede Funktion ist ein Befehl an
 * `Disk.java`.
 */

const TYPE_MASK = 0o170000;

interface RawStats {
  readonly mode: number;
  readonly ino: number;
  readonly dev: number;
  readonly nlink: number;
  readonly uid: number;
  readonly size: number;
  readonly mtimeMs: number;
  readonly ctimeMs: number;
}

export class Stats {
  readonly mode: number;
  readonly ino: number;
  readonly dev: number;
  readonly nlink: number;
  readonly uid: number;
  readonly size: number;
  readonly mtimeMs: number;
  readonly ctimeMs: number;
  /**
   * Der gemeinsame Speicher nennt keine Entstehungszeit. Die frühere der beiden bekannten Zeiten
   * kommt ihr am nächsten; beim Speichern behält `CreationTimes` sie.
   */
  readonly birthtimeMs: number;

  constructor(raw: RawStats) {
    this.mode = raw.mode;
    this.ino = raw.ino;
    this.dev = raw.dev;
    this.nlink = raw.nlink;
    this.uid = raw.uid;
    this.size = raw.size;
    this.mtimeMs = raw.mtimeMs;
    this.ctimeMs = raw.ctimeMs;
    this.birthtimeMs = Math.min(raw.mtimeMs, raw.ctimeMs);
  }

  isFile = (): boolean => (this.mode & TYPE_MASK) === 0o100000;
  isDirectory = (): boolean => (this.mode & TYPE_MASK) === 0o040000;
  isSymbolicLink = (): boolean => (this.mode & TYPE_MASK) === 0o120000;
}

export async function stat(file: string): Promise<Stats> {
  return new Stats(await native().call<RawStats>('stat', file, 'follow'));
}

export async function lstat(file: string): Promise<Stats> {
  return new Stats(await native().call<RawStats>('stat', file, 'self'));
}

export async function access(file: string): Promise<void> {
  await stat(file);
}

export async function realpath(file: string): Promise<string> {
  return native().call('realpath', file);
}

export async function readlink(file: string): Promise<string> {
  return native().call('readlink', file);
}

interface Entry {
  readonly name: string;
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}

export function readdir(folder: string): Promise<string[]>;
export function readdir(folder: string, options: { withFileTypes: true }): Promise<Entry[]>;
export async function readdir(
  folder: string,
  options?: { withFileTypes: true },
): Promise<string[] | Entry[]> {
  const entries = await native().call<(readonly [name: string, kind: string])[]>('list', folder);
  if (!options) return entries.map(([name]) => name);
  return entries.map(([name, kind]) => ({
    name,
    isFile: () => kind === 'f',
    isDirectory: () => kind === 'd',
    isSymbolicLink: () => kind === 'l',
  }));
}

export function readFile(file: string): Promise<Buffer>;
export function readFile(file: string, encoding: 'utf8'): Promise<string>;
export async function readFile(file: string, encoding?: 'utf8'): Promise<Buffer | string> {
  const content = await native().call<string | { readonly size: number }>('read', file);
  const bytes =
    typeof content === 'string' ? Buffer.from(content, 'base64') : await native().download(file);
  return encoding ? bytes.toString(encoding) : bytes;
}

type Content = string | Uint8Array;

async function put(file: string, mode: 'replace' | 'new' | 'append', data: Content): Promise<void> {
  const bytes =
    typeof data === 'string'
      ? Buffer.from(data, 'utf8')
      : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  await native().call('write', file, mode, bytes.toString('base64'));
}

export async function writeFile(
  file: string,
  data: Content,
  options?: string | { readonly mode?: number },
): Promise<void> {
  await put(file, 'replace', data);
  if (typeof options === 'object' && options.mode !== undefined) {
    await native().call('chmod', file, String(options.mode));
  }
}
export const appendFile = (file: string, data: Content): Promise<void> => put(file, 'append', data);

export async function mkdir(folder: string, options?: { recursive?: boolean }): Promise<void> {
  await native().call('mkdir', folder, options?.recursive ? 'recursive' : 'one');
}

export async function rename(from: string, to: string): Promise<void> {
  await native().call('rename', from, to);
}

export async function copyFile(from: string, to: string): Promise<void> {
  await native().call('copy', from, to);
}

export async function rmdir(folder: string): Promise<void> {
  await native().call('remove', folder, 'folder');
}

export async function rm(
  target: string,
  options: { force?: boolean; recursive?: boolean } = {},
): Promise<void> {
  try {
    await native().call('remove', target, options.recursive ? 'tree' : 'file');
  } catch (error) {
    if (!options.force || !(error instanceof NativeError) || error.code !== 'ENOENT') throw error;
  }
}

/** Eine geöffnete Datei gibt es auf der anderen Seite nicht; jeder Aufruf nennt wieder den Pfad. */
export class FileHandle {
  private isEmpty: boolean;

  constructor(
    private readonly file: string,
    isNew: boolean,
  ) {
    this.isEmpty = isNew;
  }

  stat = (): Promise<Stats> => stat(this.file);

  async read(
    buffer: Buffer,
    offset: number,
    length: number,
    position: number,
  ): Promise<{ bytesRead: number; buffer: Buffer }> {
    const part = await native().call<string>(
      'readPart',
      this.file,
      String(position),
      String(length),
    );
    return { bytesRead: Buffer.from(part, 'base64').copy(buffer, offset), buffer };
  }

  /** Nur auf null, mehr braucht niemand. */
  async truncate(_length: 0): Promise<void> {
    await put(this.file, 'replace', '');
    this.isEmpty = true;
  }

  async writeFile(data: Content): Promise<void> {
    if (!this.isEmpty) throw new NativeError('EINVAL', `truncate(0) first: ${this.file}`);
    await put(this.file, 'replace', data);
  }

  async sync(): Promise<void> {
    await native().call('sync', this.file);
  }

  async chmod(mode: number): Promise<void> {
    await native().call('chmod', this.file, String(mode));
  }

  async close(): Promise<void> {}
}

/** `r` und `r+` verlangen die Datei, `wx` verlangt, dass es sie nicht gibt. */
export async function open(file: string, flags: 'r' | 'r+' | 'wx'): Promise<FileHandle> {
  if (flags === 'wx') {
    await put(file, 'new', '');
    return new FileHandle(file, true);
  }
  await stat(file);
  return new FileHandle(file, false);
}
