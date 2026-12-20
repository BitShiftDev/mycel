"""Zeichnet Myko, das Maskottchen von Mycel, als Pixel-SVGs.

Myko entsteht aus Bauteilen (Hut, Stiel, Gesicht, Geflecht, Zusätze wie Arm oder Sporen), die
hier als Textraster stehen, ein Zeichen je Pixel. Das Skript setzt daraus jede Pose zusammen,
legt die Kontur darum und schreibt:

- `build/mascot/myko-<pose>.svg`: eine Pose, 16-fach vergrößert
- `build/mascot/myko-<pose>-animiert.svg`: kurze Schleifen aus mehreren Posen (CSS, hält bei
  `prefers-reduced-motion` auf dem ersten Bild); die Startseite nutzt sie, `angular.json`
  kopiert sie nach `mascot/` neben die Seite
- `build/mascot/myko-gross-<pose>[-animiert].svg`: dieselben Posen in der großen Fassung
  (48 × 46 statt 22 × 23, mit Lamellen und mehr Geflecht) für Startseite, README und Release
- `docs/maskottchen/bogen.svg` und `bogen-gross.svg`: alle Posen auf dunklem und hellem Grund

Die Bilder liegen wie das App-Icon unter `build/`, nicht im Renderer: Eine Marke hat feste
Farben, und `check:colors` sucht den Quelltext des Renderers nach solchen ab.

Farben sind die des App-Icons (build/icon.svg). Eigene Zeichnung, kein Vorbild nachgebaut.

Aufruf: python3 -I tools/mascot/draw.py
"""

from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'build' / 'mascot'
DOCS = ROOT / 'docs' / 'maskottchen'

# Zeichen → Farbe. Werte aus build/icon.svg, dazu je eine Schattenstufe.
COLORS = {
    'A': '#e8b25a',  # Bernstein: Hut
    'a': '#f3cd88',  # Lichtkante auf dem Hut, Sporen
    'D': '#b9843a',  # Bernstein dunkel: Hutrand, Schattenseite
    'C': '#f1e9d2',  # Cremeweiß: Stiel, Tupfen, Knoten
    'c': '#d6caa8',  # Creme im Schatten
    'H': '#a8946a',  # Hyphen: zurückgenommen, auf hellem und dunklem Grund sichtbar
    'E': '#14261e',  # Waldgrün dunkel: Augen, Mund
    'P': '#e79a7e',  # Wangen
    'O': '#2b2418',  # Kontur, damit Creme auch auf hellem Grund trägt
}

# Leinwand vor der Kontur. Oben bleiben drei Zeilen frei für Sporen und „z“.
WIDTH, HEIGHT, TOP = 20, 21, 3

# Licht von links oben: links Lichtkante, rechts Schatten, Tupfen ungleich verteilt.
CAP = [
    '......AAAA......',
    '....AaaaAAAA....',
    '...AaaCCAAAAD...',
    '..AaAACCAAACCD..',
    '.AaAAAAAAAACCAD.',
    '.ACCAAAAAAAAAAD.',
    'AACCAAAAAAAAADDD',
    'DDDDDDDDDDDDDDDD',
]
CAP_X = 2

# Stiel: oben im Schatten des Huts, rechts Schattenkante, unten breiter Fuß.
STEM = [
    'cccccccc',
    'CCCCCCCc',
    'CCCCCCCc',
    'CCCCCCCc',
    'CCCCCCCc',
    'CCCCCCCc',
]
STEM_X = 6
FOOT = 'cCCCCCCCCc'
FOOT_X = 5

# Geflecht: vier Hyphen fächern vom Fuß auf und enden in Knoten wie im App-Icon. Die erste
# Zeile wiederholt sich, wenn Myko hüpft; die Knoten bleiben am Boden.
ROOT_NECK = '.....H..H..H..H.....'
ROOTS = [
    '....H...H..H...H....',
    '...C...C....C...C...',
]

