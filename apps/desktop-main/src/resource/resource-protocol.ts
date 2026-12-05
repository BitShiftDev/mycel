import { parseResourceUrl } from '@mycel/core';
import { constants } from 'node:fs';
import { open, realpath, stat, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import type { FsVaultAdapter } from '../vault/fs-vault-adapter';

/** Der offene Vault zu einer Kennung aus der URL; `null`, wenn keiner (mehr) offen ist. */
export type VaultLookup = (vaultId: string) => Pick<FsVaultAdapter, 'root' | 'resolve'> | null;

/** MIME-Typ je Endung; ohne ihn spielt Chromium Medien nicht ab und zeigt kein SVG. */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  '3gp': 'audio/3gpp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  pdf: 'application/pdf',
  md: 'text/markdown; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  canvas: 'application/json; charset=utf-8',
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  xhtml: 'application/xhtml+xml; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  wasm: 'application/wasm',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

/**
 * Typen, die als Dokument geladen eigene Skripte ausführen könnten. Eine HTML-Datei aus einem
 * fremden Vault, etwa in einem `iframe` eines Plugins, könnte sonst unter dem Ursprung des Vaults
 * alle seine Dateien lesen und verschicken (Bauplan 6.4).
 */
const ACTIVE_TYPES = /^(text\/html|application\/xhtml\+xml|application\/xml|image\/svg\+xml)/;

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
          if (bytesRead === 0) throw new Error(`"${file}" wurde beim Lesen kürzer.`);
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

/** Ob `target` unterhalb von `folder` liegt; beide absolut und ohne symbolische Links. */
function isInside(folder: string, target: string): boolean {
  const relative = path.relative(folder, target);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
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
      return refuse(405, 'Nur Lesen ist erlaubt.', { Allow: 'GET, HEAD' });
    }
    const target = parseResourceUrl(request.url);
    if (!target) return refuse(400, 'Ungültige Adresse.');
    const vault = lookup(target.vaultId);
    if (!vault) return refuse(404, 'Dieser Vault ist nicht geöffnet.');

    let file: string;
    let size: number;
    try {
      const [root, resolved] = await Promise.all([
        realpath(vault.root),
        realpath(vault.resolve(target.path)),
      ]);
      if (target.path !== '/' && !isInside(root, resolved)) {
        return refuse(403, `"${target.path}" führt aus dem Vault heraus.`);
      }
      const entry = await stat(resolved);
      if (!entry.isFile()) return refuse(404, `"${target.path}" ist keine Datei.`);
      file = resolved;
      size = entry.size;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'ENOTDIR') return refuse(404, `"${target.path}" fehlt.`);
      console.error(`Datei "${target.path}" lässt sich nicht ausliefern:`, error);
      return refuse(403, `"${target.path}" lässt sich nicht lesen.`);
    }

    const type =
      CONTENT_TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';
    const headers = new Headers({
      ...CORS_HEADERS,
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      // Ohne `?<mtime>`, etwa für versteckte Dateien, darf nichts Altes aus dem Cache kommen.
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (ACTIVE_TYPES.test(type)) headers.set('Content-Security-Policy', 'sandbox');

    const range = parseRange(request.headers.get('Range'), size);
    if (range === 'unsatisfiable') {
      return refuse(416, 'Bereich liegt hinter dem Dateiende.', {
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
