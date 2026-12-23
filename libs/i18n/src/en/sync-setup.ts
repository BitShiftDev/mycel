import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const syncSetup: TranslationOf<typeof de>['syncSetup'] = {
  signIn: 'Sign in to GitHub',
  enterCode: 'Enter this code on GitHub and confirm it there. Mycel then continues automatically.',
  copyCode: 'Copy code and open GitHub',
  signInUnfinished: 'The sign-in was not completed.',
  newCode: 'Request a new code',
  requesting: 'Requesting …',
  requestingCode: 'Mycel is requesting a code from GitHub …',
  noCode: 'Mycel did not receive a code.',
  addressExample: 'https://github.com/name/notes',
  address: 'Address of the repository',
  noneYet: 'Don’t have one yet?',
  createRepository: 'Create a private repository on GitHub',
  leaveEmpty: 'Leave it empty there, without a README.',
  connect: 'Connect vault',
  whichRepository: 'Which Git repository should this vault sync with?',
  next: 'Next',
  checking: 'Checking …',
  checkingRepository: 'Mycel is checking the repository …',
  grantAccess: 'Grant access',
  grantAccessHint:
    'Mycel may not open “{{repo}}” yet. On GitHub, choose “Only select repositories” and then this repository. If the repository does not exist, cancel and check the address.',
  grantOnGitHub: 'Grant access on GitHub',
  checkAgain: 'Check again',
  target: '{{address}} (branch “{{branch}}”)',
  uploadTitle: 'Upload vault?',
  uploadText: 'The repository is empty. Mycel uploads all files of this vault to it.',
  mergeTitle: 'Merge vault?',
  mergeText:
    'The repository already contains files. Mycel downloads them into this vault and uploads what only exists here. Files with the same name but different content are both kept: your version in its place, the other one next to it as “(Konflikt, …)”.',
  privacy:
    'Anything listed in .gitignore stays here. Anyone who can open the repository can read your notes, so use a private one.',
  connectAndSync: 'Connect and sync',
  connecting: 'Connecting …',
};
