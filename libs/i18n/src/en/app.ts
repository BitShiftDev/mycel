import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const app: TranslationOf<typeof de>['app'] = {
  undo: 'Undo',
  reportError: 'Report a problem …',
  dismissError: 'Dismiss message',
  vaultsDesktopOnly: 'Vaults can only be opened in the desktop app.',
  vaultOpenFailed: 'Could not open the vault: {{reason}}',
};
