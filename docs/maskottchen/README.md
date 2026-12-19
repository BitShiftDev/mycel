# Myko, das Maskottchen

Myko ist ein kleiner Pilz, der auf seinem Geflecht steht. Der Name „Mycel“ als Figur: Unter dem
Stiel fächern vier Hyphen auf und enden in Knoten, wie im App-Icon. Das steht für verknüpfte
Notizen, ohne ein Diagramm zu sein.

Die Bilder erzeugt `tools/mascot/draw.py` (`python3 -I tools/mascot/draw.py`) nach
`build/mascot/`, wie das App-Icon unter `build/`: feste Markenfarben gehören nicht in den Quelltext
des Renderers, den `check:colors` absucht. Myko besteht dort
aus Bauteilen als Textraster, ein Zeichen je Pixel: Hut, Stiel, Gesicht, Geflecht und Zusätze
(Arm, Sporen, „z“). Jede Pose ist eine Kombination daraus, also bleibt die Figur in allen Posen
gleich. Die SVGs nicht von Hand bearbeiten; das Skript löscht und schreibt sie bei jedem Lauf neu.
`bogen.png` und `groessen.png` sind Vorschauen, gerendert mit `rsvg-convert`.

## Charakter

Neugierig, freundlich, eher still. Myko sammelt und verbindet, er drängt sich nicht vor: Er
erscheint, wo die App sonst nur einen leeren Bereich oder einen Spinner zeigen würde, und nie
mitten in der Arbeit an einer Notiz. Er spricht nicht; die Texte daneben bleiben sachlich.

## Posen

| Pose | Datei | Wofür |
| --- | --- | --- |
| ruhig | `myko-ruhig.svg`, animiert mit Blinzeln | Grundform, Startseite, Über Mycel |
| blinzelt | `myko-blinzelt.svg` | nur als Bild der Animation |
| freude | `myko-freude.svg`, animiert mit Hüpfen | etwas ist geschafft: Vault angelegt, Plugin installiert |
| hüpft | `myko-huepft.svg` | nur als Bild der Animation |
| schaut | `myko-schaut.svg` | Hinweis daneben: neue Version, Tipp |
| denkt | `myko-denkt.svg`, animiert mit steigenden Sporen | Index läuft, Suche rechnet, Plugins laden |
| staunt | `myko-staunt.svg` | „Keine Treffer“, leere Ordner |
| traurig | `myko-traurig.svg` | Fehler in Klartext, Ordner nicht gefunden |
| schläft | `myko-schlaeft.svg`, animiert | leerer Vault, nichts zu tun |
| winkt | `myko-winkt.svg`, animiert | Erststart, Begrüßung |

Die Augen tragen den Ausdruck, der Hut bleibt immer gleich; so ist Myko auch klein sofort zu
erkennen. Für einen Fehler ist er traurig, nie ängstlich oder schuldbewusst: Der Fehler ist ein
Zustand, kein Vorwurf.

## Gestaltungsentscheidungen

- **Raster:** 20 × 21 Pixel, mit Kontur 22 × 23. Ganzzahlig vergrößern (22, 44, 66, 88 px),
  `shape-rendering="crispEdges"`. Bei 22 px sind Hut, Augen und Geflecht noch zu erkennen
  (`groessen.png`), für Icon-Größen unter 20 px ist er nicht gedacht.
- **Licht von links oben:** Lichtkante und Tupfen links, Schattenseite rechts an Hut und Stiel,
  der Stiel liegt oben im Schatten des Huts.
- **Farben** wie das App-Icon (`build/icon.svg`): Bernstein (Hue 36 der Akzentfarbe),
  Cremeweiß, Waldgrün für Augen und Mund, je eine Schattenstufe, zartes Rosa für die Wangen.
  Festwerte, weil die Figur eine Marke ist und nicht vom Theme abhängt. In der App kommt sie als
  Bild, nicht als CSS; `check:colors` erfasst `docs/` und `tools/` nicht.
- **Kontur** in dunklem Braun um alle Flächen, damit Creme auch auf hellem Grund trägt. Fäden und
  „z“ bekommen keine: Schräge Ein-Pixel-Linien würden zum Schachbrett, Buchstaben zum Fleck. Sie
  haben dafür einen mittleren Ton, der auf beiden Gründen sichtbar ist.
- **Bewegung:** wenige Bilder mit harten Wechseln (CSS `step-end`), wie Pixelkunst, keine
  Überblendung. Bei `prefers-reduced-motion` und in Programmen ohne CSS bleibt das erste Bild
  stehen; deshalb ist das erste Bild jeder Schleife die Pose, die allein Sinn ergibt.
  Die Animation tickt nur, solange das Bild sichtbar ist (im Browser geprüft: genau ein Bild je
  Zeitpunkt, Wechsel im vorgesehenen Takt).
- **Abgrenzung:** eigene Figur, keine Anlehnung an die Figur eines anderen Produkts; kein
  Kristall, nichts Violettes (siehe `build/README.md`).

## Größen

Eine Pose ist als SVG rund 7 kB (gezippt unter 1 kB), eine Animation 14 bis 30 kB, weil jedes
Bild ganz drinsteht. Ins Startbundle gehört Myko nicht; `angular.json` kopiert `build/mascot/myko-*.svg` als Dateien
nach `mascot/` neben die Seite.

## In der App

Die Startseite zeigt Myko im Kopf statt des App-Icons: `winkt` beim Erststart, `ruhig` neben der
Liste, `denkt`, solange ein Vault aufgeht. Bei reduzierter Bewegung nimmt sie die stehende Pose
(`myko-<pose>.svg`), weil ein SVG als `<img>` die Einstellung nicht sicher bekommt.
Wird das zu groß, zeichnet ein späterer Schritt je Animation nur die geänderten Pixel.

## Offen

- Weitere Einsätze: leere Zustände („Keine Treffer“), Fehlerbanner, Index im Hintergrund.
- Eine große Fassung (etwa 48 Pixel breit) für Startseite, README und Release-Seite, mit mehr
  Lamellen und Geflecht; die kleine bleibt für Hinweise und leere Zustände.
- Gespiegelte Posen (schaut nach links) und Myko neben Text in hellem und dunklem Theme prüfen.
