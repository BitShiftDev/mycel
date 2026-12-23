import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const errors: TranslationOf<typeof de>['errors'] = {
  wrongChannel: '"{{target}}.{{method}}" runs on the other channel.',
  cleanupFailed: '{{count, number}} cleanup step(s) failed.',
  commandExists: 'The command "{{id}}" is already registered.',
  viewTypeExists: 'The view type "{{type}}" is already registered.',
  extensionsTaken: 'The extension(s) {{extensions}} are already taken.',
  contributionExists: 'The contribution "{{id}}" is already registered.',
  splitMissing: 'There is no split "{{id}}".',
  noViewFor: 'There is no view for files with the extension “{{extension}}”.',
  tabGroupMissing: 'There is no tab group "{{id}}".',
  tabUnknown: 'The workspace does not know the tab "{{id}}".',
  trashRefused:
    'The system trash did not accept the item, so it stays as it is. Network drives and some systems have no trash; then it can only be removed in the file manager.',
  notFound: 'The item no longer exists. It may have been moved or deleted outside Mycel.',
  noPermission:
    'You do not have permission to do this. Check the access rights of the file or folder.',
  exists: 'There is already an item with this name at the destination.',
  folderNotEmpty: 'The folder is not empty.',
  diskFull: 'The disk is full. Free up some space and try again.',
  diskReadOnly: 'The disk is read-only.',
  busy: 'Another program is using the item right now. Close it and try again.',
  nameTooLong: 'The name or path is too long.',
  isFolder: 'This is a folder, but a file was expected.',
  notAFolder: 'Part of the path is not a folder.',
  tooManyFiles: 'Too many files are open at the same time. Close some tabs and try again.',
  otherDisk: 'The destination is on another disk.',
  unknown: 'An unknown error occurred.',
  codeBlockExists:
    'A renderer for code blocks in the language “{{language}}” is already registered.',
};
