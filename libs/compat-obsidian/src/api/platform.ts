import { deviceKind, type DeviceKind } from '@mycel/api-v2';

/** Plattform-Merkmale, Form wie `Platform` in `obsidian.d.ts`. */
export interface PlatformInfo {
  readonly isDesktop: boolean;
  readonly isMobile: boolean;
  readonly isDesktopApp: boolean;
  readonly isMobileApp: boolean;
  readonly isIosApp: boolean;
  readonly isAndroidApp: boolean;
  readonly isPhone: boolean;
  readonly isTablet: boolean;
  readonly isMacOS: boolean;
  readonly isWin: boolean;
  readonly isLinux: boolean;
  readonly isSafari: boolean;
  readonly resourcePathPrefix: string;
}

/** Plattformkennung aus dem Browser; in Electron und der WebView immer vorhanden. */
function platformText(): string {
  const navigator = (globalThis as { navigator?: { platform?: string; userAgent?: string } })
    .navigator;
  return `${navigator?.platform ?? ''} ${navigator?.userAgent ?? ''}`;
}

/**
 * Erkennt die Plattform: die Desktop-App mit Electron oder die Android-App. Ressourcenpfade brauchen ein eigenes Protokoll im Main-Prozess, das noch fehlt,
 * deshalb ist das Präfix leer.
 */
export function detectPlatform(
  text = platformText(),
  device: DeviceKind = deviceKind(),
): PlatformInfo {
  const isMobile = device !== 'desktop';
  const isMacOS = /mac|iphone|ipad/i.test(text);
  const isWin = /win/i.test(text) && !isMacOS;
  // Nicht eingefroren: Vertical Tabs ergänzt `canSplit`, während es geladen ist.
  return {
    isDesktop: !isMobile,
    isMobile,
    isDesktopApp: !isMobile,
    isMobileApp: isMobile,
    isIosApp: false,
    isAndroidApp: isMobile,
    isPhone: device === 'phone',
    isTablet: device === 'tablet',
    isMacOS,
    isWin,
    isLinux: !isMobile && !isMacOS && !isWin && /linux|x11/i.test(text),
    isSafari: false,
    resourcePathPrefix: '',
  };
}

/** `Platform` der Plugin-API (Bauplan 6.2, Stufe 1), einmal beim Laden erkannt. */
export const Platform: PlatformInfo = detectPlatform();
