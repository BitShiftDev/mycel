import { t } from '@mycel/i18n';
import { contentTypeOf, isActiveContent, parseResourceUrl } from '@mycel/core';
import { isInside, type FsVaultAdapter } from '@mycel/host';
import { constants } from 'node:fs';
import { open, realpath, stat, type FileHandle } from 'node:fs/promises';

/** Der offene Vault zu einer Kennung aus der URL; `null`, wenn keiner (mehr) offen ist. */
export type VaultLookup = (vaultId: string) => Pick<FsVaultAdapter, 'root' | 'resolve'> | null;

/**
 * `fetch` aus dem Renderer (`file://` oder Dev-Server) ist fremden Ursprungs. Den Schutz trägt die
 * zufällige Vault-Kennung, nicht der Ursprung.
 */
const CORS_HEADERS: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Range',
};

const CHUNK_SIZE = 256 * 1024;

export interface ByteRange {
  readonly start: number;
  /** Einschließlich, wie in `Content-Range`. */
  readonly end: number;
}

/**
 * Liest den `Range`-Kopf, mit dem `<audio>` und `<video>` springen. `null` heißt: ganze Datei
 * (kein Kopf, unverständlich oder mehrere Bereiche, was RFC 9110 beides erlaubt zu übergehen).
 */
export function parseRange(
  header: string | null,
  size: number,
): ByteRange | 'unsatisfiable' | null {
  const match = header === null ? null : /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/.exec(header);
  if (!match) return null;
  const [, first = '', last = ''] = match;
  if (first === '') {
    if (last === '') return null;
    // Die letzten n Bytes.
    const length = Math.min(Number(last), size);
    return length === 0 ? 'unsatisfiable' : { start: size - length, end: size - 1 };
  }
  const start = Number(first);
  if (last !== '' && Number(last) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: last === '' ? size - 1 : Math.min(Number(last), size - 1) };
}

/**
 * Liest einen Ausschnitt einer Datei stückweise. Geöffnet wird erst beim ersten Lesen, damit eine
 * nie gelesene Antwort kein Handle offen lässt; ein Abbruch, etwa beim Springen im Video, schließt
 * es.
 */
function fileStream(file: string, start: number, length: number): ReadableStream<Uint8Array> {
  let handle: FileHandle | null = null;
  let offset = start;
  let remaining = length;
  let cancelled = false;
  const close = async () => {
    const current = handle;
    handle = null;
    await current?.close();
  };
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          // `realpath` ist schon aufgelöst; wird die Datei danach zum Link, scheitert das Öffnen.
          handle ??= await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
          const buffer = new Uint8Array(Math.min(CHUNK_SIZE, remaining));
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
          if (cancelled) return await close();
          if (bytesRead === 0) throw new Error(t('files.shrankWhileReading', { path: file }));
          offset += bytesRead;
          remaining -= bytesRead;
          controller.enqueue(buffer.subarray(0, bytesRead));
          if (remaining === 0) {
            await close();
            if (!cancelled) controller.close();
          }
        } catch (error) {
          await close();
          if (!cancelled) controller.error(error);
        }
      },
      async cancel() {
        cancelled = true;
        await close();
      },
    },
    { highWaterMark: 0 },
  );
}

/** Absage mit Meldung; auch sie darf `fetch` lesen, damit Plugins den Status sehen. */
function refuse(status: number, message: string, headers?: Record<string, string>): Response {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS_HEADERS, ...headers },
  });
}

/**
 * Beantwortet die Ressourcen-URLs der offenen Vaults (`resourceUrl` in `@mycel/core`), im
 * Main-Prozess als Handler des eigenen Protokolls (Bauplan 4; 6.2, Stufe 1: `getResourcePath`).
 *
 * Ausgeliefert werden nur Dateien, deren aufgelöster Ort im aufgelösten Vault-Ordner liegt, auch
 * versteckte wie `.obsidian/` (Plugins laden von dort ihre Bilder). Symbolische Links, die aus dem
 * Vault hinausführen, werden abgewiesen, obwohl der Datei-Adapter ihnen folgt: Eine URL reicht
 * weiter als ein Aufruf aus Plugin-Code, auch ein `<img>` aus einer fremden Notiz.
 */
export function createResourceHandler(
  lookup: VaultLookup,
): (request: Request) => Promise<Response> {
  return async (request) => {
    // Vorabfrage für `fetch` mit eigenen Kopfzeilen, etwa einem `Range` ohne Anfang.
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...CORS_HEADERS,
          'Access-Control-Allow-Methods': 'GET, HEAD',
          'Access-Control-Allow-Headers': 'Range',
        },
      });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return refuse(405, t('files.readOnly'), { Allow: 'GET, HEAD' });
    }
    const target = parseResourceUrl(request.url);
    if (!target) return refuse(400, t('files.invalidAddress'));
    const vault = lookup(target.vaultId);
    if (!vault) return refuse(404, t('files.vaultNotOpen'));

    let file: string;
    let size: number;
    try {
      const [root, resolved] = await Promise.all([
        realpath(vault.root),
        realpath(vault.resolve(target.path)),
      ]);
      if (target.path !== '/' && !isInside(root, resolved)) {
        return refuse(403, t('files.outsideVault', { path: target.path }));
      }
      const entry = await stat(resolved);
      if (!entry.isFile()) return refuse(404, t('files.notAFile', { path: target.path }));
      file = resolved;
      size = entry.size;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'ENOTDIR')
        return refuse(404, t('files.missing', { path: target.path }));
      console.error(`Datei "${target.path}" lässt sich nicht ausliefern:`, error);
      return refuse(403, t('files.unreadable', { path: target.path }));
    }

    const type = contentTypeOf(file);
    const headers = new Headers({
      ...CORS_HEADERS,
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      // Ohne `?<mtime>`, etwa für versteckte Dateien, darf nichts Altes aus dem Cache kommen.
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (isActiveContent(type)) headers.set('Content-Security-Policy', 'sandbox');

    const range = parseRange(request.headers.get('Range'), size);
    if (range === 'unsatisfiable') {
      return refuse(416, t('files.rangeBehindEnd'), {
        'Content-Range': `bytes */${size}`,
      });
    }
    const start = range?.start ?? 0;
    const length = range ? range.end - range.start + 1 : size;
    if (range) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    headers.set('Content-Length', String(length));
    const body = request.method === 'HEAD' || length === 0 ? null : fileStream(file, start, length);
    return new Response(body, { status: range ? 206 : 200, headers });
  };
}