# Gesichter liegen auf den Stielzeilen 1 bis 5; '.' lässt den Stiel stehen.
FACES = {
    'ruhig': ['........', '.E....E.', '.E....E.', '.P....P.', '........'],
    'blinzelt': ['........', '........', 'EE....EE', '.P....P.', '........'],
    'freude': ['........', '.E....E.', '.E....E.', '.PE..EP.', '...EE...'],
    'schaut': ['........', '..E....E', '..E....E', '.P....P.', '........'],
    'denkt': ['.E....E.', '.E....E.', '........', '.P....P.', '........'],
    'staunt': ['.EE..EE.', '.EE..EE.', '........', '...EE...', '...EE...'],
    'traurig': ['........', '.E....E.', '.E....E.', '...EE...', '..E..E..'],
    'schlaeft': ['........', '........', 'EE....EE', '........', '...EE...'],
}

# Zusätze: (x, y, Raster) auf der Leinwand vor der Kontur.
# „z“ im Ton der Fäden und ohne Kontur, sonst verschmelzen die Buchstaben zu einem Fleck.
Z_SMALL = (13, 1, ['HHH', '.H.', 'HHH'])
Z_BIG = (16, 0, ['HHHH', '..H.', '.H..', 'HHHH'])
ARM_UP = [(14, 14, ['HH']), (16, 13, ['H']), (17, 12, ['H']), (18, 11, ['H']), (19, 10, ['C'])]
ARM_DOWN = [(14, 14, ['HHHH']), (18, 13, ['H']), (19, 12, ['C'])]


def spores(*points: tuple[int, int]) -> list[tuple[int, int, list[str]]]:
    return [(x, y, ['a']) for x, y in points]


@dataclass
class Pose:
    face: str
    lift: int = 0
    extras: list[tuple[int, int, list[str]]] = field(default_factory=list)


POSES = {
    'ruhig': Pose('ruhig'),
    'blinzelt': Pose('blinzelt'),
    'freude': Pose('freude'),
    'schaut': Pose('schaut'),
    'denkt': Pose('denkt', extras=spores((4, 2), (15, 0))),
    'staunt': Pose('staunt'),
    'traurig': Pose('traurig'),
    'schlaeft': Pose('schlaeft', extras=[Z_SMALL, Z_BIG]),
    'winkt': Pose('freude', extras=ARM_UP),
    'huepft': Pose('freude', lift=1),
}

# Schleifen: (Pose, Dauer in ms). Bewusst wenige Bilder, damit es nach Pixelkunst aussieht.
ANIMATIONS = {
    'ruhig': [(POSES['ruhig'], 3200), (POSES['blinzelt'], 160)],
    'freude': [(POSES['freude'], 700), (POSES['huepft'], 180), (POSES['freude'], 120),
               (POSES['huepft'], 180)],
    'winkt': [(POSES['winkt'], 280), (Pose('freude', extras=ARM_DOWN), 280)],
    'denkt': [
        (Pose('denkt', extras=spores((4, 2), (15, 0))), 260),
        (Pose('denkt', extras=spores((5, 1))), 260),
        (Pose('denkt', extras=spores((4, 0), (15, 2))), 260),
        (Pose('denkt', extras=spores((16, 1))), 260),
    ],
    'schlaeft': [(Pose('schlaeft', extras=[Z_SMALL]), 700),
                 (Pose('schlaeft', extras=[Z_SMALL, Z_BIG]), 700)],
}


# --- Große Fassung -------------------------------------------------------------------------
#
# Für Startseite, README und Release-Seite: dieselbe Figur mit mehr Lamellen und Geflecht, 46 × 44
# Pixel vor der Kontur (48 × 46 mit ihr), gedacht ab 96 px (Faktor 2). Die kleine bleibt für
# Hinweise und leere Zustände; unter 96 px wird die große zu fein.

LARGE_WIDTH, LARGE_HEIGHT, LARGE_TOP = 46, 44, 4

