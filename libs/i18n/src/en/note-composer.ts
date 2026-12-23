import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const noteComposer: TranslationOf<typeof de>['noteComposer'] = {
  relinked_one: 'Updated links in {{count, number}} note.',
  relinked_other: 'Updated links in {{count, number}} notes.',
  templateHint: 'Can use {{placeholders}}; leave empty for none.',
  dialogFailed: 'Could not open the dialog',
  mergeFailed: 'Could not merge the notes',
  merged: 'Merged “{{source}}” into “{{target}}”.',
  extractFailed: 'Could not extract the text',
  noteChanged: 'The note has changed.',
  extracted: 'Extracted to “{{name}}”.',
  mergeWith: 'Merge with another note …',
  extract: 'Extract selection',
  replacement: 'In place of the selection',
  replacementHint: 'What stays in the original note after extracting.',
  replacementLink: 'Link to the note',
  replacementEmbed: 'Embed of the note',
  replacementNone: 'Nothing',
  template: 'Template for extracted notes',
  templateExample: 'e.g. Templates/Extract',
};
