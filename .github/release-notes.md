<p align="center">
  <img src="https://raw.githubusercontent.com/BitShiftDev/mycel/main/build/mascot/myko-gross-freude.svg" alt="Myko, das Maskottchen von Mycel, ein kleiner Pilz in Pixelgrafik, freut sich." width="96" height="92">
</p>

> [!WARNING]
> **Beta.** Mycel schreibt in deine Notizen und benennt Dateien um (Links ziehen mit). Mach vor dem
> ersten Öffnen eines wichtigen Vaults ein Backup.

Mycel ist eine freie Desktop-App für Notizen in Markdown, kompatibel mit Obsidian-Plugins. Das ist
die erste öffentliche Beta.

<p align="center">
  <img src="https://raw.githubusercontent.com/BitShiftDev/mycel/main/docs/images/editor-hell.png" alt="Mycel mit einer Notiz in der Live Preview: links der Dateibaum, in der Mitte Eigenschaften und eine bearbeitbare Tabelle, rechts die Gliederung." width="720">
</p>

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

| System | Datei |
| --- | --- |
| Windows (x64) | `Mycel-Setup-<Version>-x64.exe` |
| macOS (Apple Silicon) | `Mycel-<Version>-arm64.dmg` |
| macOS (Intel) | `Mycel-<Version>-x64.dmg` |
| Linux (x64) | `Mycel-<Version>-x86_64.AppImage` |
| Linux (arm64) | `Mycel-<Version>-arm64.AppImage` |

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

- Nur deutsche Oberfläche.
- 91 der 100 meistgeladenen Community-Plugins bestehen den Test; die Liste der übrigen steht in der
  README unter „Bekannte Einschränkungen“.
- Mycel fragt beim Start höchstens einmal am Tag die öffentliche Release-Liste auf GitHub ab
  (abschaltbar unter Einstellungen → Über Mycel). Von einer neuen Version prüft es die signierte
  Update-Datei (`mycel-update.json`). Unter Linux lädt und installiert es sie auf deinen Klick,
  unter Windows und macOS lädst du das Paket selbst.
- Die Rechtschreibprüfung ist die von Chromium. Unter Windows und Linux lädt es das Wörterbuch
  einer Sprache einmalig vom Server von Google (beim ersten Start die Systemsprache), danach prüft
  es offline; Mycel sendet keinen Text. Unter macOS prüft das System. Ausprobiert ist sie bisher nur
  unter Linux.
- Fehler meldest du über den Befehl „Fehler melden …“ in der App.

Alles Weitere: [README](https://github.com/BitShiftDev/mycel#installieren) und
[CHANGELOG](https://github.com/BitShiftDev/mycel/blob/main/CHANGELOG.md).

## Änderungen seit der letzten Version
