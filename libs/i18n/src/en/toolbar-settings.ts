import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const toolbarSettings: TranslationOf<typeof de>['toolbarSettings'] = {
  title: 'Formatting toolbar',
  show: 'Show toolbar',
  showHint:
    'Formatting buttons on every note you edit. Everything on this page applies to all vaults on this device.',
  position: 'Position',
  positionHint:
    'A floating toolbar appears only when text is selected, right next to it. Escape hides it.',
  top: 'Fixed above the note',
  bottom: 'Fixed below the note',
  floating: 'Floating at the selected text',
  presets: 'Presets',
  presetsHint:
    '“Slim” shows only the essentials, “Everything” shows every button. Both restore the original order.',
  slim: 'Slim',
  all: 'Everything',
  buttons: 'Buttons',
  buttonsHint:
    'To reorder, drag the handle, or select it and press the up or down arrow key. In narrow windows, whatever does not fit moves to “More”.',
  addSeparator: 'Add separator',
  separator: 'Separator',
  removeSeparator: 'Remove separator at position {{position, number}}',
  move: 'Move “{{name}}”',
  moved: '“{{name}}” is now at position {{position, number}} of {{count, number}}.',
  showButton: 'Show “{{name}}”',
  preview: 'Preview: {{buttons}}',
  previewEmpty: 'No button is turned on, so no toolbar appears.',
  reset: 'Reset',
  resetHint: 'Toolbar on, fixed above the note, with all buttons in the original order.',
  presetApplied: 'Applied the “{{name}}” preset.',
  wasReset: 'Formatting toolbar reset.',
};
