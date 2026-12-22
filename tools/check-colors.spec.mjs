import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DESIGN_FILE,
  findColorProblems,
  PALETTE_FILE,
  PRESETS_FILE,
  ROLES_FILE,
} from './check-colors.mjs';

const messages = (file, source) => findColorProblems(file, source).map((p) => p.message);

describe('findColorProblems', () => {
  it('accepts roles, color-mix of roles and keywords', () => {
    expect(
      findColorProblems(
        'libs/ui/src/x.css',
        `.a { color: var(--text-normal); border: 1px solid var(--background-modifier-border); }
         .b { background: color-mix(in oklab, var(--text-normal) 5%, transparent); }
         .c { fill: currentColor; stroke: none; }
         #fade:hover, a:not(#abc) { color: inherit; }`,
      ),
    ).toEqual([]);
  });

  it('reports hex values, color functions and named colors in CSS', () => {
    expect(
      findColorProblems(
        'apps/desktop-renderer/src/app/app.css',
        '.a {\n  color: #fff;\n  background: rgba(0, 0, 0, 0.5);\n  border-color: white;\n}',
      ),
    ).toEqual([
      {
        file: 'apps/desktop-renderer/src/app/app.css',
        line: 2,
        message: expect.stringMatching(/#fff/),
      },
      {
        file: 'apps/desktop-renderer/src/app/app.css',
        line: 3,
        message: expect.stringMatching(/rgba/),
      },
      {
        file: 'apps/desktop-renderer/src/app/app.css',
        line: 4,
        message: expect.stringMatching(/white/),
      },
    ]);
  });

  it('accepts rgb() whose channels come from a role variable', () => {
    expect(
      messages(
        'apps/desktop-renderer/src/markdown-reading.css',
        '.callout { border-color: rgba(var(--callout-color), 0.25); color: rgb(var(--callout-color)); }',
      ),
    ).toEqual([]);
    expect(messages('libs/ui/src/x.css', '.a { color: rgba(var(--x), 0, 0); }')).toHaveLength(1);
    expect(messages('libs/ui/src/x.css', '.a { color: rgb(var(--color-red-rgb)); }')).toHaveLength(
      1,
    );
  });

  it('reports the base palette outside the theme files', () => {
    expect(messages('libs/ui/src/x.css', '.a { color: var(--color-base-60); }')).toEqual([
      expect.stringMatching(/Basispalette "--color-base-60"/),
    ]);
    expect(messages(ROLES_FILE, 'body { --text-muted: var(--color-base-60); }')).toEqual([]);
  });

  it('allows color values only in the palettes', () => {
    expect(messages(PALETTE_FILE, 'body.theme-light { --color-base-00: #fbfaf7; }')).toEqual([]);
    expect(messages(DESIGN_FILE, 'body { --color-base-00: #ffffff; }')).toEqual([]);
    expect(messages(PRESETS_FILE, "const text = '#ffffff';")).toEqual([]);
    expect(messages(ROLES_FILE, 'body { --text-error: #f00; }')).toHaveLength(1);
  });

  it('checks strings in TypeScript and attributes in HTML and SVG', () => {
    expect(messages('libs/compat-obsidian/src/a.ts', `el.style.color = '#ff0000';`)).toHaveLength(
      1,
    );
    expect(messages('libs/compat-obsidian/src/a.ts', 'const c = `hsl(0, 0%, 0%)`;')).toHaveLength(
      1,
    );
    expect(messages('libs/icons/svg/a.svg', '<path stroke="#000" />')).toHaveLength(1);
    expect(messages('libs/icons/svg/a.svg', '<path stroke="currentColor" />')).toEqual([]);
  });

  it('ignores comments and non-color strings', () => {
    expect(
      messages(
        'libs/core/src/a.ts',
        `// Farbe #fff nur im Kommentar\n/* rgb(1,2,3) */\nconst tag = '#tag/unter-tag';\nconst id = 'x';`,
      ),
    ).toEqual([]);
  });
});

/** Liest `--name: wert;` je Selektor aus einer CSS-Datei ohne Verschachtelung. */
function customProperties(css) {
  /** @type {Map<string, Map<string, string>>} */
  const blocks = new Map();
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector, body] of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const props = blocks.get(selector.trim()) ?? new Map();
    for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      props.set(name, value.replace(/\s+/g, ' ').trim());
    }
    blocks.set(selector.trim(), props);
  }
  return blocks;
}

