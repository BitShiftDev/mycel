const IMAGES = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'bmp']);

/** Icon zur Endung einer Datei, klein geschrieben. */
export function fileIcon(extension: string): string {
  if (extension === 'md') return 'file-text';
  if (extension === 'pdf') return 'file-pdf';
  return IMAGES.has(extension) ? 'image' : 'file';
}
