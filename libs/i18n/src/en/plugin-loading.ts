import type { de } from '../de';
import type { TranslationOf } from '../translator';

export const pluginLoading: TranslationOf<typeof de>['pluginLoading'] = {
  failed: 'Plugin "{{id}}" could not be loaded: {{reason}}',
  cancelled: 'was unloaded while loading.',
  invalidFolder: 'invalid folder name.',
  needsApi: 'needs API {{needed}}, Mycel provides API {{provided}}.',
  fileMissing: '{{file}} is missing.',
  folderMissing: 'the folder {{folder}} is missing.',
  threw: '{{place}} threw: {{reason}}',
  constructorName: 'constructor',
  alreadyLoaded: 'is already loaded.',
  alreadyLoading: 'is already loading.',
  noPluginClass: 'main.js does not export a subclass of Plugin.',
  packageNotProvided: 'Mycel does not provide this package.',
  needsModule: 'Plugin "{{id}}" requires the module "{{module}}": {{reason}}',
  mustBundle: 'Plugins have to bundle such dependencies in main.js themselves.',
  notOnPhone: '“{{module}}” is only available on a computer, not on a phone.',
  desktopOnly: 'only runs on a computer, according to its author.',
  fieldMissing: 'the field "{{field}}" is missing or empty.',
  invalidJson: 'not valid JSON ({{reason}}).',
  expectsObject: 'a JSON object is expected.',
  invalidId: 'invalid ID "{{id}}".',
  expectsIds: 'a list of plugin IDs is expected.',
  cannotInstallHere: 'Mycel cannot install plugins here.',
  originUnknown: 'Mycel does not know where this plugin comes from and cannot update it.',
  manifestOf: 'manifest.json of {{repo}}',
  invalidManifest: 'The manifest of release {{tag}} is invalid: {{reason}}',
  needsNewerApi:
    '“{{name}}” {{version}} needs plugin API {{needed}}, Mycel provides {{provided}}. An older version of the plugin may work, but it cannot be installed yet.',
  requestMissing: 'The request is missing.',
  notARepository: 'Not a repository in the form owner/repo: {{repo}}',
  withCodeMissing: 'The value withCode is missing.',
  notARelease: 'The response is not a release.',
  wrongAssetAddress: '{{asset}} is not among the releases of {{repo}}.',
  invalidRepository:
    'This is not a repository on GitHub. Enter it as owner/repo or as an address on github.com, such as https://github.com/owner/repo.',
  repositoryNotFound:
    'The repository {{repo}} does not exist on GitHub, or it is private. Check the spelling.',
  noRelease:
    '{{repo}} has no published release. Mycel only installs plugins with a release; pre-releases and plain source code do not work yet.',
  assetMissing:
    'Release {{tag}} of {{repo}} has no {{asset}}. The plugin cannot be installed this way; ask its author.',
  tooLarge: '{{asset}} is larger than {{limit}}. Mycel does not install files that large.',
  rateLimited:
    'GitHub is not accepting any more requests right now (60 per hour without signing in). Try again in an hour.',
  offline: 'GitHub cannot be reached ({{reason}}). Check your internet connection and try again.',
  downloadFailed: 'The download failed: {{reason}}',
};