/** Löst `var()` auf und rechnet Hex, `rgb()` und `hsl()` in RGB um; sonst `null`. */
function resolveColor(name, vars, depth = 0) {
  let value = vars.get(name);
  if (value === undefined || depth > 20) return null;
  value = value.replace(/var\((--[\w-]+)\)/g, (_, inner) => {
    const resolved = resolveColor(inner, vars, depth + 1);
    return resolved ? `rgb(${resolved.join(', ')})` : (vars.get(inner) ?? '');
  });
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((i) => Number.parseInt(hex[1].slice(i, i + 2), 16));
  const rgb = /^rgb\(\s*(?:rgb\()?(\d+),\s*(\d+),\s*(\d+)\)?\s*\)$/.exec(value);
  if (rgb) return rgb.slice(1, 4).map(Number);
  const hsl = /^hsl\(\s*([\d.]+),\s*([\d.]+)%,\s*([\d.]+)%\s*\)$/.exec(value);
  if (hsl) {
    const [h, s, l] = [Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100];
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return [f(0), f(8), f(4)];
  }
  return null;
}

/** Kontrastverhältnis nach WCAG 2. */
function contrast(a, b) {
  const luminance = (rgb) => {
    const [r, g, bl] = rgb.map((c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('mitgelieferte Themes', () => {
  const palette = customProperties(
    readFileSync(new URL(`../${PALETTE_FILE}`, import.meta.url), 'utf8'),
  );
  const roles = customProperties(
    readFileSync(new URL(`../${ROLES_FILE}`, import.meta.url), 'utf8'),
  );

  /** Textrolle auf Hintergrundrolle, WCAG AA für normalen Text. */
  const pairs = [
    ...[
      '--text-normal',
      '--text-muted',
      // Platzhalter und Hilfstexte sind Text, kein Schmuck: ebenfalls AA (Bauplan 9.1, Befund 8).
      '--text-faint',
      '--text-accent',
      '--text-error',
      '--text-success',
      '--text-warning',
    ].flatMap((text) => [
      [text, '--background-primary'],
      [text, '--background-secondary'],
    ]),
    ['--text-on-accent', '--interactive-accent'],
  ];

  for (const mode of ['body.theme-light', 'body.theme-dark']) {
    const vars = new Map([...palette.get('body'), ...palette.get(mode), ...roles.get('body')]);

    it.each(pairs)(`${mode}: %s auf %s erreicht 4,5:1`, (text, background) => {
      const fg = resolveColor(text, vars);
      const bg = resolveColor(background, vars);
      expect(fg, text).not.toBeNull();
      expect(bg, background).not.toBeNull();
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });
  }

  const design = customProperties(
    readFileSync(new URL(`../${DESIGN_FILE}`, import.meta.url), 'utf8'),
  );

  // Tooltip und Fehlerleiste, wo die Flächen anders als der Akzent mit dem Modus wechseln. Die
  // Fläche des Tooltips ist zu 90 % `--color-base-100`; mit dem Rest rechnet `resolveColor` nicht.
  for (const mode of ['body.theme-light', 'body.theme-dark']) {
    const vars = new Map([
      ...palette.get('body'),
      ...palette.get(mode),
      ...roles.get('body'),
      ...design.get(`${mode}:where(.mycel-design)`),
      ...design.get('body:where(.mycel-design)'),
    ]);

    it.each([
      ['--mycel-text-on-message', '--color-base-100'],
      ['--mycel-text-on-error', '--background-modifier-error'],
    ])(`neue Oberfläche, ${mode}: %s auf %s erreicht 4,5:1`, (text, background) => {
      expect(
        contrast(resolveColor(text, vars), resolveColor(background, vars)),
      ).toBeGreaterThanOrEqual(4.5);
    });
  }
});
