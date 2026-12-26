import { Keymap, type Disposable } from '@mycel/api-v2';
import type { App } from './app';

/** Anfang der Adressen, die `app.getObsidianUrl` vergibt. Das System kennt das Schema nicht. */
const FILE_URL = 'mycel://open?';

/** Adresse einer Datei im Vault. Excalidraw schreibt sie beim Export in verlinkte Elemente. */
export function fileUrl(vaultName: string, path: string): string {
  return `${FILE_URL}vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(path)}`;
}

/** Pfad aus einer Adresse von {@link fileUrl}; `null` bei anderen Adressen und anderen Vaults. */
function pathFromFileUrl(url: string, vaultName: string): string | null {
  if (!url.startsWith(FILE_URL)) return null;
  const query = new URLSearchParams(url.slice(FILE_URL.length));
  return query.get('vault') === vaultName ? query.get('file') : null;
}

/**
 * Öffnet Dateien bei Klicks auf solche Adressen, etwa auf ein verlinktes Element in einer
 * eingebetteten Zeichnung. Mit Strg oder Cmd öffnet ein neuer Tab. Der Klick wird vor der
 * Einbettung abgefangen, die sonst die Zeichnung öffnete.
 */
export function openFileUrls(app: App, document: Document): Disposable {
  const onClick = (event: MouseEvent) => {
    const link = (event.target as Element | null)?.closest?.('a');
    // In SVG heißt das Attribut teils noch `xlink:href`.
    const url = link?.getAttribute('href') ?? link?.getAttribute('xlink:href');
    const path = url ? pathFromFileUrl(url, app.vault.getName()) : null;
    if (path === null) return;
    event.preventDefault();
    event.stopPropagation();
    app.workspace
      .openLinkText(path, '', Keymap.isModEvent(event))
      .catch((error: unknown) => console.error(`„${path}“ ließ sich nicht öffnen:`, error));
  };
  document.addEventListener('click', onClick, true);
  return { dispose: () => document.removeEventListener('click', onClick, true) };
}
