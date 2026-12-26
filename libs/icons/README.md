# Icons

Eigenes Icon-Set. Lucide wird nicht ausgeliefert; Dateinamen sind Lucide-kompatible Namen, damit
`setIcon()` und `addRibbonIcon()` von Plugins sie finden.

Ein SVG pro Icon in `svg/<name>.svg`. Stilregeln, verbindlich:

- Raster 24 × 24, 2 px Innenabstand, Strichstärke 2, runde Enden und Ecken
- Nur Kontur: `stroke="currentColor"`, `fill="none"`
- Nur `path`, `line`, `circle`, `rect`, `polyline`; kein Text, keine Verläufe
- Erkennbar bei 16 px; geprüft bei 16, 20 und 24 px
- Neu gezeichnet, nie aus Lucide-Pfaden abgeleitet

Im Einzelnen, so wie die Skripte prüfen:

- Das `<svg>` trägt genau `xmlns`, `width="24"`, `height="24"`, `viewBox="0 0 24 24"`,
  `fill="none"`, `stroke="currentColor"`, `stroke-width="2"`, `stroke-linecap="round"` und
  `stroke-linejoin="round"`. Formen setzen keine eigenen Farb- oder Strichattribute, keine
  `transform` und keine Gruppen.
- 2 px Innenabstand heißt: Die Mittellinie jeder Form bleibt im Bereich 2..22, die Kontur also
  in 1..23.
- Punkte (etwa bei `ellipsis` oder `info`) sind Kreise mit kleinem Radius; der Strich macht sie
  zur gefüllten Scheibe.
- Dateitypen (`file-markdown`, `file-pdf` …) zeigen ein Bild des Inhalts, keine Buchstaben wie
  „PDF“ und keine Herstellerzeichen: Abkürzungen sind bei 16 px nicht lesbar, und Bildmarken
  gehören ihren Herstellern. Nur Markdown nutzt das frei verfügbare Zeichen M mit Pfeil.

## Manifest

`icons.json` führt jedes Icon mit Welle, Gruppe, Bedeutung und Bildidee und
optional `aliases`: weitere Namen, unter denen Plugins dasselbe Icon anfragen, etwa ältere Namen
(`cross`, `checkmark`, `gear`) oder umbenannte Lucide-Namen (`help-circle` → `circle-help`). Das
Präfix `lucide-` löst die Registry selbst auf und steht deshalb nicht im Manifest.

## Registry

`npm run icons:build` schreibt aus `svg/` und `icons.json` das Modul
`src/icon-set.generated.ts`; `@mycel/icons` liefert daraus mit
`mycelIconEntries()` alle Icons samt Aliasen für die `IconRegistry` aus API v2. Die Datei ist
eingecheckt und wird nicht von Hand bearbeitet; `npm run check:icons` scheitert, wenn sie nicht zu
den SVGs passt. Nach jedem neuen oder geänderten Icon läuft deshalb `npm run icons:build`.

## Prüfen und Kontaktbogen

```bash
npm run check:icons
```

Strukturprüfung ohne Abhängigkeiten (Python 3, Standardbibliothek): Wurzelattribute, erlaubte
Elemente, Abgleich mit dem Manifest, eindeutige Namen und Aliase. Läuft in `npm run check`.

```bash
npm run icons:sheet
```

Rendert alle Icons mit Playwright in Chromium, prüft den Innenabstand an der echten Geometrie und
schreibt nach `.cache/icons/`:

- `kontaktbogen.html`: Großansicht mit 1-px-Raster, daneben 16, 20 und 24 px; Umschalter hell/dunkel,
  Farben aus den Theme-Dateien des Renderers
- `kontaktbogen-hell.png`, `kontaktbogen-dunkel.png`: derselbe Bogen als Bild
- `lupe-16px-hell.png`, `lupe-16px-dunkel.png`: alle Icons in 16 px bei Gerätefaktor 1,
  ungeglättet fünffach vergrößert

Einmalig einzurichten (Playwright für Python, Apache-2.0):

```bash
python3 -m venv tools/icons/.venv
tools/icons/.venv/bin/pip install -r tools/icons/requirements.txt
```

Das Skript nimmt die venv selbst und nutzt das installierte Chromium; ein anderes Binary setzt
`MYCEL_CHROMIUM`. Ohne Systemchromium lädt `tools/icons/.venv/bin/playwright install chromium`
einen Browser nach.

## Wellen

| Welle | Inhalt | Icons |
| --- | --- | ---: |
| 1 | Kern-UI: Dateien, Dateitypen, Navigation, Arbeitsbereich, Status, Inhalt; dazu die häufigsten Namen aus der Korpus-Analyse | 80 |
| 2 | Eigene Funktionen (P4): Typen der Eigenschaften (`clock`, `square-check`), Seitenleisten (`bookmark`, `list-tree`, `footnote`), Bases (`table`), Graph und Canvas (`layout-dashboard`, `sticky-note`, `zoom-in`, `undo-2` …) | 18 |
| 3 | Startseite (Gate „alltagstauglich“): `hard-drive` für „läuft lokal“ | 1 |
| 4 | Plugins: alle Lucide-Namen, die in der Korpus-Analyse der 100 meistgeladenen Plugins mindestens drei Plugins anfragen, dazu naheliegende Geschwister (Kalender, Zwischenablage, Quadrat- und Kreis-Varianten); Aliase für ältere Lucide-Namen und für alte Namen aus Obsidians früherem Icon-Satz (`hashtag`, `sync`, `checkbox-glyph` …), zugeordnet nur nach Bedeutung des Namens | 95 |
| 5 | Plugins, zweite Runde: Namen, die im Tiefentest der 100 meistgeladenen Plugins fehlten und dort Fehler oder leere Knöpfe verursachten (`blocks`, `gauge`, `timer`, `bold` …), dazu weitere häufig angefragte Aliase | 22 |
| 6 | Eingang der neuen Oberfläche: `inbox`; Griff an Tabellenspalten: `grip-horizontal`; Sortieren im Tabellenmenü: `arrow-down-narrow-wide`, `arrow-down-wide-narrow` | 4 |
| 7 | Formatierungsleiste: `strikethrough` | 1 |
| 8 | Plugins, dritte Runde (Handgriffe in Git und Templater): `git-commit`, `git-merge`, `git-pull-request`, `diff`, `file-x`, `text-cursor` | 6 |
| 9 | Plugins, vierte Runde (Handgriffe in Copilot, Claudian und TaskNotes): Namen für Gespräche und Freigaben (`bot`, `brain`, `message-circle-more`, `shield-alert` …), Zweige (`git-fork`, `git-branch-plus` …) und Listen (`columns-3`, `list-collapse` …); Aliase für `calendar-with-checkmark`, `flag-triangle-right`, `badge-help`, `text-select` | 31 |
