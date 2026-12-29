// Findet Android-SDK und NDK. Ohne Gradle: Das Paket besteht aus wenigen Java-Dateien ohne fremde
// Bibliotheken, und so braucht der Bau nur die Werkzeuge von Google.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PLATFORM = 'android-36';
const NEEDED = 'sdkmanager "platforms;android-36" "build-tools;36.0.0" "ndk;28.2.13676358"';

function home() {
  const folder = process.env['ANDROID_HOME'] ?? process.env['ANDROID_SDK_ROOT'];
  if (!folder || !existsSync(folder)) {
    throw new Error(`ANDROID_HOME zeigt auf kein Android-SDK. Nötig sind: ${NEEDED}`);
  }
  return folder;
}

/** @param {string} folder @param {string} name */
function newestIn(folder, name) {
  const versions = existsSync(folder) ? readdirSync(folder) : [];
  const newest = versions.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
  if (!newest) throw new Error(`${name} fehlt im Android-SDK. Nötig sind: ${NEEDED}`);
  return join(folder, newest);
}

export function sdk() {
  const tools = newestIn(join(home(), 'build-tools'), 'build-tools');
  const platform = join(home(), 'platforms', PLATFORM, 'android.jar');
  if (!existsSync(platform)) throw new Error(`${PLATFORM} fehlt. Nötig sind: ${NEEDED}`);
  /** @param {string} name */
  const tool = (name) => join(tools, name);
  return { platform, tool };
}

/** Das NDK aus der Umgebung oder dem SDK; nur `build-git.mjs` braucht es. */
export function ndk() {
  return process.env['ANDROID_NDK_HOME'] ?? newestIn(join(home(), 'ndk'), 'ndk');
}
