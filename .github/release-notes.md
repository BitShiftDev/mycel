<p align="center">
  <img src="https://raw.githubusercontent.com/BitShiftDev/mycel/main/build/mascot/myko-gross-freude.svg" alt="Myko, das Maskottchen von Mycel, ein kleiner Pilz in Pixelgrafik, freut sich." width="96" height="92">
</p>

> [!WARNING]
> **Beta.** Mycel schreibt in deine Notizen und benennt Dateien um (Links ziehen mit). Mach vor dem
> ersten Öffnen eines wichtigen Vaults ein Backup.

## Herunterladen

| System | Datei |
| --- | --- |
| Windows (x64) | `Mycel-Setup-<Version>-x64.exe` |
| macOS (Apple Silicon) | `Mycel-<Version>-arm64.dmg` |
| macOS (Intel) | `Mycel-<Version>-x64.dmg` |
| Linux (x64) | `Mycel-<Version>-x86_64.AppImage` |
| Linux (arm64) | `Mycel-<Version>-arm64.AppImage` |

Die Pakete sind **nicht signiert**:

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
  (abschaltbar unter Einstellungen → Über Mycel) und lädt nichts selbst herunter.
- Die Rechtschreibprüfung ist die von Chromium. Unter Windows und Linux lädt es das Wörterbuch
  einer Sprache einmalig vom Server von Google (beim ersten Start die Systemsprache), danach prüft
  es offline; Mycel sendet keinen Text. Unter macOS prüft das System. Ausprobiert ist sie bisher nur
  unter Linux.
- Fehler meldest du über den Befehl „Fehler melden …“ in der App.

Alles Weitere: [README](https://github.com/BitShiftDev/mycel#installieren) und
[CHANGELOG](https://github.com/BitShiftDev/mycel/blob/main/CHANGELOG.md).

## Änderungen seit der letzten Version