# Licht von links oben wie bei der kleinen: Lichtkante links, Schattenseite rechts, unten der Rand.
LARGE_CAP = [
    '..............AAaaaAAAAA..............',
    '...........AaaaaAAAAAAAAAAA...........',
    '........AaaACCCAAAAAAAAAAAAAAD........',
    '......AaaAAACCcAAAAAAACCCCAAAAAD......',
    '....AaaAAAAAAAAAAAAAAACCCCAAAAAAAD....',
    '...AaaAAAAAAAAAAAAAAAACCCcAAAAAAADD...',
    '..AaaAAAAAAAAAAAAAAAAAAAAAAAAAAAAADD..',
    '..AaaACCCAAAAAAAAAAAAAAAAAAAAAAAAADD..',
    '.AAAAACCcAAAAAAAAAAAAAAAAAAAAAAAAAADD.',
    '.AAAAAAAAAAAAAACCAAAAAAAAAAACCCAAAADD.',
    'AAAAAAAAAAAAAAACcAAAAAAAAAAACCcAAAADDD',
    'AAAAAAAAAAAAAAAAAAAAACCAAAAAAAAAAAADDD',
    'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADDD',
    'DDAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADDDDD',
    'DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD',
]
LARGE_CAP_X = 4

# Lamellen unter dem Hutrand, von vorn gesehen als senkrechte Streifen; jede Zeile ist schmaler.
LARGE_GILLS = [
    'ccHccHccHccHccHccccHccHccHccHccHcc',
    '...ccHccHccHccHccccHccHccHccHcc...',
    '......ccHccHccHccccHccHccHcc......',
]
LARGE_GILLS_X = 6

LARGE_STEM = [
    'cccccccccccccccccc',
    'cccccccccccccccccc',
    'CCCCCCCCCCCCCCCCcc',
    'CCCCCCCCCCCCCCCCcc',
    'CCCCCCCCCCCCCCCCcc',
    'CCCCCCCCCCCCCCCCcc',
    'CCCCCCCCCCCCCCCCcc',
    'CCCCCCCCCCCCCCCCcc',
    'CCCCCCCCCCCCCCCCcc',
    'CCCCCCCCCCCCCCCCcc',
]
LARGE_STEM_X = 14

# Fuß, breiter als der Stiel.
LARGE_FOOT = [
    '.cCCCCCCCCCCCCCCCCCcc.',
    'cCCCCCCCCCCCCCCCCCCCcc',
]
LARGE_FOOT_X = 12

# Geflecht: sechs Hyphen fächern spiegelbildlich auf, zwei zweigen ab, acht Knoten, innen je eine
# Querverbindung. Die erste Zeile wiederholt sich, wenn Myko hüpft.
LARGE_ROOTS = [
    '..............H...H..H..H..H...H..............',
    '............HH...H...H..H...H...HH............',
    '..........HH.....H...H..H...H.....HH..........',
    '........HHH.....H....H..H....H.....HHH........',
    '.....CCH.H......H...H....H...H......H.HCC.....',
    '.....CC..H.....H....H....H....H.....H..CC.....',
    '........H....CCH....H....H....HCC....H........',
    '........H....CC.H...H....H...H.CC....H........',
    '.......CC........HHCC....CCHH........CC.......',
    '.......CC..........CC....CC..........CC.......',
]

