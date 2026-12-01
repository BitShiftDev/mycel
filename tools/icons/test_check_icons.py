"""Tests der Strukturprüfung (Bauplan 8.1, Ablauf Schritt 3).

Aufruf: python3 -m unittest discover -s tools/icons
"""

import unittest

from check_icons import check_manifest, check_svg

HEAD = (
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" '
    'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    'stroke-linejoin="round">'
)


def svg(body: str, head: str = HEAD) -> str:
    return f'{head}{body}</svg>'


ENTRY = {'wave': 1, 'group': 'Dateien', 'meaning': 'Datei', 'idea': 'Blatt'}


class CheckSvgTest(unittest.TestCase):
    def test_accepts_allowed_elements(self):
        body = (
            '<path d="M4 4h16"/><line x1="4" y1="8" x2="20" y2="8"/><circle cx="12" cy="12" r="2"/>'
            '<rect x="4" y="4" width="16" height="16" rx="2"/><polyline points="4 20 12 16 20 20"/>'
        )
        self.assertEqual(check_svg('ok', svg(body)), [])

    def test_rejects_changed_root_attribute(self):
        problems = check_svg('dick', svg('<path d="M4 4h16"/>', HEAD.replace('"2"', '"1.5"')))
        self.assertEqual(len(problems), 1)
        self.assertIn('stroke-width', problems[0])

    def test_rejects_extra_root_attribute(self):
        head = HEAD.replace('<svg ', '<svg class="x" ')
        self.assertIn('unerlaubtes Attribut', check_svg('a', svg('<path d="M1 1h1"/>', head))[0])

    def test_rejects_fill_and_color_on_child(self):
        problems = check_svg('voll', svg('<circle cx="12" cy="12" r="2" fill="currentColor"/>'))
        self.assertIn('fill', problems[0])

    def test_rejects_text_gradient_and_groups(self):
        for body in ('<text>A</text>', '<linearGradient/>', '<g><path d="M1 1h1"/></g>'):
            with self.subTest(body=body):
                self.assertIn('nicht erlaubt', check_svg('x', svg(body))[0])

    def test_rejects_empty_icon_and_broken_xml(self):
        self.assertIn('keine Formen', check_svg('leer', svg(''))[0])
        self.assertIn('kein gültiges XML', check_svg('kaputt', '<svg')[0])


class CheckManifestTest(unittest.TestCase):
    def test_accepts_matching_manifest(self):
        manifest = {'file': {**ENTRY, 'aliases': ['document']}, 'folder': ENTRY}
        self.assertEqual(check_manifest(manifest, {'file', 'folder'}), [])

    def test_reports_missing_entries_and_files(self):
        problems = check_manifest({'file': ENTRY}, {'folder'})
        self.assertEqual(len(problems), 2)

    def test_rejects_alias_collisions(self):
        manifest = {
            'file': {**ENTRY, 'aliases': ['folder', 'doc']},
            'folder': {**ENTRY, 'aliases': ['doc']},
        }
        problems = check_manifest(manifest, {'file', 'folder'})
        self.assertEqual(len(problems), 2)

    def test_rejects_reserved_prefix_and_missing_fields(self):
        problems = check_manifest({'lucide-file': {'wave': 1}}, {'lucide-file'})
        self.assertIn('ungültiger Name', problems[0])
        self.assertTrue(any('Feld meaning fehlt' in p for p in problems))


if __name__ == '__main__':
    unittest.main()
