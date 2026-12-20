// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMascot,
  MASCOT_HIDDEN_CLASS,
  MASCOT_STORAGE_KEY,
  MascotSetting,
  mascotFile,
  mascotUrl,
  setMascotPose,
} from './mascot';

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    values,
  };
}

function stubReducedMotion(reduce: boolean): void {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: reduce && media === '(prefers-reduced-motion: reduce)',
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.className = '';
});

describe('mascotFile', () => {
  it('uses the animation only for poses that have one', () => {
    expect(mascotFile('denkt', true)).toBe('mascot/myko-denkt-animiert.svg');
    expect(mascotFile('denkt', false)).toBe('mascot/myko-denkt.svg');
    expect(mascotFile('staunt', true)).toBe('mascot/myko-staunt.svg');
    expect(mascotFile('winkt', true, 'large')).toBe('mascot/myko-gross-winkt-animiert.svg');
    expect(mascotFile('staunt', true, 'large')).toBe('mascot/myko-gross-staunt.svg');
  });
});

describe('mascotUrl', () => {
  it('resolves against the main document, so popouts on about:blank find the file', () => {
    expect(mascotUrl('traurig', false)).toBe(
      new URL('mascot/myko-traurig.svg', document.baseURI).href,
    );
  });
});

describe('createMascot', () => {
  it('creates a decorative image in whole multiples of the raster', () => {
    stubReducedMotion(false);
    const img = createMascot(document, { pose: 'ruhig', scale: 3 });
    expect(img.className).toBe('mycel-mascot');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.width).toBe(66);
    expect(img.height).toBe(69);
    expect(img.dataset['pose']).toBe('ruhig');
    expect(img.src).toMatch(/mascot\/myko-ruhig-animiert\.svg$/);
  });

  it('defaults to scale 2 and can stand still on request', () => {
    stubReducedMotion(false);
    const img = createMascot(document, { pose: 'winkt', animate: false });
    expect(img.width).toBe(44);
    expect(img.src).toMatch(/mascot\/myko-winkt\.svg$/);
  });

  it('draws the large variant in whole multiples of its own raster', () => {
    stubReducedMotion(false);
    const img = createMascot(document, { pose: 'ruhig', variant: 'large' });
    expect(img.width).toBe(96);
    expect(img.height).toBe(92);
    expect(img.src).toMatch(/mascot\/myko-gross-ruhig-animiert\.svg$/);
  });

  it('stands still when the window asks for reduced motion', () => {
    stubReducedMotion(true);
    const img = createMascot(document, { pose: 'denkt' });
    expect(img.src).toMatch(/mascot\/myko-denkt\.svg$/);
  });

  it('switches pose and size in place, with the motion the caller decided', () => {
    stubReducedMotion(true);
    const img = createMascot(document, { pose: 'ruhig' });
    expect(img.src).toMatch(/mascot\/myko-ruhig\.svg$/);
    // Wer umstellt, entscheidet über die Bewegung selbst (die Direktive folgt einem Signal).
    setMascotPose(img, { pose: 'schlaeft', scale: 1, animate: true });
    expect(img.dataset['pose']).toBe('schlaeft');
    expect(img.width).toBe(22);
    expect(img.src).toMatch(/mascot\/myko-schlaeft-animiert\.svg$/);
  });
});

describe('MascotSetting', () => {
  it('shows Myko unless the profile says off', () => {
    expect(new MascotSetting(document, memoryStorage()).shown).toBe(true);
    expect(new MascotSetting(document, null).shown).toBe(true);
    const off = new MascotSetting(document, memoryStorage({ [MASCOT_STORAGE_KEY]: 'off' }));
    expect(off.shown).toBe(false);
    off.apply();
    expect(document.body.classList).toContain(MASCOT_HIDDEN_CLASS);
  });

  it('stores the choice and switches the class at once', () => {
    const storage = memoryStorage();
    const setting = new MascotSetting(document, storage);
    setting.setShown(false);
    expect(storage.values.get(MASCOT_STORAGE_KEY)).toBe('off');
    expect(document.body.classList).toContain(MASCOT_HIDDEN_CLASS);
    setting.setShown(true);
    expect(storage.values.has(MASCOT_STORAGE_KEY)).toBe(false);
    expect(document.body.classList).not.toContain(MASCOT_HIDDEN_CLASS);
  });

  it('keeps Myko when the storage cannot be read', () => {
    const broken = {
      getItem: () => {
        throw new Error('gesperrt');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(new MascotSetting(document, broken).shown).toBe(true);
  });
});
