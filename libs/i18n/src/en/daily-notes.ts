import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const dailyNotes: TranslationOf<typeof de>['dailyNotes'] = {
  title: 'Daily notes',
  dateFormat: 'Date format',
  dateFormatHint: 'File name of the daily note in Moment.js format; “/” creates subfolders.',
  folder: 'Folder for new notes',
  folderHint: 'Leave empty for the top folder of the vault.',
  folderExample: 'e.g. Journal',
  template: 'Template',
  templateHint: 'Path of the template for new daily notes, with or without “.md”.',
  templateExample: 'e.g. Templates/Day',
  openOnStart: 'Open on startup',
  openOnStartHint: 'Opens today’s note when the vault opens.',
};
