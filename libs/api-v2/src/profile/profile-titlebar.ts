import { t } from '@mycel/i18n';
import { addButton } from '../settings/setting-row';

/** Kopf einer Unterseite im Tab „Profil“: zurück zur Liste und der Titel. */
export function addTitlebar(parent: HTMLElement, title: string, onBack: () => void): void {
  const { ownerDocument: document } = parent;
  const titlebarEl = document.createElement('div');
  titlebarEl.className = 'mycel-setting-titlebar';
  addButton(titlebarEl, {
    text: t('common.back'),
    label: t('profile.backToList'),
    onClick: onBack,
  }).classList.add('mycel-setting-back');
  const titleEl = document.createElement('div');
  titleEl.className = 'setting-page-title';
  titleEl.textContent = title;
  titlebarEl.append(titleEl);
  parent.append(titlebarEl);
}
