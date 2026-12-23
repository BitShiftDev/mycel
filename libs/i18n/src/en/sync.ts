import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const sync: TranslationOf<typeof de>['sync'] = {
  action: 'Sync',
  hint: 'Sync with your other devices.',
  nowAutomatic: 'This vault now syncs automatically.',
  pending: 'Changes pending',
  pendingHint: 'Mycel uploads them once you pause writing. Click to sync right away.',
  paused: 'Sync paused',
  pausedHint: 'The vault now goes to {{address}} (branch “{{branch}}”). Click to confirm this.',
  running: 'Syncing …',
  runningHint: 'Sync is in progress.',
  nothingSynced: '{{reason}} Nothing was synced.',
  confirmTitle: 'Sync this vault?',
  confirmText:
    'Mycel uploads all files of this vault to {{address}} (branch “{{branch}}”) and downloads the changes from your other devices. Anything listed in .gitignore stays here. This also runs programs that are set in the Git configuration of this folder, so only confirm this for vaults you trust. Mycel asks only once for this destination.',
  offerAutomatic:
    'Should this vault sync automatically from now on? Mycel then syncs when you open it, when you pause writing and before you quit.',
  turnOn: 'Turn on',
  notNow: 'Not now',
  offline: 'Offline',
  offlineHint: 'Mycel syncs as soon as the server can be reached. Click to try now.',
  notSynced: 'Not synced',
  clickToRetry: '{{reason}} Click to try again.',
  failed: 'Sync failed. {{reason}}',
  removeLock: 'Remove lock',
  syncedAt: 'Synced at {{time}}',
  clickToRepeat: '{{report}} Click to sync again.',
  compare: 'Compare',
  upToDate: 'Everything is up to date.',
  result: 'Synced: {{parts}}.',
  uploaded_one: '{{count, number}} file uploaded',
  uploaded_other: '{{count, number}} files uploaded',
  received_one: '{{count, number}} file received',
  received_other: '{{count, number}} files received',
  andMore: '{{names}} and {{count, number}} more',
  conflict:
    '“{{name}}” was also changed on another device, and the two versions cannot be merged. Your version stays, the other one is next to it as “{{copy}}”.',
  conflicts:
    '{{count, number}} files were also changed on another device, and the versions cannot be merged: {{names}}. Your versions stay, the others are next to them with “(Konflikt, …)” in the name.',
  kept: 'Deleted on one device, changed on the other: {{names}}. The changed version stays so that nothing is lost.',
  tooLarge: 'Too large to upload (over 100 MB): {{names}}.',
  ownRepositories: 'Mycel does not sync separate Git repositories inside the vault: {{names}}.',
  closingTitle: 'Still syncing …',
  closingText:
    'Mycel is uploading your latest changes so that they reach your other devices. If you do not wait, they stay on this computer and are uploaded the next time you open the vault.',
  doNotWait: 'Do not wait',
};
