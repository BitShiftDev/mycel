# Icons

Eigenes Icon-Set, von Claude gezeichnet (Bauplan 8.1). Lucide wird nicht ausgeliefert; Dateinamen
sind Lucide-kompatible Namen, damit `setIcon()` und `addRibbonIcon()` von Plugins sie finden.

Ein SVG pro Icon in `svg/<name>.svg`. Stilregeln, verbindlich:

- Raster 24 × 24, 2 px Innenabstand, Strichstärke 2, runde Enden und Ecken
- Nur Kontur: `stroke="currentColor"`, `fill="none"`
- Nur `path`, `line`, `circle`, `rect`, `polyline`; kein Text, keine Verläufe
- Erkennbar bei 16 px; geprüft bei 16, 20 und 24 px
- Neu gezeichnet, nie aus Lucide-Pfaden abgeleitet