# Gesichter liegen auf den Stielzeilen 0 bis 8; '.' lässt den Stiel stehen.
LARGE_FACES = {
    'ruhig': [
        '..................',
        '..................',
        '..................',
        '....EE......EE....',
        '....EE......EE....',
        '....EE......EE....',
        '..PP..........PP..',
        '..................',
        '..................',
    ],
    'blinzelt': [
        '..................',
        '..................',
        '..................',
        '..................',
        '..................',
        '...EEE......EEE...',
        '..PP..........PP..',
        '..................',
        '..................',
    ],
    'freude': [
        '..................',
        '..................',
        '..................',
        '....EE......EE....',
        '....EE......EE....',
        '....EE......EE....',
        '..PP...E..E...PP..',
        '........EE........',
        '..................',
    ],
    'schaut': [
        '..................',
        '..................',
        '..................',
        '......EE......EE..',
        '......EE......EE..',
        '......EE......EE..',
        '..PP..........PP..',
        '..................',
        '..................',
    ],
    'denkt': [
        '..................',
        '....EE......EE....',
        '....EE......EE....',
        '....EE......EE....',
        '..................',
        '..................',
        '..PP..........PP..',
        '..................',
        '..................',
    ],
    'staunt': [
        '..................',
        '..................',
        '...EEE......EEE...',
        '...EEE......EEE...',
        '...EEE......EEE...',
        '..................',
        '........EE........',
        '........EE........',
        '........EE........',
    ],
    'traurig': [
        '..................',
        '..................',
        '..................',
        '....EE......EE....',
        '....EE......EE....',
        '....EE......EE....',
        '..................',
        '........EE........',
        '.......E..E.......',
    ],
    'schlaeft': [
        '..................',
        '..................',
        '..................',
        '..................',
        '..................',
        '...EEE......EEE...',
        '..................',
        '........EE........',
        '..................',
    ],
}

# Zusätze: (x, y, Raster) auf der Leinwand vor der Kontur. Der Arm setzt rechts am Stiel an.
LARGE_Z_SMALL = (31, 1, ['HHH', '.H.', 'HHH'])
LARGE_Z_BIG = (36, 0, ['HHHHH', '...H.', '..H..', '.H...', 'HHHHH'])
LARGE_ARM_UP = [(32, 19, [
    '..........CC',
    '..........CC',
    '.........H..',
    '........H...',
    '.......H....',
    '......H.....',
    '....HH......',
    '...H........',
    '.HH.........',
    'H...........',
])]
LARGE_ARM_DOWN = [(32, 28, [
    'H.........',
    '.HH.....CC',
    '...HHHHHCC',
])]

LARGE_POSES = {
    'ruhig': Pose('ruhig'),
    'blinzelt': Pose('blinzelt'),
    'freude': Pose('freude'),
    'schaut': Pose('schaut'),
    'denkt': Pose('denkt', extras=spores((9, 3), (35, 1))),
    'staunt': Pose('staunt'),
    'traurig': Pose('traurig'),
    'schlaeft': Pose('schlaeft', extras=[LARGE_Z_SMALL, LARGE_Z_BIG]),
    'winkt': Pose('freude', extras=LARGE_ARM_UP),
    'huepft': Pose('freude', lift=2),
}

LARGE_ANIMATIONS = {
    'ruhig': [(LARGE_POSES['ruhig'], 3200), (LARGE_POSES['blinzelt'], 160)],
    'freude': [(LARGE_POSES['freude'], 700), (LARGE_POSES['huepft'], 180),
               (LARGE_POSES['freude'], 120), (LARGE_POSES['huepft'], 180)],
    'winkt': [(LARGE_POSES['winkt'], 280), (Pose('freude', extras=LARGE_ARM_DOWN), 280)],
    'denkt': [
        (Pose('denkt', extras=spores((9, 3), (35, 1))), 260),
        (Pose('denkt', extras=spores((11, 1))), 260),
        (Pose('denkt', extras=spores((9, 0), (35, 3))), 260),
        (Pose('denkt', extras=spores((37, 2))), 260),
    ],
    'schlaeft': [(Pose('schlaeft', extras=[LARGE_Z_SMALL]), 700),
                 (Pose('schlaeft', extras=[LARGE_Z_SMALL, LARGE_Z_BIG]), 700)],
}


