"""Kontaktbogen und Geometrieprüfung des Icon-Sets (Bauplan 8.1, Ablauf Schritte 3 und 4).

Rendert alle Icons aus libs/icons/svg mit Playwright in Chromium:

- prüft, dass jede Form mit ihrer Mittellinie im Bereich 2..22 bleibt (2 px Innenabstand),
- schreibt den Kontaktbogen als HTML-Seite mit Umschalter hell/dunkel,
- macht Bildschirmfotos in beiden Themes; die Icons stehen dort in 16, 20 und 24 px bei
  Gerätefaktor 1, also so pixelig wie auf einem normalen Bildschirm.

Die Farben kommen aus den Theme-Dateien des Renderers; der Bogen färbt nur über Rollen.

Aufruf: npm run icons:sheet  (oder python3 tools/icons/render_icons.py [--out DIR])
Einrichtung: siehe libs/icons/README.md
"""

from __future__ import annotations

import argparse
import base64
import html
import json
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ICONS_DIR = ROOT / 'libs' / 'icons'
SVG_DIR = ICONS_DIR / 'svg'
MANIFEST = ICONS_DIR / 'icons.json'
THEME_DIR = ROOT / 'apps' / 'desktop-renderer' / 'src' / 'theme'
VENV_DIR = Path(__file__).resolve().parent / '.venv'
VENV_PYTHON = VENV_DIR / 'bin' / 'python'
DEFAULT_OUT = ROOT / '.cache' / 'icons'

SIZES = (16, 20, 24)
DETAIL = 96
LOUPE_SCALE = 5
# Mittellinie im Raster 24: 2 px Innenabstand auf jeder Seite (libs/icons/README.md).
LIVE_MIN, LIVE_MAX = 2.0, 22.0
TOLERANCE = 0.05


def ensure_playwright() -> None:
    """Startet sich mit der venv neu, wenn das aktuelle Python kein Playwright hat."""
    try:
        import playwright  # noqa: F401
    except ImportError:
        # Vergleich über sys.prefix: das venv-Python ist nur ein Symlink auf das System-Python.
        if VENV_PYTHON.exists() and Path(sys.prefix).resolve() != VENV_DIR.resolve():
            os.execv(VENV_PYTHON, [str(VENV_PYTHON), __file__, *sys.argv[1:]])
        sys.exit(
            'Playwright für Python fehlt. Einrichtung:\n'
            '  python3 -m venv tools/icons/.venv\n'
            '  tools/icons/.venv/bin/pip install -r tools/icons/requirements.txt'
        )


def find_chromium() -> str | None:
    """Systemchromium bevorzugen, damit kein Browser-Download nötig ist."""
    configured = os.environ.get('MYCEL_CHROMIUM')
    if configured:
        return configured
    for candidate in ('chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable'):
        found = shutil.which(candidate)
        if found:
            return found
    return None  # Playwright nimmt dann seinen eigenen Browser, falls installiert.


def load_icons() -> list[dict]:
    """Icons in Manifest-Reihenfolge, damit Gruppen wie im Manifest erscheinen; Dateien ohne
    Eintrag hinten (check_icons.py meldet sie)."""
    manifest = json.loads(MANIFEST.read_text(encoding='utf-8'))
    files = {file.stem: file for file in SVG_DIR.glob('*.svg')}
    order = [name for name in manifest if name in files] + sorted(set(files) - set(manifest))
    icons = []
    for name in order:
        file = files[name]
        entry = manifest.get(name, {})
        icons.append(
            {
                'name': file.stem,
                'svg': file.read_text(encoding='utf-8').strip(),
                'group': entry.get('group', 'Ohne Gruppe'),
                'meaning': entry.get('meaning', ''),
                'idea': entry.get('idea', ''),
                'aliases': entry.get('aliases', []),
                'wave': entry.get('wave'),
            }
        )
    return icons


def detail_grid() -> str:
    """Hilfsraster für die Großansicht: Kästchen je 1 px, Linie am Innenabstand."""
    lines = []
    for i in range(25):
        cls = 'grid-pad' if i in (2, 22) else 'grid-line'
        lines.append(f'<line class="{cls}" x1="{i}" y1="0" x2="{i}" y2="24"/>')
        lines.append(f'<line class="{cls}" x1="0" y1="{i}" x2="24" y2="{i}"/>')
    return f'<svg class="grid" viewBox="0 0 24 24">{"".join(lines)}</svg>'


