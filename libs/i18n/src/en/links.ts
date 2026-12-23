import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const links: TranslationOf<typeof de>['links'] = {
  mentionedIn: 'Mentioned in',
  linkedMentions: 'Linked mentions',
  property: 'Property “{{name}}”',
  noBacklinks: 'No note links to “{{name}}”.',
  links: 'Links',
  noLinks: '“{{name}}” does not link to any file.',
  notCreated: 'Not created yet',
  goToDefinition: 'Go to the definition of [^{{id}}]',
  emptyFootnote: '(empty)',
  noReferenceInText: 'No reference in the text',
  withoutReference: 'no reference',
  noFootnotes:
    '“{{name}}” has no footnotes. Write [^1] in the text and [^1]: with the note below it.',
  missingFootnotes: 'References without a footnote',
  goToReference_one: 'Go to the reference',
  goToReference_other: 'Go to the next of {{count, number}} references',
};
