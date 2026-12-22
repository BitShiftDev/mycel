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

/** Plattformkennung aus dem Browser; im Renderer von Electron immer vorhanden. */
function platformText(): string {
  const navigator = (globalThis as { navigator?: { platform?: string; userAgent?: string } })
    .navigator;
  return `${navigator?.platform ?? ''} ${navigator?.userAgent ?? ''}`;
}

/**
 * Erkennt die Plattform. Mycel läuft vorerst nur als Desktop-App mit Electron (Bauplan 3); Mobil
 * folgt in P6. Ressourcenpfade brauchen ein eigenes Protokoll im Main-Prozess, das noch fehlt,
 * deshalb ist das Präfix leer.
 */
export function detectPlatform(text = platformText()): PlatformInfo {
  const isMacOS = /mac|iphone|ipad/i.test(text);
  const isWin = /win/i.test(text) && !isMacOS;
  // Nicht eingefroren: Vertical Tabs ergänzt `canSplit`, während es geladen ist.
  return {
    isDesktop: true,
    isMobile: false,
    isDesktopApp: true,
    isMobileApp: false,
    isIosApp: false,
    isAndroidApp: false,
    isPhone: false,
    isTablet: false,
    isMacOS,
    isWin,
    isLinux: !isMacOS && !isWin && /linux|x11/i.test(text),
    isSafari: false,
    resourcePathPrefix: '',
  };
}

/** `Platform` der Plugin-API (Bauplan 6.2, Stufe 1), einmal beim Laden erkannt. */
export const Platform: PlatformInfo = detectPlatform();
