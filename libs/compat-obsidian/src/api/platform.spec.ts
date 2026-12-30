import { describe, expect, it } from 'vitest';
import { detectPlatform } from './platform';

describe('detectPlatform', () => {
  it('reports a desktop app and recognizes the operating system', () => {
    expect(detectPlatform('Linux x86_64 Mozilla/5.0 (X11; Linux x86_64)')).toMatchObject({
      isDesktopApp: true,
      isMobile: false,
      isLinux: true,
      isWin: false,
      isMacOS: false,
    });
    expect(detectPlatform('Win32 Mozilla/5.0 (Windows NT 10.0)')).toMatchObject({
      isWin: true,
      isLinux: false,
    });
    // „Darwin“ enthält „win“: macOS darf nicht als Windows gelten.
    expect(detectPlatform('MacIntel Mozilla/5.0 (Macintosh; Darwin)')).toMatchObject({
      isMacOS: true,
      isWin: false,
    });
  });

  it('meldet Plugins das Handy, ohne es für Linux zu halten', () => {
    const agent = 'Linux armv81 Mozilla/5.0 (Linux; Android 16; K) Chrome/144.0 Mobile';
    expect(detectPlatform(agent, 'phone')).toMatchObject({
      isDesktop: false,
      isDesktopApp: false,
      isMobile: true,
      isMobileApp: true,
      isAndroidApp: true,
      isPhone: true,
      isTablet: false,
      isLinux: false,
    });
    expect(detectPlatform(agent, 'tablet')).toMatchObject({ isPhone: false, isTablet: true });
  });
});
