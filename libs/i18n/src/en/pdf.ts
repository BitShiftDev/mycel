import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const pdf: TranslationOf<typeof de>['pdf'] = {
  quoteLabel: '{{name}}, p. {{page}}',
  quoteCopied: 'Quote copied. Open a note next to the PDF and quotes will go straight there.',
  quoted: 'Quoted in “{{name}}”.',
  undoFailed: 'Undo failed.',
  pageFailed: 'Page {{page}} could not be displayed.',
  quoteHint: 'Insert as a quote with page number into the note next to it',
  quote: 'Quote',
  wrongPassword: 'The password is wrong. Please try again:',
  askPassword: 'This file is protected with a password:',
  loading: 'Loading PDF …',
  pageWidth: 'Page width',
  wholePage: 'Whole page',
  tools: 'PDF tools',
  page: 'Page',
  ofPages: 'of {{count, number}}',
  noFile: 'No file is open.',
  notOpen: 'No PDF file is open.',
  pagesOf: 'Pages of {{name}}',
  selectFirst: 'Select some text in the PDF first.',
  quoteFailed: 'The quote could not be inserted.',
  noClipboard: 'The clipboard is not available.',
  copied: 'Copied: {{link}}',
  copyFailed: 'The link could not be copied: {{link}}',
  damaged: 'It is not a readable PDF or it is damaged.',
};
