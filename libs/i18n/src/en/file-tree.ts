import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const fileTree: TranslationOf<typeof de>['fileTree'] = {
  hidden_one: 'One file hidden.',
  hidden_other: '{{count, number}} files hidden.',
  formatHidden_one: 'One file, hidden.',
  formatHidden_other: '{{count, number}} files, hidden.',
  formatShown_one: 'One file, visible.',
  formatShown_other: '{{count, number}} files, visible.',
  title: 'File tree',
  renameFromHeading: 'File name follows the first heading',
  renameFromHeadingHint:
    'When you change the first line of a note (`# Title`), the file is renamed to match after a short pause, and links in other notes follow. The other way round, renaming in the file tree changes the first heading if it matched the old name. Opening and loading never rename anything; if the name is taken, it stays, and a message tells you why.',
  supported: 'Supported formats',
  noneSupported: 'The vault has no files yet that Mycel can open.',
  supportedHint: 'Always visible, because Mycel or a plugin opens them: {{formats}}.',
  showAll: 'Show all files',
  showAllHint:
    'Shows every file in the vault, including formats without a view in Mycel or a loaded plugin. A click opens them with your system’s default app; Mycel never starts programs or scripts.',
  otherFormats: 'Other file formats',
  showFormat: 'Show {{format}} in the file tree',
  onlySupported: 'The vault only has files that Mycel can open.',
  othersAllShown:
    'Formats in the vault without a view in Mycel; a click opens them with the default app. While “Show all files” is on, all of them appear in the file tree.',
  noneHidden: 'No file is hidden.',
  othersHint:
    'Formats in the vault without a view in Mycel; a click opens them with the default app. The ones you turn on appear in the file tree. {{hidden}}',
  noFiles: 'No files in the vault.',
};
