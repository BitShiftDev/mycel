import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const bookmarks: TranslationOf<typeof de>['bookmarks'] = {
  group: 'Group',
  groupNamed: 'group “{{title}}”',
  groupWithItems_one: 'group “{{title}}” with {{count, number}} item',
  groupWithItems_other: 'group “{{title}}” with {{count, number}} items',
  removed: 'Removed {{what}} from the bookmarks.',
  added: 'Added “{{title}}” to the bookmarks.',
  missing: '“{{path}}” no longer exists.',
  unsupported: 'Mycel cannot open this kind of bookmark yet.',
  removeActive: 'Remove bookmark for the active file',
  addActive: 'Bookmark the active file',
  newGroup: 'New group',
  groupName: 'Group name',
  bookmarkTitle: 'Bookmark title',
  gone: 'No longer exists',
  empty: 'No bookmarks yet.',
  emptyHint:
    'The button above bookmarks the active note; you can bookmark headings from the context menu of the outline.',
  loading: 'Loading bookmarks …',
  renameGroup: 'Rename group',
  changeTitle: 'Change title',
  takeOut: 'Take out of the group',
  moveInto: 'Move to “{{group}}”',
  removeGroup: 'Remove group',
};
