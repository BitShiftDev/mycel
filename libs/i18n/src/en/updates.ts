import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const updates: TranslationOf<typeof de>['updates'] = {
  installPause: 'Installing can take a few minutes; Mycel stays closed during that time.',
  verifying: 'Mycel is verifying the signature of the new version …',
  downloading:
    'Mycel is downloading version {{version}}: {{received}} of {{total}}. You can keep working.',
  ready: 'Version {{version}} is downloaded and verified.',
  installsOnQuit: 'Mycel installs it when you quit.',
  savesBeforeRestart: 'Mycel saves your notes before restarting.',
  available: 'Version {{version}} is available; you are using {{current}}.',
  availablePrerelease: 'Version {{version}} is available (pre-release); you are using {{current}}.',
  signed: 'Its signature is valid.',
  unsigned: 'It is not signed, so Mycel cannot verify that it is genuine.',
  upToDate: 'Mycel is up to date.',
  neverChecked: 'Not checked yet.',
  lastChecked: 'Last checked on {{date}} at {{time}}.',
  released: 'Mycel {{version}} is available. You are using {{current}}.',
  downloadStarted:
    'Mycel is downloading the new version. You can see the progress under Settings → About Mycel.',
  downloaded: 'Mycel {{version}} is downloaded and verified.',
  updated: 'Mycel is now on version {{version}}.',
  notUpdated: 'Mycel keeps running with the previous version. {{reason}}',
  notAReleaseList: 'The response is not a list of releases.',
  rateLimited:
    'GitHub is not accepting any more requests right now. Mycel tries again the next time it starts.',
  rateLimitedUntil:
    'GitHub accepts 60 requests per hour without signing in, and they are used up. Try again after {{time}}.',
  offline:
    'GitHub cannot be reached ({{reason}}). Check your internet connection; Mycel tries again the next time it starts.',
  badStatus: 'GitHub responded with status {{status}}. Try again later.',
  checkFailed: 'Checking for new versions failed: {{reason}}',
  downgrade:
    'GitHub only offers version {{version}}, although Mycel already knew a newer one. Mycel skips it and waits for the next one.',
  forgedRelease: 'Version {{version}} on GitHub is not genuine or is damaged. Do not install it.',
  forged: 'The update is not genuine or is damaged and was not installed.',
  notVerified: 'Mycel could not verify the new version before downloading it.',
  gone: 'The new version is no longer on GitHub. Mycel waits for the next one.',
  downloadBroken:
    'The download was interrupted ({{reason}}). Check your internet connection and try again.',
  diskFull:
    'There is not enough disk space for the update, it needs {{size}}. Free up some space and try again.',
  notWritable:
    'Mycel may not write to the folder {{folder}}. Download the new version from the release page.',
  blocked:
    'Windows did not start the installer, for example because of Smart App Control or antivirus software. Download the new version from the release page.',
  interrupted:
    'The installer did not finish. Try again or download the new version from the release page.',
  failed: 'The update failed: {{reason}}',
  wrongHost: 'The response came from {{host}} instead of GitHub.',
  responseTooLarge: 'The response is too large.',
  statusReason: 'GitHub responded with status {{status}}',
  rateLimitedReason: 'GitHub is not accepting any more requests right now',
  stalled: 'no more data is arriving',
  emptyResponse: 'the response has no content',
  incomplete: 'the file did not arrive completely',
  notAVersion: 'Not a version: {{value}}',
  enabledMissing: 'The value for turning this on is missing.',
  wrongKey: 'The update key “{{name}}” is not an Ed25519 key.',
};
