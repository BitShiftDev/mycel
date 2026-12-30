import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const mobile: TranslationOf<typeof de>['mobile'] = {
  bar: 'Navigation',
  menu: 'Menu',
  context: 'Context',
  commands: 'Commands',
  done: 'Done',
  undo: 'Undo',
  redo: 'Redo',
  indent: 'Indent',
  outdent: 'Outdent',
  addFiles: 'Add files',
  share: 'Share …',
  shareFailed: 'Sharing failed',
  openInOtherApp: 'Open in another app',
  shareFile: 'Share file',
  onLeave: 'Upload when leaving',
  onLeaveHint:
    'When you switch to another app, Mycel uploads your latest changes right away. If turned off, they go along with the next sync.',
  getVault:
    'This vault is empty. If your notes are already in a Git repository, for example on GitHub, Mycel can fetch them.',
  connect: 'Connect …',
  noSsh:
    'On a phone, Mycel only reaches a repository via https://. Enter that address under “Settings → Sync”; for GitHub, Mycel signs in by itself.',
  loginRefused:
    'The server refused the sign-in. Sign in to GitHub under “Settings → Sync”. Mycel cannot sign in to other servers on a phone yet.',
  closeDrawer: 'Close sidebar',
};
