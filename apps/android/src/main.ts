import {
  CONTENT_TYPES,
  MOBILE_CHANNELS,
  MOBILE_HOST_KEY,
  parseTitleBarColors,
  WINDOW_CHANNELS,
  type MobileHost,
} from '@mycel/core';
import {
  appInfoFrom,
  CreationTimes,
  GITHUB_APP,
  gitHubEnvironment,
  GitHubLogin,
  LanguageSetting,
  RecentVaults,
  registerAppInfoIpc,
  registerHttpIpc,
  registerLanguageIpc,
  registerPluginReleaseIpc,
  registerSecretsIpc,
  registerSyncInfoIpc,
  registerSyncIpc,
  registerSyncSetupIpc,
  registerUpdateIpc,
  registerVaultIpc,
  SecretStore,
  UPDATE_KEYS,
  UpdateChecker,
  type SecretCipher,
} from '@mycel/host';
import { loadLanguage, parseLanguage, t, type Language } from '@mycel/i18n';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { watchFolder, type FolderSource, type FolderWatch } from './folder-watch';
import { nativeFetch } from './http';
import { PageIpc } from './ipc';
import { connectNative } from './native';
import { process } from './node/globals';
import { device } from './node/os';
import { moveToTrash, TRASH_FOLDER } from './trash';

/** Was `MainActivity` über Gerät und App weiß. */
interface DeviceInfo {
  readonly version: string;
  readonly chrome: string;
  readonly arch: string;
  readonly osVersion: string;
  readonly device: string;
  readonly languages: readonly string[];
  /** Eigener Ordner der App; außer Mycel liest ihn niemand. */
  readonly profile: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly vaultBase: string;
  readonly isRelease: boolean;
  /** Schriftgröße aus den Einstellungen von Android, 1 ist normal. */
  readonly fontScale: number;
}

const script = document.currentScript as HTMLScriptElement | null;
const native = connectNative(script?.dataset['token'] ?? '');
// Der Schlüssel öffnet alle Dateien des Geräts; im Dokument hat er nichts mehr zu suchen.
script?.removeAttribute('data-token');

const ipc = new PageIpc();

/**
 * Die WebView vergrößerte nur die Schrift und ließe Knöpfe und Zeilen, wie sie sind. Deshalb ist das
 * dort aus, und `styles.css` lässt beides zusammen wachsen.
 */
function applyFontScale(scale: unknown): void {
  document.documentElement.style.setProperty('--mycel-system-text-scale', String(scale || 1));
}

// Die Seite kommt hell an, und bis Angular das Farbschema setzt, blitzte sie im Dunkeln weiß auf.
document.addEventListener(
  'readystatechange',
  () => {
    if (matchMedia('(prefers-color-scheme: dark)').matches) {
      document.body.classList.replace('theme-light', 'theme-dark');
    }
  },
  { once: true },
);

// Webadressen gehören in den Browser: Die WebView hat nur dieses eine Fenster.
window.open = (url) => {
  if (/^(?:https?|mailto|tel):/i.test(String(url))) void native.call('openUrl', String(url));
  return null;
};

const folders: FolderSource = {
  scan: (root, folder, recursive) =>
    native.call('scan', root, folder, recursive ? 'recursive' : 'one'),
  watch: (list) => native.call('watch', list.join('\n')),
  clear: () => native.call('unwatch'),
};

/** Android Keystore: Der Schlüssel verlässt den Chip nie, die Dateien im Profil sind ohne ihn wertlos. */
const cipher: SecretCipher = {
  isAvailable: async () => true,
  encrypt: async (text) =>
    Buffer.from(
      await native.call<string>('encrypt', Buffer.from(text, 'utf8').toString('base64')),
      'base64',
    ),
  decrypt: async (data) =>
    Buffer.from(
      await native.call<string>('decrypt', Buffer.from(data).toString('base64')),
      'base64',
    ).toString('utf8'),
};

