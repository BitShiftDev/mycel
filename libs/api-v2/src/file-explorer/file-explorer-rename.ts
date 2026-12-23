import { t } from '@mycel/i18n';
import type { FileExplorerItem } from './file-explorer-item';

export interface InlineRenameOptions {
  /** Der Name, wie die Zeile ihn zeigt (Notizen ohne `.md`). */
  readonly value: string;
  /** Wie viele Zeichen am Anfang vorab markiert sind: der Name ohne Endung. */
  readonly selectLength: number;
  /** Warum `value` nicht geht; `null`, wenn er geht. */
  readonly problem: (value: string) => string | null;
  /** Gültiger, geänderter Name; das Eingabefeld ist dann schon wieder weg. */
  readonly commit: (value: string) => void;
  /** Abbruch oder unveränderter Name; `problem` ist gesetzt, wenn der Name ungültig war. */
  readonly cancel: (problem: string | null) => void;
}

/**
 * Ersetzt den Namen einer Zeile durch ein Eingabefeld (Bauplan 9.1, Punkt 6). Eingabe bestätigt,
 * Escape bricht ab; ein Klick daneben übernimmt einen gültigen Namen und verwirft einen
 * ungültigen. Solange der Name nicht geht, steht der Grund in Klartext unter der Zeile und das
 * Feld bleibt offen. Liefert eine Funktion, die das Feld ohne Wirkung entfernt.
 */
export function startInlineRename(
  item: FileExplorerItem,
  options: InlineRenameOptions,
): () => void {
  const { selfEl, innerEl } = item;
  const document = selfEl.ownerDocument;
  const inputEl = document.createElement('input');
  inputEl.className = 'nav-rename-input';
  inputEl.type = 'text';
  inputEl.spellcheck = false;
  inputEl.value = options.value;
  inputEl.setAttribute('aria-label', t('fileActions.newName'));
  const errorEl = document.createElement('div');
  errorEl.className = 'nav-rename-error';
  errorEl.setAttribute('role', 'alert');
  errorEl.hidden = true;

  const wasDraggable = selfEl.draggable;
  // Ein ziehbares Elternelement ließe in Chromium keinen Text im Feld markieren.
  selfEl.draggable = false;
  selfEl.classList.add('is-renaming');
  innerEl.hidden = true;
  selfEl.append(inputEl);
  selfEl.after(errorEl);

  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    inputEl.remove();
    errorEl.remove();
    innerEl.hidden = false;
    selfEl.classList.remove('is-renaming');
    selfEl.draggable = wasDraggable;
  };

  const check = (): string | null => {
    const value = inputEl.value;
    const problem = value === options.value ? null : options.problem(value);
    errorEl.hidden = problem === null;
    errorEl.textContent = problem ?? '';
    inputEl.toggleAttribute('aria-invalid', problem !== null);
    return problem;
  };

  const submit = (): void => {
    const problem = check();
    if (problem !== null) return;
    const value = inputEl.value;
    finish();
    if (value === options.value) options.cancel(null);
    else options.commit(value);
  };

  inputEl.addEventListener('input', check);
  inputEl.addEventListener('keydown', (event) => {
    // Die Tasten gehören dem Feld, nicht dem Baum und nicht den Kürzeln der App.
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish();
      options.cancel(null);
    }
  });
  inputEl.addEventListener('blur', () => {
    if (finished) return;
    const problem = check();
    if (problem === null) {
      submit();
      return;
    }
    finish();
    options.cancel(problem);
  });
  for (const type of ['click', 'dblclick', 'mousedown', 'contextmenu'] as const) {
    inputEl.addEventListener(type, (event) => event.stopPropagation());
  }

  inputEl.focus();
  inputEl.setSelectionRange(0, Math.min(options.selectLength, options.value.length));
  return finish;
}
