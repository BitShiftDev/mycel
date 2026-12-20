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
`bogen.png`, `bogen-gross.png`, `groessen.png` und `groessen-gross.png` sind Vorschauen,
gerendert mit `rsvg-convert` (etwa
`rsvg-convert -o docs/maskottchen/bogen-gross.png docs/maskottchen/bogen-gross.svg`).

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

## Große Fassung

Für Startseite, README und Release-Seite gibt es Myko ein zweites Mal, mit eigenen Bauteilen im
selben Skript (`LARGE_*`, `compose_large`): 46 × 44 Pixel, mit Kontur 48 × 46, alle Posen und
Schleifen wie die kleine, Dateien `myko-gross-<pose>[-animiert].svg` (`bogen-gross.png`). Abgenommen
am 2026-12-20.

- **Mehr Lamellen:** Unter dem Hutrand liegen drei Zeilen Lamellen, von vorn gesehen als
  senkrechte Streifen im Ton der Fäden; jede Zeile ist schmaler, so wölbt sich der Hut nach innen.
  Schräge Streifen, die zur Mitte laufen, sahen auf dieser Größe nach Rauschen aus.
- **Mehr Geflecht:** sechs Hyphen, spiegelbildlich, zwei davon zweigen ab, acht Knoten, innen je
  eine Querverbindung: ein Netz statt vier einzelner Fäden.
- **Proportionen:** Hut 38 Pixel breit, Stiel 18 (wie bei der kleinen knapp die Hälfte), Augen
  2 × 3 statt 1 × 2, Wangen und Mund an denselben Stellen wie dort.
- **Größe:** gedacht ab Faktor 2 (96 × 92 px). Bei Faktor 1 sind die Fäden zu fein, dort nimmt man
  die kleine (`groessen-gross.png`: die kleine bei 88 px, die große bei 48, 96 und 144 px).

## Größen

Eine Pose ist als SVG rund 7 kB (gezippt unter 1 kB), eine Animation 14 bis 30 kB, weil jedes
Bild ganz drinsteht; die große Fassung rund 20 kB je Pose und 40 kB je Animation (gezippt
wenige kB). Ins Startbundle gehört Myko nicht; `angular.json` kopiert `build/mascot/myko-*.svg` als Dateien
nach `mascot/` neben die Seite.

## In der App

| Stelle | Pose, Größe | Wann |
| --- | --- | --- |
| Startseite | große Fassung, 96 px: `winkt`, `ruhig`, `denkt` | Erststart, neben der Liste, solange ein Vault aufgeht |
| Neuer Tab | `ruhig`, 66 px; `schlaeft` im leeren Vault, `freude` im eben angelegten | ein Tab ohne Datei, mit den Wegen weiter |
| Suche ohne Treffer | `staunt`, 44 px | mit einem Satz zum nächsten Schritt |
| Suche, solange der Index läuft | `denkt`, 22 px | Zeile über der Trefferliste |
| Lesezeichen ohne Einträge | `schaut`, 44 px | mit den Wegen zum ersten Lesezeichen |
| Frühere Versionen ohne Snapshot | `schaut`, 44 px | mit dem Satz, wann Mycel sichert |
| Dateibaum im ganz leeren Vault | `schlaeft`, 44 px, mit Knopf „Neue Notiz“ | nur solange der Vault keinen Eintrag hat; das Element hängt hinter `.nav-files-container`, sonst ist das DOM des Dateibaums unverändert |
| Dateibaum, der nur ausgeblendete Formate enthält | `staunt`, 44 px, mit Zahl, Formaten und Knopf „Formate einblenden …“ (öffnet den Tab „Dateibaum“) | nur solange im Stamm ausschließlich Dateien liegen, die der Baum verbirgt; gleiche Stelle wie beim leeren Vault |
| Fehlerbanner | `traurig`, 22 px, steht still | neben jedem Fehler in Klartext |
| Hinweise (`showNotice` mit `mascot`) | 22 px, steht still: `freude` bei installiertem oder aktualisiertem Plugin, `schaut` bei neuer Version | nur Mycels eigene Hinweise, `Notice` der Plugins bleibt ohne |
| Über Mycel | `ruhig`, 66 px; `schaut`, wenn eine neue Version gefunden ist | Kopf des Tabs |
| Graph im Hauptbereich | 66 px: `staunt` bei leerem Filter, `schlaeft` ohne Notizen, `denkt` während des Index, `traurig` (still), wenn er nicht zeichnet | der lokale Graph in der Seitenleiste bleibt ohne |
| Fehlerzeile eines Community-Plugins | `traurig`, 22 px, steht still | Einstellungen → Community-Plugins |

