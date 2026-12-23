import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const navigation: TranslationOf<typeof de>['navigation'] = {
  hideLeftSidebar: 'Hide left sidebar',
  showLeftSidebar: 'Show left sidebar',
  hideRightSidebar: 'Hide right sidebar',
  showRightSidebar: 'Show right sidebar',
  search: 'Search',
  new: 'New',
  waiting: '{{count, number}} waiting',
  allBookmarks: 'All bookmarks',
  allBookmarksCount: 'All {{count, number}} bookmarks',
  backInTrail: 'Back in the trail',
  forwardInTrail: 'Forward in the trail',
  contextEmpty: 'Open a file to see its map, outline, mentions and links here.',
  more: 'More',
};
