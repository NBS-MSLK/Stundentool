# Dokumente (Stundentool)

Dokumentebereich unter `/dashboard/documents` für Satzungen, Ordnungen,
Versammlungsunterlagen, Formulare und Altbestände. Alle Mitglieder können
lesen und PDFs öffnen oder herunterladen; hochladen, ersetzen, verschieben
und löschen ist nur Administratoren vorbehalten.

## Kategorien

| Kategorie | Inhalt |
|---|---|
| `ORDUNGEN` | Ordnungen & Satzungen |
| `VERSAMMLUNGEN` | Einladungen, Protokolle, Beschlussfassungen |
| `FORMULARE` | Antrags- und Mitgliedsformulare |
| `ARCHIV` | Abgelaufenes und Bewahrtes |

Die Sortierung der Liste folgt immer dieser Reihenfolge, innerhalb einer
Kategorie das neueste Dokument zuerst.

## Ablage der PDFs

Die PDF-Dateien liegen wie die Forum-PDFe auf dem persistenten Volume:
`FORUM_UPLOAD_DIR/documents/<uuid>.pdf` (bzw. `forum-uploads/documents/`
neben der SQLite-Datei). Ohne dauerhaft konfiguriertes Volume verweigert
die API den Zugriff (fail-closed, wie beim Forum). Die Dateien sind
Runtime-Daten, keine Deployment-Abhängigkeiten — ein Deploy löscht nichts.

Der nächtliche Backup-Endpoint (`GET /api/backup`) durchläuft das
Upload-Verzeichnis rekursiv und sichert damit auch alle Dokument-PDFs
unter `uploads/documents/…` — siehe `docs/backup.md`.

## API

- `GET /api/documents` — Liste (optional `?category=`), alle Mitglieder
- `GET /api/documents/:id` — Einzeldokument
- `GET /api/documents/:id/pdf` — PDF inline (`?download=1` als Anhang)
- `POST /api/documents` — neu anlegen (multipart: Titel, Kategorie,
  Beschreibung optional, PDF Pflicht ≤ 10 MB), nur ADMIN
- `PUT /api/documents/:id` — Metadaten und/oder PDF ersetzen
  (multipart mit `pdfOnly=true` für reine Ersetzung), optimistische
  Concurrency-Prüfung über `updatedAt`, nur ADMIN
- `DELETE /api/documents/:id` — Dokument und PDF löschen, nur ADMIN

PDF-Prüfung: maximal 10 MB, `%PDF-`-Magic am Dateianfang. Beim Ersetzen
wird eine neue UUID-Datei geschrieben und die alte erst nach erfolgreichem
Datenbank-Update entfernt; schlägt das Update fehl (z. B. 409 bei parallel
geändertem Dokument), wird die neue Datei wieder gelöscht.

## Verwaltung

1. `/dashboard/documents` → „Neues Dokument“ (nur Admins sichtbar).
2. Titel, Kategorie und optional eine Beschreibung angeben, PDF wählen.
3. Ändern: „Bearbeiten“ (Metadaten, optional neues PDF) oder
   „PDF ersetzen“ (nur die Datei).
4. Wer ein ersetzenes PDF behalten will, verschiebt es vorher in die
   Kategorie „Archiv“ oder sichert die Datei extern. Es gibt bewusst
   keine Versionshistorie.

## Tests

`npm run test:documents` (CI: Schritt „Document tests“) prüft
Berechtigungen, Kategorievalidierung, PDF-Magic und -Größe, Ablage im
Upload-Verzeichnis, Ersetzen/Wiederherstellung, Concurrency-409 und
Löschen samt Dateientfernung.