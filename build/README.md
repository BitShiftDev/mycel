# App-Icon

`icon.svg` ist die Quelle; `icon.png`, `icon.ico` und `icon.icns` entstehen daraus mit
`npm run icons:app` (`tools/icons/build-app-icon.mjs`, braucht `rsvg-convert`) und sind
eingecheckt. electron-builder liest sie aus `electron-builder.yml`, das Fenster nimmt `icon.png`
(`iconPath` in `apps/desktop-main/src/main.ts`; `tools/build-main.mjs` kopiert es neben `main.cjs`).

## Gestaltungsentscheidungen (Bauplan 8.1, „Rechte“)

Rein KI-gezeichnete Bilder sind vermutlich nicht urheberrechtlich geschützt; für das Zeichen der
Marke zählen deshalb die dokumentierten Entscheidungen. Claude hat das Motiv gewählt und
gezeichnet; die Abnahme durch Timo Mielek steht noch aus (Stand 2026-12-06).

- **Motiv:** ein Myzel, das Geflecht eines Pilzes. Der Name „Mycel“ ist das Bild: dünne Fäden
  (Hyphen) verzweigen sich von einem Zentrum zu Knoten, quer läuft ein dünner Faden zwischen zwei
  Knoten. Das steht für verknüpfte Notizen, ohne den Graphen der App als Diagramm nachzuzeichnen.
- **Abgrenzung:** keine Kristall-, Edelstein- oder Violettform, kein Zeichen, das an das Logo von
  Obsidian oder eines anderen Werkzeugs für Notizen erinnert. Keine Lucide-Pfade; alle Kurven sind
  von Hand gesetzt.
- **Farben:** Waldgrün als Grund (dunkel, damit das Icon auf hellen und dunklen Leisten trägt),
  Cremeweiß für das Geflecht (die Papierfarbe der hellen Palette), Bernstein für das Zentrum (der
  Hue 36 der Akzentfarbe). Festwerte, weil ein Programm-Icon nicht vom Theme abhängt; die
  Farbprüfung (`check:colors`) erfasst `build/` deshalb nicht.
- **Form:** abgerundetes Quadrat mit 10 % Rand, für alle Plattformen gleich. Auf macOS ist das die
  übliche Form; Windows und Linux zeigen das Bild, wie es ist.
- **Größen:** zehn Stufen von 16 bis 1024 px. Bei 16 px bleiben Zentrum und die fünf Hauptäste
  lesbar; die feinen Verzweigungen sind dort nur Rauschen und fallen nicht auf. Die dünnen Fäden
  sind absichtlich nicht für kleine Größen gedacht.
- **Noch offen:** Markenrecherche (Bauplan 12, Klasse 9) und die Anmeldung der Marke; ein
  eigenes Logo mit Schriftzug, falls es einen braucht.