def stamp(canvas: list[list[str]], x: int, y: int, grid: list[str]) -> None:
    for dy, row in enumerate(grid):
        for dx, ch in enumerate(row):
            if ch == '.':
                continue
            if not (0 <= x + dx < len(canvas[0]) and 0 <= y + dy < len(canvas)):
                raise SystemExit(f'Pixel außerhalb der Leinwand: {x + dx}, {y + dy}')
            canvas[y + dy][x + dx] = ch


def compose(pose: Pose) -> list[str]:
    canvas = [['.'] * WIDTH for _ in range(HEIGHT)]
    top = TOP - pose.lift
    stamp(canvas, CAP_X, top, CAP)
    stem_y = top + len(CAP)
    stamp(canvas, STEM_X, stem_y, STEM)
    stamp(canvas, STEM_X, stem_y + 1, FACES[pose.face])
    foot_y = stem_y + len(STEM)
    stamp(canvas, FOOT_X, foot_y, [FOOT])
    roots = [ROOT_NECK] * (1 + pose.lift) + ROOTS
    stamp(canvas, 0, foot_y + 1, roots)
    for x, y, grid in pose.extras:
        stamp(canvas, x, y, grid)
    return outline([''.join(row) for row in canvas])


def compose_large(pose: Pose) -> list[str]:
    """Wie {@link compose}, aus den Bauteilen der großen Fassung."""
    canvas = [['.'] * LARGE_WIDTH for _ in range(LARGE_HEIGHT)]
    top = LARGE_TOP - pose.lift
    stamp(canvas, LARGE_CAP_X, top, LARGE_CAP)
    gills_y = top + len(LARGE_CAP)
    stamp(canvas, LARGE_GILLS_X, gills_y, LARGE_GILLS)
    stem_y = gills_y + len(LARGE_GILLS)
    stamp(canvas, LARGE_STEM_X, stem_y, LARGE_STEM)
    stamp(canvas, LARGE_STEM_X, stem_y, LARGE_FACES[pose.face])
    foot_y = stem_y + len(LARGE_STEM)
    stamp(canvas, LARGE_FOOT_X, foot_y, LARGE_FOOT)
    roots = [LARGE_ROOTS[0]] * pose.lift + LARGE_ROOTS
    stamp(canvas, 0, foot_y + len(LARGE_FOOT), roots)
    for x, y, grid in pose.extras:
        stamp(canvas, x, y, grid)
    return outline([''.join(row) for row in canvas])


def outline(grid: list[str]) -> list[str]:
    """Legt einen Rand um die Figur: jedes leere Feld neben einem gefüllten wird Kontur.

    Fäden (H) bekommen keinen Rand: Schräge Linien aus einzelnen Pixeln würden sonst zu einem
    Schachbrett. Sie tragen auf hellem Grund über ihren dunkleren Ton. Das Raster wächst um ein
    Feld je Seite.
    """
    w, h = len(grid[0]) + 2, len(grid) + 2
    padded = ['.' * w] + ['.' + row + '.' for row in grid] + ['.' * w]
    out = []
    for y in range(h):
        row = []
        for x in range(w):
            ch = padded[y][x]
            if ch == '.' and any(
                0 <= x + dx < w and 0 <= y + dy < h and padded[y + dy][x + dx] not in '.H'
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
            ):
                ch = 'O'
            row.append(ch)
        out.append(''.join(row))
    return out


def rects(grid: list[str], ox: int = 0, oy: int = 0) -> str:
    """Ein `rect` je waagerechtem Lauf gleicher Farbe, damit die Datei klein bleibt."""
    parts = []
    for y, row in enumerate(grid):
        x = 0
        while x < len(row):
            ch = row[x]
            run = 1
            while x + run < len(row) and row[x + run] == ch:
                run += 1
            if ch != '.':
                parts.append(
                    f'<rect x="{ox + x}" y="{oy + y}" width="{run}" height="1" fill="{COLORS[ch]}"/>'
                )
            x += run
    return '\n  '.join(parts)


def svg_open(w: int, h: int, scale: int) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w * scale}" height="{h * scale}" '
        f'viewBox="0 0 {w} {h}" shape-rendering="crispEdges">\n'
    )


