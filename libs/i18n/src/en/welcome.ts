import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const welcome: TranslationOf<typeof de>['welcome'] = {
  back: 'Welcome back.',
  tagline: 'Your notes stay Markdown files in a folder, the vault.',
  recent: 'Recently opened',
  justNow: 'just now',
  missingFolder: 'Folder not found. Remove it from the list or make the folder available again.',
  opening: 'Opening …',
  openingVault: 'Opening vault …',
  openingNamed: 'Opening “{{name}}” …',
  openRecent: 'Open',
  forget: 'Remove',
  forgetNamed: 'Remove “{{name}}” from the list',
  forgetHint: 'Remove from the list (the folder stays)',
  forgotten: 'Removed “{{name}}” from the list.',
  restoreFailed: 'Could not restore the entry: {{reason}}',
  open: 'Open vault …',
  openText: 'A folder with Markdown files, or an existing vault.',
  create: 'Create new vault …',
  createNamed: 'New vault with “{{name}}” …',
  createText: 'Creates an empty folder.',
  factMarkdown: 'Plain Markdown, your files stay yours',
  factPlugins: 'Compatible with Obsidian plugins',
  factGraph: 'Graph and canvas built in',
  factLocal: 'Runs locally, even offline',
};
