/**
 * Medienarten, die die Leseansicht als `![[Datei]]` selbst zeigt, mit ihrem MIME-Typ. Der
 * Dateibaum zählt sie deshalb zu den Dateien, die Mycel versteht, auch ohne eigene Ansicht.
 */
export const IMAGE_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  avif: 'image/avif',
};
export const AUDIO_TYPES: Readonly<Record<string, string>> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  webm: 'audio/webm',
};
export const VIDEO_TYPES: Readonly<Record<string, string>> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
};

/** Ob Mycel Dateien mit dieser Endung (ohne Punkt) als Bild, Audio oder Video einbettet. */
export function isMediaExtension(extension: string): boolean {
  const key = extension.toLowerCase();
  return [IMAGE_TYPES, AUDIO_TYPES, VIDEO_TYPES].some((types) => Object.hasOwn(types, key));
}
