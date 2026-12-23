import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const about: TranslationOf<typeof de>['about'] = {
  title: 'About Mycel',
  compatibility: 'Compatibility',
  compatibilityHint: 'Community plugins for plugin API {{version}}',
  compatibilityUnknown: 'The community plugins are still loading or not available.',
  unknown: 'unknown',
  report: 'Report a problem',
  reportHint:
    'Puts together a report with versions, plugins and the latest errors. You see it before you share it; Mycel does not send anything itself.',
  project: 'Project page',
  projectHint: 'Source code, known issues and new versions on GitHub. License: MPL-2.0.',
  openGitHub: 'Open on GitHub',
  checkOnStart: 'Check for new versions on startup',
  checkOnStartHint:
    'Checks the public list of releases on GitHub at most once a day, without signing in. For a new version, Mycel only downloads and verifies the signed update file, then shows a message. The version itself is only downloaded when you click. Mycel sends nothing about you or your vault.',
  newVersions: 'New versions',
  download: 'Download of the new version',
  viewRelease: 'View release',
  updateOnQuit: 'Update on quit',
  checkNow: 'Check now',
  checking: 'Checking …',
  startDownload: 'Download',
  restartAndUpdate: 'Restart and update',
  desktopOnly: 'Only available in the desktop app.',
  whatsNew: 'What’s new',
  downloadSize: 'Download ({{size}})',
  tagline: 'Notes as Markdown files, compatible with Obsidian plugins.',
};
