import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const communityPlugins: TranslationOf<typeof de>['communityPlugins'] = {
  restricted: 'Restricted mode',
  restrictedHint:
    'When this is on, Mycel does not load community plugins. Otherwise plugins run with full access to files, the network and other programs.',
  installed: 'Installed plugins',
  noneInstalled: 'There are no plugins in the folder .obsidian/plugins.',
  installedCount: '{{count, number}} in the folder .obsidian/plugins',
  searching: 'Checking …',
  checkForUpdates: 'Check for updates',
  reload: 'Reload',
  missingApi: 'Missing interfaces',
  missingApiHint:
    'Plugins asked for these parts of the plugin API that Mycel does not know yet: {{names}}',
  installFromGitHub: 'Install plugin from GitHub',
  installFromGitHubHint:
    'From the latest release of a repository: owner/repo or the address on github.com. Before installing, Mycel shows you what you get.',
  enterRepository: 'Enter a repository first, such as owner/repo.',
  loading: 'Loading …',
  installAction: 'Install …',
  repository: 'Repository on GitHub',
  writeFailed: '“{{name}}” could not be written: {{reason}}',
  wasInstalled: '“{{name}}” {{version}} is installed.',
  wasUpdated: '“{{name}}” is updated to {{version}}.',
  uninstallTitle: 'Uninstall “{{name}}”?',
  uninstallText:
    'At {{size}} MB, the plugin’s folder is too large to keep for “Undo”. It goes to the system trash and can only be restored from there.',
  uninstall: 'Uninstall',
  wasUninstalled: '“{{name}}” is uninstalled.',
  restoreFailed: '“{{name}}” could not be restored: {{reason}}',
  uninstallFailed: '“{{name}}” could not be uninstalled: {{reason}}',
  version: 'Version {{version}}',
  codeAnalysis: 'Code analysis: {{findings}}',
  enabledButRestricted: 'Enabled, but not loaded in restricted mode.',
  starting: 'Still starting. Disable it to cancel.',
  from: 'From github.com/{{repo}}',
  upToDate: 'Up to date.',
  updateCheckFailed: 'Could not check for updates: {{reason}}',
  report: 'Report a problem …',
  updateAvailable: 'Version {{version}} is available.',
  updateAction: 'Update …',
  disable: 'Disable',
  enable: 'Enable',
  updateTitle: 'Update “{{name}}”?',
  installTitle: 'Install “{{name}}”?',
  versionLabel: 'Version',
  author: 'Author',
  source: 'Source',
  sourceValue: 'github.com/{{repo}}, release {{tag}}',
  description: 'Description',
  replacesUnknown:
    'A plugin with the ID “{{id}}” is already installed (version {{version}}, origin unknown). Installing replaces its code; its settings stay.',
  replacesOther:
    'A plugin with the ID “{{id}}” from github.com/{{existing}} is already installed. Installing replaces it with the one from github.com/{{repo}}; the settings stay.',
  nothingFoundInCode: 'Code analysis: no notable access found.',
  nothingFound: 'No notable access found.',
  analysisHint: 'These hints come from a simple code analysis and are not complete.',
  installWarning:
    'Plugins are third-party programs, and nobody reviews them for Mycel. They run with full access to your files, the network and other programs. Only install what you know and trust.',
  enableAfterwards: 'Enable afterwards',
  enableAfterwardsRestricted:
    'Enable afterwards (Mycel then asks whether this vault may load plugins)',
  update: 'Update',
  install: 'Install',
  trustTitle: 'Enable community plugins?',
  trustNone: 'Mycel then loads the community plugins that are enabled in this vault.',
  trustSome_one:
    'This vault enables one community plugin. In restricted mode, Mycel does not load it.',
  trustSome_other:
    'This vault enables {{count, number}} community plugins. In restricted mode, Mycel does not load them.',
  trustWarning:
    'Plugins are third-party programs. They run with full access to your files, the network and other programs. Only enable them if you trust the vault and its plugins.',
  stayRestricted: 'Stay restricted',
  trust: 'Trust and enable',
  startsPrograms: 'starts other programs',
  runsDynamicCode: 'runs code generated at runtime',
  usesFiles: 'reads and writes files directly, even outside the vault',
  usesNetwork: 'uses the network',
  usesElectron: 'accesses Electron directly',
  slow: '“{{name}}” is taking longer than {{seconds}} seconds to start. The other plugins keep loading; you can disable it under Settings → Community plugins.',
  failed: '“{{name}}” could not be loaded. See Settings → Community plugins for details.',
  someFailed_one:
    'One community plugin could not be loaded. See Settings → Community plugins for details.',
  someFailed_other:
    '{{count, number}} community plugins could not be loaded. See Settings → Community plugins for details.',
  secretsUnreadable: 'The saved secrets of the plugins could not be read.',
  noKeyring:
    'No keyring found: secrets only last until you quit Mycel. On Linux, a keyring such as GNOME Keyring or KWallet helps.',
  secretNotSaved: 'The secret “{{id}}” could not be saved.',
};
