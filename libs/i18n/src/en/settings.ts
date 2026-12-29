import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const settings: TranslationOf<typeof de>['settings'] = {
  groupGeneral: 'General',
  groupEditor: 'Editor',
  groupFiles: 'Files',
  groupNotes: 'Notes and tasks',
  groupSync: 'Sync and backup',
  groupPlugins: 'Plugins',
  search: 'Search settings …',
  searchLabel: 'Search settings',
  empty: 'There are no settings.',
  tabFailed: 'This tab could not be shown: {{reason}}',
  moreHits: 'and {{count, number}} more',
  noHits: 'No setting matches “{{query}}”.',
  unreadTabs: 'The search finds a plugin’s settings once you have opened its tab.',
  tabSync: 'Sync',
  tabCommunityPlugins: 'Community plugins',
  result: 'Result: {{value}}',
};
