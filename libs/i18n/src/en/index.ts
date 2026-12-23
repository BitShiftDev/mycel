import type { de } from '../de';
import type { TranslationOf } from '../translator';
import { about } from './about';
import { app } from './app';
import { appearance } from './appearance';
import { attachments } from './attachments';
import { bases } from './bases';
import { bookmarks } from './bookmarks';
import { canvas } from './canvas';
import { commandPalette } from './command-palette';
import { commands } from './commands';
import { common } from './common';
import { dailyNotes } from './daily-notes';
import { dialogs } from './dialogs';
import { editor } from './editor';
import { editorMenu } from './editor-menu';
import { errors } from './errors';
import { fileActions } from './file-actions';
import { fileRecovery } from './file-recovery';
import { fileTree } from './file-tree';
import { files } from './files';
import { find } from './find';
import { hotkeys } from './hotkeys';
import { imageViewer } from './image-viewer';
import { keys } from './keys';
import { links } from './links';
import { menu } from './menu';
import { navigation } from './navigation';
import { noteComposer } from './note-composer';
import { outline } from './outline';
import { pagePreview } from './page-preview';
import { panes } from './panes';
import { pluginUi } from './plugin-ui';
import { print } from './print';
import { properties } from './properties';
import { rendering } from './rendering';
import { search } from './search';
import { searchField } from './search-field';
import { session } from './session';
import { settings } from './settings';
import { spellcheck } from './spellcheck';
import { switcher } from './switcher';
import { sync } from './sync';
import { table } from './table';
import { tabs } from './tabs';
import { taskSettings } from './task-settings';
import { templates } from './templates';
import { views } from './views';
import { welcome } from './welcome';
import { wordCount } from './word-count';
import { workspaces } from './workspaces';

export const en: TranslationOf<typeof de> = {
  about,
  app,
  appearance,
  attachments,
  bases,
  bookmarks,
  canvas,
  commandPalette,
  commands,
  common,
  dailyNotes,
  dialogs,
  editor,
  editorMenu,
  errors,
  fileActions,
  fileRecovery,
  fileTree,
  files,
  find,
  hotkeys,
  imageViewer,
  keys,
  links,
  menu,
  navigation,
  noteComposer,
  outline,
  pagePreview,
  panes,
  pluginUi,
  print,
  properties,
  rendering,
  search,
  searchField,
  session,
  settings,
  spellcheck,
  switcher,
  sync,
  table,
  tabs,
  taskSettings,
  templates,
  views,
  welcome,
  wordCount,
  workspaces,
};
