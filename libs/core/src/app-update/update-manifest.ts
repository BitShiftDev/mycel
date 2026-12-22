import { PROJECT_REPOSITORY } from '../app-info/app-info';
import { compareVersions, isPrereleaseVersion, parseVersion } from './app-update';

/**
 * Signierte Update-Datei eines Release: Format und Prüfregeln. Sie nennt Version und Prüfsummen der
 * Pakete; `npm run release:sign` erzeugt und signiert sie auf dem Rechner des Herausgebers, nicht
 * auf GitHub. Die Signatur selbst prüft der Main-Prozess über die rohen Bytes, bevor hier etwas
 * gelesen wird.
 */
export const UPDATE_MANIFEST_NAME = 'mycel-update.json';
/** Ed25519-Signatur über die Bytes von {@link UPDATE_MANIFEST_NAME}, als Base64 in einer Zeile. */
export const UPDATE_SIGNATURE_NAME = `${UPDATE_MANIFEST_NAME}.sig`;

/** `appId` aus electron-builder.yml; eine Signatur für eine andere App gilt hier nicht. */
export const UPDATE_APP_ID = 'app.mycel.desktop';

export const UPDATE_MANIFEST_SCHEMA = 1;

/** Grenzen beim Laden; eine echte Update-Datei hat unter einem Kilobyte. */
export const UPDATE_MANIFEST_LIMIT = 64 * 1024;
export const UPDATE_SIGNATURE_LIMIT = 1024;

export type UpdateChannel = 'stable' | 'beta';

/** Ein Paket, wie es am Release hängt. */
export interface UpdatePackage {
  /** `process.platform`, etwa `linux` oder `win32`. */
  readonly platform: string;
  /** `process.arch`, etwa `x64` oder `arm64`. */
  readonly arch: string;
  readonly name: string;
  /** Bytes. */
  readonly size: number;
  /** 128 Hexziffern in Kleinbuchstaben, wie `sha512sum` sie ausgibt. */
  readonly sha512: string;
}

export interface UpdateManifest {
  /** Ohne führendes `v`, etwa `0.2.0-beta.1`. */
  readonly version: string;
  readonly channel: UpdateChannel;
  readonly files: readonly UpdatePackage[];
}

/** Warum Mycel eine Version nicht installiert. */
export type UpdateRejection =
  /** Nur eine der beiden Dateien hängt am Release. */
  | 'incomplete'
  /** Mit keinem der bekannten Schlüssel signiert oder nach dem Signieren verändert. */
  | 'signature'
  | 'format'
  | 'app'
  /** Gilt für eine andere Version als das Release, an dem sie hängt. */
  | 'version'
  /** Vorabversion, obwohl die laufende Version stabil ist. */
  | 'channel'
  /** Nicht neuer als die laufende oder älter als eine schon gesehene Version. */
  | 'downgrade'
  /** Echt, aber ohne Paket, das diese Version auf diesem System installieren könnte. */
  | 'platform';

export class UpdateRejected extends Error {
  constructor(readonly reason: UpdateRejection) {
    super(`Update abgelehnt: ${reason}`);
  }
}

/** Adresse einer Datei am Release des Projekts; nie aus der Antwort von GitHub übernommen. */
export function releaseFileUrl(tag: string, name: string): string {
  return `https://github.com/${PROJECT_REPOSITORY}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`;
}

function parsePackage(value: unknown): UpdatePackage {
  const record = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const { platform, arch, name, size, sha512 } = record;
  if (
    typeof platform !== 'string' ||
    !/^[a-z0-9]+$/.test(platform) ||
    typeof arch !== 'string' ||
    !/^[a-z0-9]+$/.test(arch) ||
    typeof name !== 'string' ||
    // Ein reiner Dateiname: kein Pfad, kein führender Punkt oder Bindestrich.
    !/^[0-9A-Za-z][0-9A-Za-z._-]{0,199}$/.test(name) ||
    typeof size !== 'number' ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    typeof sha512 !== 'string' ||
    !/^[0-9a-f]{128}$/.test(sha512)
  ) {
    throw new UpdateRejected('format');
  }
  return { platform, arch, name, size, sha512 };
}

/**
 * Liest die Update-Datei. Nur mit Text aufrufen, dessen Signatur schon geprüft ist. Unbekannte
 * Felder stören nicht, damit spätere Versionen welche ergänzen können. Von einem neueren Format
 * gelten nur `app` und `version`, die in jedem Format gleich heißen: Es bleibt ohne Pakete, und
 * Mycel verweist auf die Seite des Release.
 * @throws UpdateRejected bei anderem Format oder einer anderen App
 */
export function parseUpdateManifest(text: string): UpdateManifest {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new UpdateRejected('format');
  }
  if (typeof value !== 'object' || value === null) throw new UpdateRejected('format');
  const record = value as Record<string, unknown>;
  if (record['app'] !== UPDATE_APP_ID) throw new UpdateRejected('app');
  const schema = record['schema'];
  if (typeof schema !== 'number' || !Number.isInteger(schema) || schema < 1) {
    throw new UpdateRejected('format');
  }
  const { version, files } = record;
  if (typeof version !== 'string' || !/^\d/.test(version) || !parseVersion(version)) {
    throw new UpdateRejected('format');
  }
  const channel: UpdateChannel = isPrereleaseVersion(version) ? 'beta' : 'stable';
  if (schema > UPDATE_MANIFEST_SCHEMA) return { version, channel, files: [] };
  if (record['channel'] !== channel || !Array.isArray(files)) throw new UpdateRejected('format');
  const packages = files.map(parsePackage);
  const systems = new Set(packages.map((entry) => `${entry.platform}/${entry.arch}`));
  if (packages.length === 0 || systems.size !== packages.length) throw new UpdateRejected('format');
  return { version, channel, files: packages };
}

export interface UpdateContext {
  /** Version der laufenden App. */
  readonly current: string;
  /** Höchste Version, deren Signatur diese Installation schon geprüft hat. */
  readonly highestSeen: string | null;
  /** Version aus dem Tag des Release, an dem die Update-Datei hängt. */
  readonly release: string;
  readonly platform: string;
  readonly arch: string;
}

/**
 * Sucht aus einer echten Update-Datei das Paket für dieses System, wenn die Version hier
 * installiert werden darf.
 * @throws UpdateRejected
 */
export function selectUpdatePackage(
  manifest: UpdateManifest,
  context: UpdateContext,
): UpdatePackage {
  if (manifest.version !== context.release) throw new UpdateRejected('version');
  if (manifest.channel === 'beta' && !isPrereleaseVersion(context.current)) {
    throw new UpdateRejected('channel');
  }
  // `highestSeen` selbst bleibt erlaubt: Das ist die Version, die gerade angeboten wird.
  if (
    compareVersions(manifest.version, context.current) <= 0 ||
    (context.highestSeen !== null && compareVersions(manifest.version, context.highestSeen) < 0)
  ) {
    throw new UpdateRejected('downgrade');
  }
  const match = manifest.files.find(
    (entry) => entry.platform === context.platform && entry.arch === context.arch,
  );
  if (!match) throw new UpdateRejected('platform');
  return match;
}
