import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const searchField: TranslationOf<typeof de>['searchField'] = {
  allHits_one: 'Show all matches in this file',
  allHits_other: 'Show all matches in {{count, number}} files',
  readingPdfs_one: 'Mycel is still reading a PDF, so matches in it may be missing.',
  readingPdfs_other:
    'Mycel is still reading {{count, number}} PDFs, so matches in them may be missing.',
  all: 'All',
  notes: 'Notes',
  folders: 'Folders',
  commands: 'Commands',
  recent: 'Recent',
  inName: 'In names',
  inNotes: 'In notes',
  searchIn: 'Search in',
  narrow: 'Narrow down',
  pdfPage: '{{title}}, page {{page}}',
  openFailed: 'Could not open it',
  nothingFound: 'Mycel found nothing for this.',
  stillReading: 'Mycel is still reading your notes, so matches in text may be missing.',
  placeholderAll: 'Search files, text and commands …',
  placeholderNotes: 'Search notes …',
  placeholderPdfs: 'Search PDFs …',
  placeholderFolders: 'Search folders …',
};
