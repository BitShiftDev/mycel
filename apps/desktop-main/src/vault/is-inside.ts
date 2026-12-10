import path from 'node:path';

/**
 * `true`, wenn `target` echt in `folder` liegt (nicht der Ordner selbst). Beide Pfade sind
 * absolut und, wo Links zählen, schon mit `realpath` aufgelöst.
 */
export function isInside(folder: string, target: string): boolean {
  const relative = path.relative(folder, target);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}
