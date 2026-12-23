import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const workspaces: TranslationOf<typeof de>['workspaces'] = {
  active: '{{name}} (active)',
  load: 'Load workspace …',
  none: 'No workspace found.',
  saved: 'Saved workspace “{{name}}”.',
  overwritten: 'Overwrote workspace “{{name}}”.',
  saveFailed: 'Could not save the workspace',
  loadFailed: 'Could not load workspace “{{name}}”',
  loaded: 'Loaded workspace “{{name}}”.',
  deleted: 'Deleted workspace “{{name}}”.',
  deleteFailed: 'Could not delete the workspace',
  dialogFailed: 'Could not load the dialog',
  title: 'Workspaces',
  manageNamed: 'Workspace “{{name}}” – manage',
  name: 'Name for the current layout',
  empty: 'Nothing saved yet. A workspace remembers tabs, splits, sidebars and windows.',
  loadEntry: 'Load',
  overwrite: 'Overwrite',
  newName: 'New name',
  newNameFor: 'New name for {{name}}',
  nameTaken: '“{{name}}” already exists.',
  nameEmpty: 'The name cannot be empty.',
  nameMissing: 'The workspace needs a name.',
  fileUnreadable: '{{path}} is unreadable. Please repair or remove the file.',
};
