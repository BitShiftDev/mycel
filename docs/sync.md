# Sync einrichten

Mycel gleicht einen Vault über ein Git-Repository mit deinen anderen Geräten ab. Ein privates
Repository auf GitHub genügt, einen eigenen Server brauchst du nicht.

## Am Rechner

1. Installiere [Git](https://git-scm.com) ab Version 2.38. Unter Windows ist der Git Credential
   Manager dabei; er öffnet zum Anmelden den Browser.
2. Öffne in Mycel „Einstellungen → Synchronisierung → Verbinden …“.
3. Füge die Adresse des Repositorys ein. Hast du noch keins, legt der Link im Dialog auf GitHub eins
   an. Lass es leer, also ohne README.
4. Lies die Zusammenfassung und klicke auf „Verbinden und synchronisieren“.

Auf einem weiteren Rechner öffnest du einen **leeren Ordner** als Vault und verbindest ihn mit
derselben Adresse. Ein gefüllter Ordner geht auch: Was nur auf einer Seite liegt, kommt auf beide,
und bei gleichnamigen Dateien mit anderem Inhalt bleiben beide Fassungen. Was du auf dem anderen Gerät
schon gelöscht hattest, kommt dabei zurück.

### Einstellungen und Statistik

Unter „Einstellungen → Synchronisierung“ siehst du, wann der letzte Abgleich lief und was noch aussteht,
dazu Statistiken, die beteiligten Geräte und einen Verlauf mit den Gründen gescheiterter Abgleiche.
Verlauf und Zähler gelten nur für diesen Rechner und beginnen mit dem ersten Abgleich nach dem Update.

Ist der automatische Sync an, wählst du dort auch, wie viel Zeit zwischen zwei Abgleichen liegt, wie
oft Mycel nach fremden Änderungen sieht und ob es vor dem Beenden noch hochlädt. Der Name des Geräts
steht in Konfliktkopien; gib deinen Rechnern verschiedene Namen, damit du sie auseinanderhältst.

### Anmeldung

Mycel nutzt zuerst die Zugangsdaten, die Git auf dem Rechner schon kennt. Fehlen sie und liegt das
Repository auf GitHub, bietet der Assistent „Bei GitHub anmelden“ an:

1. Mycel zeigt einen Code und öffnet GitHub im Browser. Gib den Code dort ein und bestätige.
2. Installiere die GitHub App [mycel-sync](https://github.com/apps/mycel-sync), wenn Mycel danach
   fragt, und wähle nur das Repository deines Vaults aus.

Die Anmeldung liegt verschlüsselt auf diesem Rechner, nicht im Vault. Auf GitHub widerrufst du sie
unter „Settings → Applications“.

Ohne diese Anmeldung, und für Repositorys außerhalb von GitHub, hängt es vom System ab:

- **Windows:** Der Git Credential Manager öffnet den Browser und merkt sich die Anmeldung.
- **Linux und macOS:** Richte die Anmeldung einmal ein, mit dem
  [Git Credential Manager](https://github.com/git-ecosystem/git-credential-manager), der
  [GitHub CLI](https://cli.github.com) (`gh auth login`, danach `gh auth setup-git`) oder einem
  SSH-Schlüssel. Bei SSH beginnt die Adresse mit `git@github.com:`.

## Android-Handy

Auf dem Handy bringt die Mycel-App Git selbst mit. Du brauchst keine zweite App. Probiere sie zuerst
mit einer Kopie deines Vaults.

1. Installiere die APK von der [Seite der Releases](https://github.com/BitShiftDev/mycel/releases),
   siehe [README](../README.de.md#android).
2. Lege in Mycel einen **leeren Ordner** als Vault an, etwa in `Documents`.
3. Mycel meldet, dass der Vault leer ist. Tippe dort auf „Verbinden …“. Später findest du das unter
   „Einstellungen → Synchronisierung“.
4. Füge die Adresse deines Repositorys ein, sie beginnt mit `https://`.
5. Melde dich bei GitHub an, wenn Mycel danach fragt, und bestätige „Verbinden und synchronisieren“.

Danach holt Mycel beim Öffnen und beim Zurückkehren die Änderungen der anderen Geräte und lädt deine
hoch, sobald du zu einer anderen App wechselst. Beides setzt voraus, dass der automatische Sync an ist.

Gut zu wissen:

- **Nur mit offener App.** Einen Sync im Hintergrund gibt es nicht. Beendet Android die App, bevor
  alles hochgeladen ist, bleiben deine Änderungen auf dem Handy und gehen beim nächsten Öffnen mit.
- **Nur `https://`.** Ein SSH-Schlüssel geht auf dem Handy nicht. Anmelden kann sich Mycel dort nur
  bei GitHub, bei anderen Servern nur an Repositorys, die keine Anmeldung brauchen.
- **Gelöschtes** liegt auf dem Handy im Ordner `.trash` des Vaults. Er wird nicht mitübertragen.
- **Geöffnete Tabs** merkt sich das Handy getrennt vom Rechner.
- **`.obsidian/` überträgt sich mit**, wenn es nicht in `.gitignore` steht, und damit auch deine
  Plugins. Plugins, die ein Programm des Rechners brauchen, laufen auf dem Handy nicht und sagen das in
  den Einstellungen.

### Mit Obsidian statt Mycel

Willst du auf dem Handy bei Obsidian bleiben, überträgt
[GitSync](https://github.com/ViscousPot/GitSync) das Repository in einen Ordner, den Obsidian als Vault
öffnet. Klone es dort in den Gerätespeicher und schalte unter „App-Sync-Einstellungen“ für Obsidian den
Sync beim Öffnen und Schließen ein. Öffne denselben Ordner nicht zugleich in Mycel mit
automatischem Sync. Ändern beide Seiten dieselbe Stelle, kann GitSync Konfliktmarken (`<<<<<<<`,
`>>>>>>>`) in die Notiz schreiben; löse das gleich dort. Trage `.obsidian/workspace*.json` in
`.gitignore` ein, sonst stören sich die Fensterlayouts der Geräte.
