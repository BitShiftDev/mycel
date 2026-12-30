/** MIME-Typ je Endung; ohne ihn spielt der Browser Medien nicht ab und zeigt kein SVG. */
export const CONTENT_TYPES: Readonly<Record<string, string>> = {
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

/** Typ einer Datei nach ihrer Endung. */
export function contentTypeOf(file: string): string {
  const extension = /[^/\\]\.([^./\\]+)$/.exec(file)?.[1]?.toLowerCase() ?? '';
  return Object.hasOwn(CONTENT_TYPES, extension)
    ? CONTENT_TYPES[extension]!
    : 'application/octet-stream';
}

/** Ob ein Dokument dieses Typs nur eingesperrt laden darf (`Content-Security-Policy: sandbox`). */
export function isActiveContent(type: string): boolean {
  return ACTIVE_TYPES.test(type);
}