def figure_svg(grid: list[str], scale: int = 16) -> str:
    return svg_open(len(grid[0]), len(grid), scale) + f'  {rects(grid)}\n</svg>\n'


def animated_svg(frames: list[tuple[Pose, int]], scale: int = 16, draw=None) -> str:
    """Bilder übereinander, je eines sichtbar; CSS schaltet sie hart um (step-end).

    Ohne Animation (prefers-reduced-motion oder ein Programm ohne CSS) bleibt das erste Bild.
    """
    total = sum(ms for _, ms in frames)
    grids = [(draw or compose)(pose) for pose, _ in frames]
    css = [f'g {{ animation: {total}ms step-end infinite; }}', 'g + g { opacity: 0; }']
    start = 0
    for i, (_, ms) in enumerate(frames):
        a = start / total * 100
        b = (start + ms) / total * 100
        first = 1 if i == 0 else 0
        css.append(
            f'@keyframes f{i} {{ 0% {{ opacity: {first}; }} {a:.3f}% {{ opacity: 1; }} '
            f'{b:.3f}% {{ opacity: 0; }} 100% {{ opacity: {first}; }} }}'
        )
        css.append(f'.f{i} {{ animation-name: f{i}; }}')
        start += ms
    css.append('@media (prefers-reduced-motion: reduce) { g { animation: none; } }')
    layers = '\n'.join(f'  <g class="f{i}">\n  {rects(g)}\n  </g>' for i, g in enumerate(grids))
    return (
        svg_open(len(grids[0][0]), len(grids[0]), scale)
        + '  <style>\n    ' + '\n    '.join(css) + '\n  </style>\n'
        + layers + '\n</svg>\n'
    )


def sheet_svg(grids: list[list[str]], per_row: int = 5, scale: int = 8) -> str:
    """Alle Posen, oben auf dunklem, unten auf hellem Grund."""
    gw, gh = len(grids[0][0]), len(grids[0])
    pad = 2
    cols = per_row
    rows = -(-len(grids) // per_row)
    band_w = cols * (gw + pad) + pad
    band_h = rows * (gh + pad) + pad
    body = []
    for band, bg in enumerate(('#1f3a2d', '#f6f4ef')):
        oy = band * band_h
        body.append(f'<rect x="0" y="{oy}" width="{band_w}" height="{band_h}" fill="{bg}"/>')
        for i, grid in enumerate(grids):
            gx = pad + (i % cols) * (gw + pad)
            gy = oy + pad + (i // cols) * (gh + pad)
            body.append(rects(grid, gx, gy))
    return svg_open(band_w, 2 * band_h, scale) + '  ' + '\n  '.join(body) + '\n</svg>\n'


def main() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)
    for old in ASSETS.glob('myko-*.svg'):
        old.unlink()
    grids = []
    for name, pose in POSES.items():
        grid = compose(pose)
        grids.append(grid)
        (ASSETS / f'myko-{name}.svg').write_text(figure_svg(grid), encoding='utf-8')
    for name, frames in ANIMATIONS.items():
        (ASSETS / f'myko-{name}-animiert.svg').write_text(animated_svg(frames), encoding='utf-8')
    (DOCS / 'bogen.svg').write_text(sheet_svg(grids), encoding='utf-8')

    large = []
    for name, pose in LARGE_POSES.items():
        grid = compose_large(pose)
        large.append(grid)
        (ASSETS / f'myko-gross-{name}.svg').write_text(figure_svg(grid, 8), encoding='utf-8')
    for name, frames in LARGE_ANIMATIONS.items():
        (ASSETS / f'myko-gross-{name}-animiert.svg').write_text(
            animated_svg(frames, 8, compose_large), encoding='utf-8'
        )
    (DOCS / 'bogen-gross.svg').write_text(sheet_svg(large, scale=4), encoding='utf-8')


if __name__ == '__main__':
    main()