STYLE = """
body { margin: 0; font: 13px/1.4 system-ui, sans-serif;
  background: var(--background-primary); color: var(--text-normal); }
header { display: flex; gap: 16px; align-items: center; padding: 16px 24px;
  border-bottom: 1px solid var(--background-modifier-border); }
header h1 { font-size: 16px; margin: 0; }
header .meta { color: var(--text-muted); }
header button { margin-left: auto; font: inherit; color: var(--text-normal);
  background: var(--interactive-normal); border: 1px solid var(--background-modifier-border);
  border-radius: 6px; padding: 4px 10px; cursor: pointer; }
section { padding: 8px 24px 16px; }
h2 { font-size: 13px; font-weight: 600; color: var(--text-muted); margin: 12px 0 8px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 8px; }
.card { background: var(--background-secondary); border-radius: 8px; padding: 10px;
  display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; align-items: center; }
.detail { position: relative; width: 96px; height: 96px; grid-row: span 3;
  background: var(--background-primary); border-radius: 4px; }
.detail svg { position: absolute; inset: 0; width: 96px; height: 96px; }
.grid line { stroke-width: 0.03; stroke: var(--background-modifier-border); }
.grid .grid-pad { stroke-width: 0.06; stroke: var(--text-faint); }
.sizes { display: flex; gap: 10px; align-items: end; }
.sizes svg { display: block; }
.name { font: 600 12px ui-monospace, monospace; word-break: break-all; }
.meaning { color: var(--text-muted); font-size: 12px; }
.aliases { grid-column: span 2; color: var(--text-faint); font: 11px ui-monospace, monospace; }
.strip { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px 24px 24px; }
.strip svg { color: var(--text-muted); }
.icon { color: var(--text-normal); }
.loupe { display: grid; grid-template-columns: repeat(12, 16px); gap: 8px; width: max-content;
  padding: 8px; margin: 0 24px 24px; background: var(--background-primary); }
.loupe-view { margin: 0; background: var(--background-primary); }
.loupe-view img { display: block; image-rendering: pixelated; }
"""

SCRIPT = """
const params = new URLSearchParams(location.search);
function setTheme(dark) {
  document.body.classList.toggle('theme-dark', dark);
  document.body.classList.toggle('theme-light', !dark);
}
setTheme(params.get('theme') === 'dark');
document.querySelector('#toggle').addEventListener('click',
  () => setTheme(!document.body.classList.contains('theme-dark')));
"""


def sized(svg: str, size: int, cls: str = 'icon') -> str:
    return svg.replace('<svg ', f'<svg class="{cls}" style="width:{size}px;height:{size}px" ', 1)


def build_sheet(icons: list[dict]) -> str:
    theme_css = ''.join(
        (THEME_DIR / name).read_text(encoding='utf-8') for name in ('palette.css', 'roles.css')
    )
    groups: dict[str, list[dict]] = {}
    for icon in icons:
        groups.setdefault(icon['group'], []).append(icon)

    sections = []
    grid = detail_grid()
    for group, members in groups.items():
        cards = []
        for icon in members:
            sizes = ''.join(sized(icon['svg'], size) for size in SIZES)
            aliases = ', '.join(icon['aliases'])
            cards.append(
                f'<div class="card" title="{html.escape(icon["idea"])}" data-name="{icon["name"]}">'
                f'<div class="detail">{grid}{sized(icon["svg"], DETAIL)}</div>'
                f'<div class="name">{icon["name"]}</div>'
                f'<div class="meaning">{html.escape(icon["meaning"])}</div>'
                f'<div class="sizes">{sizes}</div>'
                + (f'<div class="aliases">auch: {html.escape(aliases)}</div>' if aliases else '')
                + '</div>'
            )
        sections.append(f'<section><h2>{html.escape(group)}</h2><div class="cards">{"".join(cards)}</div></section>')

    strip = ''.join(sized(icon['svg'], 16) for icon in icons)
    loupe = ''.join(sized(icon['svg'], 16) for icon in icons)
    return (
        '<!doctype html><html lang="de"><head><meta charset="utf-8">'
        '<title>Mycel – Kontaktbogen Icons</title>'
        f'<style>{theme_css}{STYLE}</style></head><body class="theme-light">'
        f'<header><h1>Kontaktbogen Icons</h1><span class="meta">{len(icons)} Icons · '
        'Großansicht mit 1-px-Raster und Innenabstand · daneben 16, 20, 24 px</span>'
        '<button id="toggle">Hell/Dunkel</button></header>'
        f'<h2 style="padding: 0 24px">Alle in 16 px, gedämpfte Textfarbe</h2>'
        f'<div class="strip">{strip}</div>'
        '<h2 style="padding: 0 24px">Lupe: 16 px bei Gerätefaktor 1, Reihenfolge wie unten</h2>'
        f'<div class="loupe">{loupe}</div>'
        f'{"".join(sections)}<script>{SCRIPT}</script></body></html>'
    )


