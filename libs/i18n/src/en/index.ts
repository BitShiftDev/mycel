import type { de } from '../de';
import type { TranslationOf } from '../translator';
import { about } from './about';
import { app } from './app';
import { appearance } from './appearance';
import { attachments } from './attachments';
import { bases } from './bases';
import { canvas } from './canvas';
import { commandPalette } from './command-palette';
import { commands } from './commands';
import { common } from './common';
import { dailyNotes } from './daily-notes';
import { dialogs } from './dialogs';
import { editorMenu } from './editor-menu';
import { errors } from './errors';
import { fileRecovery } from './file-recovery';
import { fileTree } from './file-tree';
import { files } from './files';
import { hotkeys } from './hotkeys';
import { keys } from './keys';
import { menu } from './menu';
import { navigation } from './navigation';
import { noteComposer } from './note-composer';
import { pagePreview } from './page-preview';
import { pluginUi } from './plugin-ui';
import { print } from './print';
import { searchField } from './search-field';
import { settings } from './settings';
import { spellcheck } from './spellcheck';
import { switcher } from './switcher';
import { sync } from './sync';
import { tabs } from './tabs';
import { taskSettings } from './task-settings';
import { templates } from './templates';
import { views } from './views';
import { welcome } from './welcome';
import { workspaces } from './workspaces';

export const en: TranslationOf<typeof de> = {
  about,
  app,
  appearance,
  attachments,
  bases,
  canvas,
  commandPalette,
  commands,
  common,
  dailyNotes,
  dialogs,
  editorMenu,
  errors,
  fileRecovery,
  fileTree,
  files,
  hotkeys,
  keys,
  menu,
  navigation,
  noteComposer,
  pagePreview,
  pluginUi,
  print,
  searchField,
  settings,
  spellcheck,
  switcher,
  sync,
  tabs,
  taskSettings,
  templates,
  views,
  welcome,
  workspaces,
};
