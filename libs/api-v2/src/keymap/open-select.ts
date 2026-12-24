import { type Disposable, toDisposable } from '../lifecycle/disposable';

/**
 * Hält die aufgeklappte Liste eines Auswahlfelds für den Rest der Seite unsichtbar.
 *
 * Die Liste gehört zur Seite, damit sie die Farbrollen nutzt (`select.css`, Bauplan 7), und der
 * Fokus liegt solange auf einer `option`. Ansichten und Plugins rechnen aber mit der Liste des
 * Systems, von der sie nichts mitbekommen:
 *
 * - Tasten bleiben in der Liste. Sonst schlösse Escape zugleich den Dialog dahinter, und Pfeiltasten
 *   blätterten im PDF. Chromium bedient die Liste danach trotzdem.
 * - Bei einer Wahl liegt der Fokus schon vor `change` wieder auf dem Feld. Einstellungen, die sich
 *   dann neu zeichnen, merken sich das fokussierte Bedienelement und fänden sonst die `option`.
 */
export function isolateOpenSelects(document: Document): Disposable {
  const onKeydown = (event: KeyboardEvent) => {
    if ((event.target as Element | null)?.nodeName === 'OPTION') event.stopPropagation();
  };
  // `input` kommt unmittelbar vor `change`.
  const onInput = ({ target }: Event) => {
    const field = target as HTMLElement | null;
    if (field?.nodeName !== 'SELECT' || field === document.activeElement) return;
    if (field.contains(document.activeElement)) field.focus({ preventScroll: true });
  };
  document.addEventListener('keydown', onKeydown, true);
  document.addEventListener('input', onInput, true);
  return toDisposable(() => {
    document.removeEventListener('keydown', onKeydown, true);
    document.removeEventListener('input', onInput, true);
  });
}
