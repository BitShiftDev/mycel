import { currentWorkbench } from './app-context';

/** Wo ein Tooltip erscheint, wie `TooltipPlacement` in `obsidian.d.ts`. */
export type TooltipPlacement = 'bottom' | 'right' | 'left' | 'top';

export interface TooltipOptions {
  placement?: TooltipPlacement;
  classes?: string[];
  gap?: number;
  delay?: number;
}

/**
 * Setzt den Tooltip eines Elements. Wie die Bedienelemente nutzt Mycel dafür `aria-label`;
 * Position und Verzögerung stehen in `data-tooltip-*`, damit Themes sie lesen können.
 */
export function setTooltip(el: HTMLElement, tooltip: string, options: TooltipOptions = {}): void {
  if (tooltip === '') {
    el.removeAttribute('aria-label');
    return;
  }
  el.setAttribute('aria-label', tooltip);
  if (options.placement) el.setAttribute('data-tooltip-position', options.placement);
  if (options.delay !== undefined) el.setAttribute('data-tooltip-delay', String(options.delay));
  if (options.classes?.length) el.setAttribute('data-tooltip-classes', options.classes.join(' '));
}

/**
 * Zeigt sofort einen Tooltip über dem Element (`displayTooltip`, seit API 1.8.7), etwa aus einem
 * eigenen `mouseenter`-Handler. Er geht wie jeder Tooltip beim Verlassen des Elements; für
 * Tooltips beim Überfahren ist {@link setTooltip} gedacht.
 */
export function displayTooltip(
  newTargetEl: HTMLElement,
  content: string | DocumentFragment,
  options: TooltipOptions = {},
): void {
  currentWorkbench().tooltips.display(newTargetEl, content, {
    ...(options.placement ? { placement: options.placement } : {}),
    ...(options.classes ? { classes: options.classes } : {}),
    ...(options.gap === undefined ? {} : { gap: options.gap }),
  });
}
