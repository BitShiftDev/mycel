import type { Disposable, Workbench } from '@mycel/api-v2';

export interface StatusBarButton {
  readonly el: HTMLElement;
  readonly disposable: Disposable;
}

/**
 * Klickbarer Eintrag in der Statusleiste (`.status-bar-item`), bedienbar mit Maus und Tastatur;
 * anfangs verborgen. `pointerdown` nimmt dem Editor nicht die Auswahl.
 */
export function addStatusBarButton(
  workbench: Workbench,
  className: string,
  run: () => void,
): StatusBarButton {
  const el = workbench.document.createElement('button');
  el.type = 'button';
  el.className = `status-bar-item mod-clickable ${className}`;
  el.hidden = true;
  el.addEventListener('pointerdown', (event) => event.preventDefault());
  el.addEventListener('click', () => run());
  return { el, disposable: workbench.addStatusBarItem(el) };
}
