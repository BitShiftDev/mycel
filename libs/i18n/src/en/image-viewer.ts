import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const imageViewer: TranslationOf<typeof de>['imageViewer'] = {
  image: 'Image',
  tools: 'Image tools',
  previous: 'Previous image (←)',
  next: 'Next image (→)',
  toggleSize: 'Actual size or fit (1, 0)',
  zoomOut: 'Zoom out (−)',
  zoomIn: 'Zoom in (+)',
  fit: 'Fit (0)',
  titleNamed: 'Image viewer: {{name}}',
  position: '{{index}} of {{total}}',
};
