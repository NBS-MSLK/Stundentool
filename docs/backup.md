# Backup & Restore (Stundentool)

Nächtliche Sicherung der gesamten App-Daten auf den MakerSpace-Mac.
Hintergrund: Railway im Hobby-Plan bietet keine Volume-Backups, daher
holt ein Skript den Export selbst ab und prüft ihn sofort auf Restaurierbarkeit.

## Was gesichert wird

Der Endpoint `GET /api/backup` liefert ein tar.gz mit:

| Inhalt | Herkunft |
|---|---|
| `database.sqlite` | konsistenter Snapshot per `VACUUM INTO` (läuft trotz laufender Schreibvorgänge, vereinigt die WAL zurück) |
| `manifest.json` | Zeitstempel, App-Version, Größen und Zählungen |
| `uploads/…` | die Forum-PDFe aus dem Upload-Verzeichnis (`FORUM_UPLOAD_DIR` bzw. neben der DB) |

News-Bilder liegen als Daten-URLs in der Datenbank und sind damit automatisch
mit gesichert.

## Zugriffsabsicherung

- Absicherung über ein Bearer-Token aus der Railway-Variable `BACKUP_TOKEN`
  (64 Hex-Zeichen), nicht über eine Session — der Cron-Job kann sich nicht einloggen.
- Ohne gesetzte Variable ist der Endpoint deaktiviert und antwortet mit 404
  (fail-closed). Falsche oder fehlende Token: 401.
- Der Token steht lokal in `~/.config/makerspace/stundentool-backup-token`
  (chmod 600) und wird nie im Repo oder in der Chat-Historie gespeichert.

## Mac-Seite

- Skript: `~/makerspace-backups/fetch-backup.sh`
- Konfiguration: `~/makerspace-backups/config.env` (Railway-URL des Stundentool)
- Zeitplan: launchd-Agent `com.makerspace.stundentool-backup`, täglich 04:17
  (`~/Library/LaunchAgents/com.makerspace.stundentool-backup.plist`); verpasste
  Läufe holt launchd beim Aufwachen nach.
- Ablage: `~/makerspace-backups/stundentool-JJJJ-MM-TT_UUUU.tar.gz`, Protokoll
  in `~/makerspace-backups/backup.log`.
- Jedes Archiv wird vor der Ablage geprüft: gzip-Integrität, tar-Liste,
  Entpacken von Manifest + Datenbank, `PRAGMA integrity_check` muss `ok` liefern.
  Erst danach gilt der Lauf als erfolgreich.
- Retention: 30 Tage täglich, danach der älteste Snapshot je Monat über 12 Monate.

Bekannter Einzel-Ausfallpunkt: Die Backups liegen nur auf diesem Mac (keine
Cloud, bewusste Entscheidung). Wer sie zusätzlich absichern will, kopiert
regelmäßig den Ordner auf ein zweites physisches Gerät.

## Einmalige Einrichtung

1. Railway → Service → Variables → Variable `BACKUP_TOKEN` mit dem 64-stelligen
   Hex-Wert aus `~/.config/makerspace/stundentool-backup-token` anlegen,
   danach neu deployen.
2. `~/makerspace-backups/config.env`: `BACKUP_URL` auf die Railway-URL setzen
   (ohne trailing slash).
3. Agent laden:
   `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.makerspace.stundentool-backup.plist`
4. Ersten Lauf manuell auslösen und Ergebnis prüfen:
   `~/makerspace-backups/fetch-backup.sh && tail ~/makerspace-backups/backup.log`

## Restore

1. Jüngstes Archiv in `~/makerspace-backups` heraussuchen und entpacken:
   `tar -xzf stundentool-JJJJ-MM-TT_UUUU.tar.gz -C /wiederherstellung/`
2. Datenbank prüfen: `sqlite3 /wiederherstellung/database.sqlite "PRAGMA integrity_check;"`
   muss `ok` liefern; `manifest.json` nennt Zeitpunkt und Größen.
3. Inbetriebnahme (aktuell manuell, Automatisierung folgt):
   - Neues Railway-Volume/Service aufsetzen, `DATABASE_URL` dorthin zeigen,
   - `database.sqlite` als Datenbankdatei übernehmen, `uploads/` nach
     `FORUM_UPLOAD_DIR` kopieren,
   - deployen und Anmeldung, Buchungen und Forum stichprobenartig prüfen.

## Token rotieren

1. Neuen Wert erzeugen (z. B. `openssl rand -hex 32`) und in die lokale
   Token-Datei schreiben (chmod 600).
2. In Railway den Wert der Variable `BACKUP_TOKEN` ersetzen und neu deployen.
3. Nächsten Lauf prüfen (`backup.log`); der alte Wert ist sofort ungültig.

## Tests

- `npm run test:backup` (CI: Schritt "Backup tests"): startet den Endpoint
  isoliert und verifiziert 404 ohne Token, 401 bei falschem Token sowie
  Tar.gz-Archiv, Manifest, `integrity_check` und Upload-Inhalte.
