<p align="center">
  <img src="https://raw.githubusercontent.com/BitShiftDev/mycel/main/build/mascot/myko-gross-freude.svg" alt="Myko, das Maskottchen von Mycel, ein kleiner Pilz in Pixelgrafik, freut sich." width="96" height="92">
</p>

Mycel ist eine freie Desktop-App für Notizen in Markdown, kompatibel mit Obsidian-Plugins. 0.1.0 ist
**die erste Version, die keine Beta mehr ist**.

_Mycel is a free desktop app for Markdown notes, compatible with Obsidian plugins, now also in
English. Read the [README](https://github.com/BitShiftDev/mycel#readme) to get started._

> [!IMPORTANT]
> Mycel schreibt in deine Notizen und benennt Dateien um (Links ziehen mit). Mach vor dem ersten
> Öffnen eines wichtigen Vaults ein Backup.

**Von einer Beta umsteigen:** 0.1.0-beta.2 bietet dir diese Version unter Windows und Linux in der App
an. Unter macOS und mit 0.1.0-beta.1 installierst du sie von Hand. Deine Notizen und Einstellungen
bleiben, wie sie sind.

<p align="center">
  <img src="https://raw.githubusercontent.com/BitShiftDev/mycel/main/docs/images/editor-hell.png" alt="Mycel mit einer Notiz in der Live Preview: links die Navigation mit Dateibaum, in der Mitte Eigenschaften und eine bearbeitbare Tabelle, rechts das Umfeld mit kleiner Karte und Gliederung." width="720">
</p>

## Neu in dieser Version

- **Sync über Git:** Vault mit einem Repository verbinden, etwa einem privaten auf GitHub, und auf
  Knopfdruck oder von selbst abgleichen. Haben zwei Geräte dieselbe Stelle geändert, bleiben beide
  Fassungen, und die Ansicht „Konflikte“ zeigt sie nebeneinander. Git ab Version 2.38 muss
  installiert sein; [Sync einrichten](https://github.com/BitShiftDev/mycel/blob/main/docs/sync.md)
  erklärt den Weg, auch fürs Handy.
- **Studium oder Arbeit:** Im Profil „Arbeit“ stehen Projekte, Besprechungen und Fristen da statt
  Fächer, Vorlesungen und Klausuren, dazu Vorlagen und Zuständige für Aufgaben.
- **Englisch:** Die ganze Oberfläche gibt es auf Deutsch und Englisch.
- **Schreiben:** eine Formatierungsleiste mit eigenen Knöpfen, Vorschläge nach `[[` und `#`, Bilder
  aus der Zwischenablage. Tabellen bearbeitest du mit der Maus: ziehen, sortieren, Zellen markieren
  und mit Excel, Calc oder Google Sheets austauschen.
- **Lernen:** „Heute“ zeigt deinen Lernplan, Mycel fragt Karteikarten ab, und Text aus einem PDF
  landet als Zitat mit Seitenzahl in der Notiz.
- **Ansehen und ausgeben:** Notizen als PDF speichern oder drucken, draw.io-Diagramme öffnen, eigene
  Farbthemes anlegen.
- **Sicherer speichern:** Ändert ein anderes Programm eine Notiz, während du darin schreibst, führt
  Mycel beide Fassungen zusammen, statt eine zu überschreiben.
- **Schneller:** Mit 10.000 Notizen ist der Index nach etwa 15 statt 45 Sekunden fertig.

## Das ist drin

- **Schreiben:** Live Preview mit Tabellen, Callouts, Formeln, Diagrammen und Einbettungen,
  Eigenschaften als Formular, Rechtschreibprüfung, tägliche Notizen und Vorlagen.
- **Ordnen:** Volltextsuche, Backlinks, Graph, Canvas, Bases-Tabellen, PDF, Lesezeichen, Tabs und
  eigene Fenster.
- **Plugins und Themes:** Community-Plugins aus `.obsidian/` laufen über eine eigene
  Kompatibilitätsschicht, erst wenn du dem Vault vertraust; neue installierst du aus
  GitHub-Releases. Themes und CSS-Snippets wirken wie gewohnt.
- **Bedienung:** Umbenennen, Verschieben und Löschen sofort mit „Rückgängig“, Links ziehen mit;
  Fehler in Klartext, alles per Tastatur.

## Herunterladen

| System                | Datei                             |
| --------------------- | --------------------------------- |
| Windows (x64)         | `Mycel-Setup-<Version>-x64.exe`   |
| macOS (Apple Silicon) | `Mycel-<Version>-arm64.dmg`       |
| macOS (Intel)         | `Mycel-<Version>-x64.dmg`         |
| Linux (x64)           | `Mycel-<Version>-x86_64.AppImage` |
| Linux (arm64)         | `Mycel-<Version>-arm64.AppImage`  |
| Android (ab 11)       | `Mycel-<Version>-android.apk`     |

Die Pakete haben **kein Zertifikat von Microsoft oder Apple**:

- **Windows:** SmartScreen warnt. „Weitere Informationen“ → „Trotzdem ausführen“.
- **macOS:** Systemeinstellungen → Datenschutz & Sicherheit → „Dennoch öffnen“.
- **Linux:** `chmod +x` auf die Datei, dann starten.

Prüfsummen stehen in `SHA256SUMS.txt`:

```bash
sha256sum --check --ignore-missing SHA256SUMS.txt
```

Herkunftsnachweis prüfen (GitHub CLI): `gh attestation verify <Datei> --repo BitShiftDev/mycel`.
Die mitgelieferten npm-Pakete stehen in `Mycel-<Version>-sbom.cdx.json` (CycloneDX).

## Gut zu wissen

- Ausprobiert ist Mycel vor allem unter Linux. Unter Windows laufen automatische Tests nur für
  Installation und Update, unter macOS bisher keine.
- Oberfläche auf Deutsch und Englisch, umstellbar unter Einstellungen → Darstellung.
- Die 100 meistgeladenen Community-Plugins laden alle, 84 bestehen den Test ohne Internet. Woran die
  übrigen scheitern, steht in der README unter „Bekannte Einschränkungen“.
- Mycel fragt beim Start höchstens einmal am Tag die öffentliche Release-Liste auf GitHub ab
  (abschaltbar unter Einstellungen → Über Mycel). Von einer neuen Version prüft es die signierte
  Update-Datei (`mycel-update.json`). Unter Windows und Linux lädt und installiert es sie auf
  deinen Klick, unter macOS lädst du das Paket selbst.
- Die Rechtschreibprüfung ist die von Chromium. Unter Windows und Linux lädt es das Wörterbuch
  einer Sprache einmalig vom Server von Google (beim ersten Start die Systemsprache), danach prüft
  es offline; Mycel sendet keinen Text. Unter macOS prüft das System. Ausprobiert ist sie bisher nur
  unter Linux.
- Fehler meldest du über den Befehl „Fehler melden …“ in der App.

Alles Weitere: [README](https://github.com/BitShiftDev/mycel/blob/main/README.de.md#installieren) und
[CHANGELOG](https://github.com/BitShiftDev/mycel/blob/main/CHANGELOG.md).

## Änderungen seit der letzten Version
