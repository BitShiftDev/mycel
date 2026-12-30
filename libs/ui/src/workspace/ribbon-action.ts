import type { Disposable, Workbench } from '@mycel/api-v2';

export interface RibbonActionOptions {
  icon: string;
  label: string;
  /** Befehl, dessen Standardkürzel der Tooltip nennt (`data-tooltip-command`). */
  commandId?: string;
  /** Zusätzliche Klassen (durch Leerzeichen getrennt), etwa für Knöpfe am unteren Ende der Leiste. */
  className?: string;
  run: (event: MouseEvent | KeyboardEvent) => void;
}

/**
 * Knopf in der Ribbon-Leiste für eine eigene Funktion, mit derselben Struktur wie
 * `addRibbonIcon` der Plugin-API (`side-dock-ribbon-action`), bedienbar mit Maus und Tastatur.
 */
export function addRibbonAction(workbench: Workbench, options: RibbonActionOptions): Disposable {
  return createRibbonAction(workbench, options).disposable;
}

/** Wie {@link addRibbonAction}, für Knöpfe, deren Beschriftung sich ändert. */
export function createRibbonAction(
  workbench: Workbench,
  options: RibbonActionOptions,
): { readonly el: HTMLElement; readonly disposable: Disposable } {
  const el = workbench.document.createElement('div');
  // `mycel-ribbon-own` trennt in der neuen Oberfläche Mycels Knöpfe („Mehr“) von denen der Plugins.
  el.className = 'side-dock-ribbon-action clickable-icon mycel-ribbon-own';
  if (options.className) el.classList.add(...options.className.split(' '));
  el.setAttribute('role', 'button');
  el.setAttribute('tabindex', '0');
  el.setAttribute('aria-label', options.label);
  el.setAttribute('data-tooltip-position', 'right');
  if (options.commandId) el.setAttribute('data-tooltip-command', options.commandId);
  const icon = workbench.icons.createElement(workbench.document, options.icon);
  if (icon) el.append(icon);
  el.addEventListener('click', (event) => options.run(event));
  el.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    options.run(event);
  });
  return { el, disposable: workbench.addRibbonItem(el) };
}
