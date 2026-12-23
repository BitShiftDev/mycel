import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const attachments: TranslationOf<typeof de>['attachments'] = {
  addFailed: '“{{name}}” could not be added to the vault',
  noteClosed:
    '“{{path}}” is in the vault but not in the note, because the note has been closed in the meantime.',
  preview: '{{folder}} (for “{{path}}”)',
  exampleNote: '1st semester/Math/Note.md',
  vaultRoot: 'Vault root',
  title: 'Attachments',
  folder: 'Attachment folder',
  folderHint:
    'Images and other media that you paste or drag into a note go here. “./” stands for the note’s folder, “./Images” for a folder inside it, “/” for the vault root. {1}, {2} … insert the folders that contain the note: images/{1}/{2} separates by semester and subject.',
};
