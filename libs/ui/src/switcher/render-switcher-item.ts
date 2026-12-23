import { t } from '@mycel/i18n';
import { renderMatches, type IconRegistry } from '@mycel/api-v2';
import type { SwitcherItem } from './switcher-ranking';

/** Zeichnet eine Datei, einen Alias oder „neu anlegen“; Quick Switcher und Suchfeld teilen das. */
export function renderSwitcherItem(item: SwitcherItem, el: HTMLElement, icons: IconRegistry): void {
  const document = el.ownerDocument;
  el.classList.add('mod-complex');
  const contentEl = document.createElement('div');
  contentEl.className = 'suggestion-content';
  const titleEl = document.createElement('div');
  titleEl.className = 'suggestion-title';
  contentEl.append(titleEl);
  el.append(contentEl);

  switch (item.kind) {
    case 'file': {
      const offset = item.folder === '' ? 0 : item.folder.length + 1;
      renderMatches(titleEl, item.title, item.match.matches, -offset);
      if (item.folder !== '') {
        const noteEl = document.createElement('div');
        noteEl.className = 'suggestion-note';
        renderMatches(noteEl, item.folder, item.match.matches);
        contentEl.append(noteEl);
      }
      break;
    }
    case 'alias': {
      el.classList.add('mod-alias');
      renderMatches(titleEl, item.alias, item.match.matches);
      const noteEl = document.createElement('div');
      noteEl.className = 'suggestion-note';
      noteEl.textContent = item.path;
      contentEl.append(noteEl);
      const auxEl = document.createElement('div');
      auxEl.className = 'suggestion-aux';
      const flairEl = document.createElement('span');
      flairEl.className = 'suggestion-flair';
      flairEl.setAttribute('aria-label', 'Alias');
      const icon = icons.createElement(document, 'corner-down-right');
      if (icon) flairEl.append(icon);
      auxEl.append(flairEl);
      el.append(auxEl);
      break;
    }
    case 'create':
      el.classList.add('mod-create');
      titleEl.textContent = t('switcher.createNamed', { name: item.name });
      break;
  }
}
