import { t } from '@mycel/i18n';
import { addButton } from '../settings/setting-row';

export interface TitlebarOptions {
  readonly title: string;
  /** Sagt Screenreadern, wohin „Zurück“ führt. */
  readonly backLabel: string;
  readonly onBack: () => void;
}

/** Kopf einer Unterseite im Tab „Profil“: zurück zur Liste und der Titel. */
export function addTitlebar(
  parent: HTMLElement,
  { title, backLabel, onBack }: TitlebarOptions,
): void {
  const { ownerDocument: document } = parent;
  const titlebarEl = document.createElement('div');
  titlebarEl.className = 'mycel-setting-titlebar';
  addButton(titlebarEl, {
    text: t('common.back'),
    label: backLabel,
    onClick: onBack,
  }).classList.add('mycel-setting-back');
  const titleEl = document.createElement('div');
  titleEl.className = 'setting-page-title';
  titleEl.textContent = title;
  titlebarEl.append(titleEl);
  parent.append(titlebarEl);
}