Für reines DOM gibt es `createMascot` (API v2, `libs/api-v2/src/mascot/`), für Angular-Vorlagen
die Direktive `img[myMascot]` (`libs/ui/src/mascot/`). Beide setzen die Klasse `mycel-mascot`,
nur ganze Vielfache des Rasters (`scale` 1 bis 4) und `alt=""`; `variant: 'large'` nimmt die
große Fassung. Leere Zustände in Seitenleisten und Tabs teilen die Klassen `mycel-pane-empty` und
`mycel-pane-empty-title` (`link-panes.css`). Die Adresse ist gegen das
Hauptfenster aufgelöst, damit Myko auch in Popouts erscheint. Bei reduzierter Bewegung kommt die
stehende Pose (ein SVG als `<img>` bekommt die Einstellung nicht sicher); die Direktive folgt
einer Änderung sofort, `createMascot` beim nächsten Zeichnen. Banner und Hinweise stehen immer
still, weil Bewegung am Rand von der Arbeit ablenkt.

Abschalten: Einstellungen → Darstellung → „Myko anzeigen“. Der Wert liegt im `localStorage`
des Profils (`mycel.mascot`), gilt also auch ohne Vault und für alle Vaults auf dem Gerät; er
setzt `mycel-mascot-hidden` am `body`. Jede Stelle muss deshalb ohne Myko verständlich sein.

Bewusst ohne Myko: Editor, Leseansicht und Canvas (mitten in der Arbeit), „Keine Notiz
geöffnet“ in den Seitenleisten (stünde dreimal nebeneinander), Befehlspalette und Quick Switcher
(das DOM teilen sie mit Plugins) und die Statusleiste.

## README und Release-Seite

Im Kopf der README steht `myko-gross-winkt.svg` (Begrüßung), im Release-Text
(`.github/release-notes.md`) `myko-gross-freude.svg` (etwas ist geschafft), beide mit 96 × 92 px
und stehend: GitHub spielt animierte SVGs ab, die Bewegung lenkt dort aber vom Text ab.

- **SVG statt PNG:** dieselbe Datei wie in der App, kein zweites Bild, das veralten kann. Bei
  Skalierung 1,25 (im Browser verglichen) bleibt das SVG scharf, die Pixel sind höchstens um einen
  Bildpunkt ungleich breit; ein 4-fach gerendertes PNG wird beim Verkleinern weich. Bei Faktor 1
  und 2 sind beide gleich.
- **Kein `<picture>`:** Auf GitHub-Hell (`#ffffff`) und -Dunkel (`#0d1117`) trägt die Figur (in
  `rsvg-convert` geprüft); auf Dunkel verschwindet nur die braune Kontur, Hut, Stiel und Fäden
  bleiben klar.
- **Adresse im Release-Text:** absolut auf `raw.githubusercontent.com/…/main/build/mascot/`, weil
  Release-Texte keine relativen Pfade auflösen. Wer die Dateien umbenennt, bricht das Bild in alten
  Releases. In Mails von GitHub zeigen viele Programme kein SVG; dann steht der Alt-Text da.

## Keine gespiegelten Posen

Geprüft am 2026-12-20, nicht gebaut: An allen Stellen steht Myko links vom Text (Hinweise,
Fehlerbanner, Fehlerzeile eines Plugins, „Über Mycel“) oder darüber (leere Zustände, Startseite).
`schaut` blickt nach rechts, also schon zum Text. Ein Spiegelbild hätte außerdem das Licht von
rechts oben; wenn es einmal eine Stelle mit Text links von Myko gibt, gehört dafür ein eigenes
Gesicht (`FACES`, Augen nach links) in `tools/mascot/draw.py`, kein gespiegeltes Bild.

Alle Stellen neben Text sind hell und dunkel in der gebauten App angesehen (Hinweis auf eine neue
Version, „Über Mycel“ mit `schaut`, Fehlerzeile eines Plugins, Fehlerbanner, Suche ohne Treffer,
Lesezeichen, leerer Tab, leerer Dateibaum, ausgeblendete Dateien), ebenso Popout-Fenster mit
leerem Tab und leerem Dateibaum: Die Bilder laden dort über die Adresse des Hauptfensters.

## Offen

- Die Zeile zum laufenden Index in der Suche (`denkt`, 22 px) ist nur in Unit-Tests geprüft; in
  einem kleinen Vault ist der Index fertig, bevor man sie sieht.
- Bei Skalierungen wie 1,25 oder 1,4 sind Myko-Pixel in der App ungleich breit, weil ganze
  Vielfache des Rasters nur bei Faktor 1 und 2 auf ganze Bildpunkte fallen. Sichtbar ist das erst
  in der Vergrößerung.
