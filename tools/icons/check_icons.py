"""Strukturprüfung des Icon-Sets nach den Stilregeln (Bauplan 8.1, Ablauf Schritt 3).

Prüft jede Datei in libs/icons/svg gegen die festen Wurzelattribute, die erlaubten Elemente und
das Manifest libs/icons/icons.json. Die Geometrie (2 px Innenabstand) prüft render_icons.py im
Browser, weil dafür Pfade mit Bögen ausgewertet werden müssen.

Nur Standardbibliothek, damit `npm run check` ohne venv läuft.
Aufruf: python3 tools/icons/check_icons.py
"""

from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ICONS_DIR = ROOT / 'libs' / 'icons'
SVG_DIR = ICONS_DIR / 'svg'
MANIFEST = ICONS_DIR / 'icons.json'

SVG_NS = 'http://www.w3.org/2000/svg'

# Wurzelattribute sind für jedes Icon gleich; Kinder dürfen sie nicht überschreiben, damit Themes
# die Farbe über currentColor steuern (Bauplan 7, Farbrollen).
ROOT_ATTRIBUTES = {
    'width': '24',
    'height': '24',
    'viewBox': '0 0 24 24',
    'fill': 'none',
    'stroke': 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
}

ELEMENT_ATTRIBUTES = {
    'path': {'d'},
    'line': {'x1', 'y1', 'x2', 'y2'},
    'circle': {'cx', 'cy', 'r'},
    'rect': {'x', 'y', 'width', 'height', 'rx', 'ry'},
    'polyline': {'points'},
}

NAME = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
# `lucide-` löst die Registry selbst als Alias auf (Bauplan 8.1, Schritt 5).
RESERVED_PREFIX = 'lucide-'
MANIFEST_FIELDS = {'wave', 'group', 'meaning', 'idea'}
OPTIONAL_FIELDS = {'aliases'}


def local_name(tag: str) -> tuple[str | None, str]:
    if tag.startswith('{'):
        ns, _, name = tag[1:].partition('}')
        return ns, name
    return None, tag


def check_svg(name: str, source: str) -> list[str]:
    """Fehler einer SVG-Datei; leere Liste, wenn sie den Stilregeln entspricht."""
    try:
        root = ET.fromstring(source)
    except ET.ParseError as error:
        return [f'{name}: kein gültiges XML ({error})']

    problems: list[str] = []
    ns, tag = local_name(root.tag)
    if ns != SVG_NS or tag != 'svg':
        return [f'{name}: Wurzel muss <svg> im SVG-Namensraum sein']

    for attribute, expected in ROOT_ATTRIBUTES.items():
        actual = root.get(attribute)
        if actual != expected:
            problems.append(f'{name}: <svg {attribute}="{actual}">, erwartet "{expected}"')
    for attribute in root.attrib:
        if attribute not in ROOT_ATTRIBUTES:
            problems.append(f'{name}: unerlaubtes Attribut <svg {attribute}>')

    if root.text and root.text.strip():
        problems.append(f'{name}: Text im <svg> ist nicht erlaubt')

    children = list(root)
    if not children:
        problems.append(f'{name}: keine Formen')
    for child in children:
        child_ns, child_tag = local_name(child.tag)
        allowed = ELEMENT_ATTRIBUTES.get(child_tag)
        if child_ns != SVG_NS or allowed is None:
            problems.append(f'{name}: Element <{child_tag}> nicht erlaubt')
            continue
        for attribute in child.attrib:
            if attribute not in allowed:
                problems.append(f'{name}: Attribut {attribute} an <{child_tag}> nicht erlaubt')
        if len(child) or (child.text and child.text.strip()):
            problems.append(f'{name}: <{child_tag}> darf keinen Inhalt haben')
        if child_tag == 'path' and not child.get('d', '').strip():
            problems.append(f'{name}: <path> ohne d')
    return problems


def check_manifest(manifest: dict, svg_names: set[str]) -> list[str]:
    """Abgleich von Manifest und Dateien; Namen und Aliase müssen eindeutig sein."""
    problems: list[str] = []
    names = set(manifest)

    for missing in sorted(svg_names - names):
        problems.append(f'{missing}: SVG ohne Eintrag in icons.json')
    for missing in sorted(names - svg_names):
        problems.append(f'{missing}: Eintrag in icons.json ohne SVG-Datei')

    seen_aliases: dict[str, str] = {}
    for name, entry in manifest.items():
        if not NAME.match(name) or name.startswith(RESERVED_PREFIX):
            problems.append(f'{name}: ungültiger Name')
        if not isinstance(entry, dict):
            problems.append(f'{name}: Eintrag muss ein Objekt sein')
            continue
        for field in sorted(MANIFEST_FIELDS - set(entry)):
            problems.append(f'{name}: Feld {field} fehlt')
        for field in sorted(set(entry) - MANIFEST_FIELDS - OPTIONAL_FIELDS):
            problems.append(f'{name}: unbekanntes Feld {field}')
        for alias in entry.get('aliases', []):
            if not NAME.match(alias) or alias.startswith(RESERVED_PREFIX):
                problems.append(f'{name}: ungültiger Alias {alias}')
            elif alias in names:
                problems.append(f'{name}: Alias {alias} ist schon ein Icon-Name')
            elif alias in seen_aliases:
                problems.append(f'{name}: Alias {alias} schon bei {seen_aliases[alias]}')
            else:
                seen_aliases[alias] = name
    return problems


def main() -> int:
    svg_files = sorted(SVG_DIR.glob('*.svg'))
    problems: list[str] = []
    for file in svg_files:
        problems += check_svg(file.stem, file.read_text(encoding='utf-8'))
    manifest = json.loads(MANIFEST.read_text(encoding='utf-8'))
    problems += check_manifest(manifest, {file.stem for file in svg_files})

    if problems:
        print(f'Icon-Prüfung: {len(problems)} Problem(e)', file=sys.stderr)
        for problem in problems:
            print(f'  {problem}', file=sys.stderr)
        return 1
    print(f'Icon-Prüfung: {len(svg_files)} Icons in Ordnung')
    return 0


if __name__ == '__main__':
    sys.exit(main())
