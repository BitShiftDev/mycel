import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const tabs: TranslationOf<typeof de>['tabs'] = {
  newTab: 'New tab',
  noFile: 'No file is open.',
  viewMissing: 'View not available',
  viewMissingNamed: 'The view “{{type}}” is not available.',
  vaultCreated: 'Your vault is ready.',
  noteIsMarkdown: 'Every note becomes a Markdown file in the vault folder.',
  vaultEmpty: 'The vault is still empty.',
  noFileHint: 'Create a note or open an existing one.',
  closeNamed: 'Close tab “{{title}}”',
  pinned: 'Pinned',
  searchFiles: 'Search files …',
  searchCommands: 'Search commands …',
  noteFailed: 'Could not create the note',
  windowFailed: 'The window could not be opened, so its tabs were closed.',
  windowNotOpened: 'The window could not be opened.',
  noFileTitle: 'No file',
  diagram: 'Diagram',
};