async function start(): Promise<Language> {
  const info = await native.call<DeviceInfo>('start');
  applyFontScale(info.fontScale);
  Object.assign(process.env, info.environment);
  process.arch = info.arch;
  device.name = info.device;
  device.home = info.profile;
  const inProfile = (name: string) => path.join(info.profile, name);
  await mkdir(info.profile, { recursive: true });
  await native.call(
    'types',
    Object.entries(CONTENT_TYPES)
      .map((entry) => entry.join('\t'))
      .join('\n'),
  );

  const languageSetting = new LanguageSetting({
    filePath: inProfile('language.json'),
    recentVaultsPath: inProfile('vaults.json'),
    systemLanguages: () => info.languages,
    override: parseLanguage(process.env['MYCEL_LANGUAGE']),
  });
  const language = (await languageSetting.load()).next;
  // Dieses Bündel hat seine eigenen Texte: Es lädt vor der Oberfläche und teilt nichts mit ihr.
  await loadLanguage(language);
  const ipcMain = ipc.main;
  registerLanguageIpc({
    ipcMain,
    setting: languageSetting,
    restart: async () => void native.call('restart'),
  });

  let watch: FolderWatch | null = null;
  native.on('changed', (list) => void watch?.changed(list as string[]));
  const creationTimes = new CreationTimes(inProfile('creation-times.json'));
  const vaults = registerVaultIpc({
    ipcMain,
    recent: new RecentVaults(inProfile('vaults.json')),
    creationTimes,
    chooseFolder: (_sender, mode) => native.call('choose', mode),
    trash: (file) => {
      const root = vaults.vaultOf(ipc.sender.id)?.root;
      if (!root) throw new Error(t('files.noVault'));
      return moveToTrash(root, file);
    },
    // Android kennt keinen Dateimanager, dem man eine Datei zeigen kann; „Teilen“ kommt dem nahe.
    reveal: (file) => void native.call('share', file),
    openInSystem: (file) => native.call('openFile', file),
    watch: async (root, options) => (watch = await watchFolder(folders, root, options)),
    onWatchError: (error) => console.error('Vault-Beobachtung fehlgeschlagen:', error),
    resourceBase: async (id, root) => {
      await native.call('vault', id, root);
      return `${info.vaultBase}/${id}/`;
    },
    device: info.device,
  });

  registerHttpIpc({ ipcMain, fetch: nativeFetch });
  registerPluginReleaseIpc({ ipcMain, fetch: nativeFetch });
  registerSecretsIpc({ ipcMain, store: new SecretStore(inProfile('secrets.json'), cipher) });
  registerAppInfoIpc({
    ipcMain,
    info: appInfoFrom({
      name: 'Mycel',
      version: info.version,
      versions: { chrome: info.chrome },
      platform: 'android',
      arch: info.arch,
      systemVersion: info.osVersion,
      homeDir: '',
    }),
  });

  // Ein neues Paket installiert Android nur nach Rückfrage; Mycel zeigt den Link zum Release.
  registerUpdateIpc({
    ipcMain,
    checker: new UpdateChecker({
      filePath: inProfile('update-check.json'),
      fetch: nativeFetch,
      currentVersion: info.version,
      keys: UPDATE_KEYS,
      platform: 'android',
      arch: info.arch,
      enabledByDefault: info.isRelease,
      packageName: (version) => `Mycel-${version}-android.apk`,
    }),
    installer: null,
    send: (channel, state) => void ipc.emit(channel, state),
    quit: () => undefined,
  });

  const vaultOf = (id: number) => vaults.vaultOf(id);
  const login = new GitHubLogin({
    app: GITHUB_APP,
    fetch: nativeFetch,
    store: new SecretStore(inProfile('github-login.json'), cipher),
  });
  registerSyncIpc({
    ipcMain,
    vaultOf,
    creationTimes,
    gitHubCredentials: async () => gitHubEnvironment(await login.token(), process.env),
    // Gelöschtes liegt nur auf dem Handy im Vault; auf dem Rechner hat das System einen Papierkorb.
    exclude: [`/${TRASH_FOLDER}/`],
  });
  registerSyncInfoIpc({ ipcMain, vaultOf });
  registerSyncSetupIpc({ ipcMain, vaultOf, login });

  ipcMain.handle(WINDOW_CHANNELS.titleBarColors, (_event: never, value: never) => {
    const colors = parseTitleBarColors(value);
    if (colors) void native.call('barColors', colors.color, colors.symbolColor);
  });

  native.on('pause', () => {
    ipc.emit(MOBILE_CHANNELS.pause);
    void creationTimes.beforeExit();
  });
  native.on('resume', () => {
    void watch?.refresh();
    ipc.emit(MOBILE_CHANNELS.resume);
  });
  native.on('fontScale', applyFontScale);
  native.on('keyboard', (isOpen) => ipc.emit(MOBILE_CHANNELS.keyboard, isOpen === true));
  const leave = () => void native.call('leave');
  native.on('back', () => ipc.emit(MOBILE_CHANNELS.back) || leave());
  ipcMain.handle(MOBILE_CHANNELS.leave, leave);
  return language;
}

const host: MobileHost = { ipcRenderer: ipc, start };
Object.defineProperty(globalThis, MOBILE_HOST_KEY, { value: host });