# Tastet jede Form entlang ihres Umrisses ab und meldet Punkte außerhalb des Innenabstands.
# getPointAtLength arbeitet auf der Geometrie selbst, Bögen und Kurven inklusive.
GEOMETRY_JS = """
([min, max, tol]) => {
  const problems = [];
  for (const card of document.querySelectorAll('.card')) {
    const name = card.dataset.name;
    const svg = card.querySelector('.detail svg.icon');
    for (const el of svg.querySelectorAll('path, line, circle, rect, polyline')) {
      const length = el.getTotalLength();
      if (!(length > 0)) { problems.push(`${name}: <${el.localName}> ohne Länge`); continue; }
      const steps = Math.max(64, Math.ceil(length * 20));
      let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
      for (let i = 0; i <= steps; i++) {
        const p = el.getPointAtLength((length * i) / steps);
        lo = [Math.min(lo[0], p.x), Math.min(lo[1], p.y)];
        hi = [Math.max(hi[0], p.x), Math.max(hi[1], p.y)];
      }
      const f = (v) => v.toFixed(2);
      if (lo[0] < min - tol || lo[1] < min - tol || hi[0] > max + tol || hi[1] > max + tol) {
        problems.push(`${name}: <${el.localName}> reicht von (${f(lo[0])}, ${f(lo[1])}) ` +
          `bis (${f(hi[0])}, ${f(hi[1])}), erlaubt ${min}..${max}`);
      }
    }
  }
  return problems;
}
"""


def save_loupe(page, path: Path) -> None:
    """Vergrößert die echten 16-px-Pixel ohne Glättung, damit die Prüfung bei 16 px
    (Bauplan 8.1, Stilregeln) am Bild möglich ist und nicht nur am Bildschirm."""
    loupe = page.locator('.loupe')
    shot = loupe.screenshot()
    box = loupe.bounding_box()
    width = round(box['width'] * LOUPE_SCALE)
    data = base64.b64encode(shot).decode('ascii')
    page.evaluate(
        """([data, width]) => {
          document.body.innerHTML = '<figure class="loupe-view"></figure>';
          const img = new Image();
          img.src = 'data:image/png;base64,' + data;
          img.style.width = width + 'px';
          document.querySelector('.loupe-view').append(img);
          return img.decode();
        }""",
        [data, width],
    )
    page.locator('.loupe-view img').screenshot(path=path)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--out', type=Path, default=DEFAULT_OUT, help='Zielordner')
    args = parser.parse_args()

    ensure_playwright()
    from playwright.sync_api import sync_playwright

    icons = load_icons()
    out: Path = args.out
    out.mkdir(parents=True, exist_ok=True)
    sheet = out / 'kontaktbogen.html'
    sheet.write_text(build_sheet(icons), encoding='utf-8')

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=find_chromium())
        page = browser.new_page(viewport={'width': 1280, 'height': 900}, device_scale_factor=1)
        page.goto(sheet.as_uri())
        problems = page.evaluate(GEOMETRY_JS, [LIVE_MIN, LIVE_MAX, TOLERANCE])
        for theme, label in (('light', 'hell'), ('dark', 'dunkel')):
            page.goto(f'{sheet.as_uri()}?theme={theme}')
            page.screenshot(path=out / f'kontaktbogen-{label}.png', full_page=True)
            save_loupe(page, out / f'lupe-16px-{label}.png')
        browser.close()

    print(f'Kontaktbogen: {sheet}')
    print(f'Bilder: {out}/kontaktbogen-{{hell,dunkel}}.png, {out}/lupe-16px-{{hell,dunkel}}.png')
    if problems:
        print(f'Geometrie: {len(problems)} Problem(e)', file=sys.stderr)
        for problem in problems:
            print(f'  {problem}', file=sys.stderr)
        return 1
    print(f'Geometrie: {len(icons)} Icons innerhalb von {LIVE_MIN:g}..{LIVE_MAX:g}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
