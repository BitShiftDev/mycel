import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const colorRoles: TranslationOf<typeof de>['colorRoles'] = {
  hint: 'All roles that themes and snippets can override, with the value they have right now. Switch between light and dark or load a theme, and the page follows right away.',
  filterPlaceholder: 'Filter by role or value',
  filter: 'Filter roles',
  count_one: '{{count, number}} role',
  count_other: '{{count, number}} roles',
  legibility: 'Legibility',
  textOnSurfaces: 'Text on the main surfaces',
  onSurface: 'on {{surface}}',
  noneMatching: 'No role matches “{{filter}}”.',
  surfaces: 'Surfaces',
  text: 'Text',
  controls: 'Controls',
  editorAndCode: 'Editor and code',
  views: 'Views',
  own: 'Own roles (Mycel)',
  palette: 'Base palette',
  other: 'Other',
};
