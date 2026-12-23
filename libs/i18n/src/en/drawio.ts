import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const drawio: TranslationOf<typeof de>['drawio'] = {
  invalid: 'The file is not a valid diagram.',
  empty: 'The file does not contain a diagram.',
  drawFailed: 'The diagram could not be drawn.',
  notOpen: 'No diagram is open.',
  openInDefaultApp: 'Open in default app',
  tools: 'Diagram tools',
  fitWidth: 'Fit to width',
  diagramNamed: 'Diagram {{name}}',
  unknownShapes: 'Mycel does not know some shapes and shows them as rectangles: {{shapes}}',
  fitted: 'Fitted',
};
