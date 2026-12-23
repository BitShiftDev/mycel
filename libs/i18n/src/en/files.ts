import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const files: TranslationOf<typeof de>['files'] = {
  fileMissing: 'The file "{{path}}" is missing.',
  folderMissing: 'The folder "{{path}}" is missing.',
  shrankWhileReading: '"{{path}}" got shorter while it was being read.',
  readOnly: 'Only reading is allowed.',
  invalidAddress: 'Invalid address.',
  vaultNotOpen: 'This vault is not open.',
  outsideVault: '"{{path}}" leads out of the vault.',
  notAFile: '"{{path}}" is not a file.',
  missing: '"{{path}}" is missing.',
  unreadable: '"{{path}}" could not be read.',
  rangeBehindEnd: 'The range is past the end of the file.',
  unknownFormat: '{{path}} has an unknown format.',
  pathNotText: 'The path must be a text.',
  folderNotFound: 'The folder "{{path}}" does not exist.',
  noVault: 'No vault is open.',
  unknownMethod: 'Unknown vault method "{{method}}".',
  argumentsNotList: 'The arguments must be a list.',
  isFolder: '"{{path}}" is a folder; “Show in file manager” opens it.',
  isProgram:
    '"{{path}}" is a program or script. Mycel does not start those with a click; use “Show in file manager” to start it on purpose.',
  isExecutable:
    '"{{path}}" is executable and has no extension. Mycel does not start such files with a click; use “Show in file manager” to open it on purpose.',
  openFailed:
    '"{{path}}" could not be opened with the default app ({{reason}}). Is an app set up for this format on your system?',
  pathOutsideVault: 'The path "{{path}}" is outside the vault.',
  rootNotRenamable: 'The vault root cannot be renamed.',
  targetExists: 'The target "{{path}}" already exists.',
};
