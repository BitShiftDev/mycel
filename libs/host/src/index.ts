/**
 * Was hinter der Oberfläche läuft und Dateien, Netz und Git erreicht: auf dem Desktop im
 * Main-Prozess von Electron, unter Android neben der Oberfläche in der WebView. Hier darf nichts
 * Electron kennen; was je System anders ist, reichen die Apps als Optionen herein.
 */
export { appInfoFrom, registerAppInfoIpc } from './app-info/app-info-ipc';
export {
  CheckFailure,
  DOWNLOAD_HEADERS,
  messageOf,
  requestGitHub,
  UpdateChecker,
  type UpdateFetch,
  type VerifiedPackage,
} from './app-update/update-checker';
export { registerUpdateIpc, type UpdateInstallControl } from './app-update/update-ipc';
export { UPDATE_KEYS } from './app-update/update-signature';
export { registerHttpIpc, type MainFetch } from './http/http-ipc';
export { registerLanguageIpc } from './language/language-ipc';
export { LanguageSetting } from './language/language-setting';
export { registerPluginReleaseIpc } from './plugin-release/plugin-release-ipc';
export { SecretStore, type SecretCipher } from './secrets/secret-store';
export { registerSecretsIpc } from './secrets/secrets-ipc';
export { GITHUB_APP } from './sync/github-app';
export { gitHubEnvironment, GitHubLogin } from './sync/github-login';
export { registerSyncInfoIpc } from './sync/sync-info-ipc';
export { registerSyncIpc } from './sync/sync-ipc';
export { registerSyncSetupIpc } from './sync/sync-setup-ipc';
export { CreationTimes } from './vault/creation-times';
export { FsVaultAdapter } from './vault/fs-vault-adapter';
export { isInside } from './vault/is-inside';
export { RecentVaults } from './vault/recent-vaults';
export {
  registerVaultIpc,
  type VaultIpc,
  type VaultIpcMain,
  type VaultIpcSender,
} from './vault/vault-ipc';
export type { VaultWatch, WatchVaultOptions } from './vault/vault-watcher';
