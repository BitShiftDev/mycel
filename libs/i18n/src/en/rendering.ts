import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const rendering: TranslationOf<typeof de>['rendering'] = {
  notCreated: '“{{path}}” has not been created yet.',
  alreadyEmbedded: '“{{name}}” is already embedded here.',
  sectionMissing: 'There is no “{{section}}” in “{{name}}”.',
  mathFailed: 'The formula could not be displayed.',
  drawingDiagram: 'Drawing diagram …',
  diagramFailed: 'The diagram could not be drawn: {{reason}}',
  pdfFailed: 'PDF.js could not be started.',
  loadFailed: '“{{url}}” could not be loaded. Is the installation complete?',
};
