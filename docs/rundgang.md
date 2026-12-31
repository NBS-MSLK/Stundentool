# Rundgang für Mitglieder

Die Navigation öffnet `/dashboard/rundgang` im Dashboard mit der bestehenden
Seitenleiste. Die 3D-Ansicht läuft in einem eingebetteten Fenster unter
`/3d/index.html`. Auch ältere Geräte-Links vom Typ `/3d#<kennung>` führen ins Dashboard. Die Anmeldung übernimmt diese Kennung und eine optionale
Grafikstufe von 1 bis 3. Die Seite, die WebGL-Module und `/3d/space.json` prüfen
die Sitzung auf dem Server. Eine öffentliche Fassung ist nicht eingerichtet.

## Persönliche Entwürfe

Über „Bearbeiten“ öffnet jedes angemeldete Mitglied seinen eigenen Entwurf.
Beim ersten Öffnen dient der gemeinsame Rundgang als Vorlage. „Entwurf speichern“
legt einen Stand pro Konto ab. Beim nächsten Öffnen lädt der Editor diesen Stand.
Der Pfeil „Rundgang“ führt zurück zur zuvor gewählten Ansicht. Die Bearbeitung
ändert weder den Standard-Rundgang noch das Inventar.

Oben in der Ansicht lässt sich zwischen „Standard-Rundgang“, „Mein Entwurf“
und den freigegebenen Entwürfen anderer Mitglieder wechseln. Die Auswahl
zeigt Vornamen an. Bei gleichen Vornamen erhalten weitere Einträge eine Nummer.

Im Editor gibt „Freigeben“ nach Bestätigung eine Kopie des gespeicherten
Raumplans zur Ansicht für alle angemeldeten Mitglieder frei. Persönliche
Notizen bleiben privat. Spätere Änderungen erscheinen erst nach „Freigabe
aktualisieren“. „Freigabe zurücknehmen“ entfernt die Kopie. Ein schon geladenes
Modell kann bis zum Verlassen der Seite sichtbar bleiben. Beim Aktualisieren
oder Zurücknehmen werden alte Freigabelinks ungültig.

Die Route `/api/space/shared` liefert die Freigaben der anderen Mitglieder
und über `?id=…` die jeweilige Kopie. Nur das zugehörige Konto kann die Kopie
erstellen, aktualisieren oder zurücknehmen. Die SQLite-Tabelle `SpaceShare`
enthält höchstens eine Kopie pro Entwurf und wird mit dem Entwurf gelöscht.

Die Route `/api/space/draft` liest und schreibt nur für das angemeldete Konto.
Der Plan enthält Geometrie, Zuordnungen und persönliche Notizen. Der Editor
ergänzt die aktuellen Inventardaten beim Laden. Bei parallelen Bearbeitungen
verhindert die Versionsprüfung, dass ein älteres Fenster neuere Änderungen
überschreibt. Die Tabelle `SpaceDraft` gehört zur SQLite-Sicherung. Beim Start
legt `scripts/prepare-space-drafts.mjs` sie bei Bedarf an. Beim Löschen des
Kontos wird der zugehörige Entwurf ebenfalls gelöscht.

## Ablage und Wiederherstellung

Die private Installation liegt im Unterordner `rundgang` des bestehenden
Upload-Verzeichnisses. Die Anwendung ermittelt diesen Pfad über `uploadRoot()`.
Lokal ist das standardmäßig `uploads/forum/rundgang`. Bei einem Restore
den gesamten Ordner aus der Upload-Sicherung übernehmen. Er enthält die
angepasste Mitgliederansicht mit index.html, stil.css, entwurf.html,
entwurf.css, img, js (einschließlich entwurf.js und plan.js) und vendor
einschließlich der Three.js-Lizenz sowie die Datei model.json.
Nur vertrauenswürdige Administratoren dürfen diese ausführbaren Dateien ersetzen.

Der lokale Originaleditor, seine Sicherungen, die Bauunterlagen, die Zuordnungen und der
private Export bleiben außerhalb des öffentlichen Repositorys. Die API liefert
model.json nie direkt aus. Sie ergänzt aktive Positionen beim Abruf um die
aktuelle Nummer, Menge, Bezeichnung und gegebenenfalls den Inventarort.
Die 3D-Position und der Bestätigungsstatus stammen aus dem Editor. Ein später
zugewiesener Inventarort wird getrennt vom eingezeichneten Platz ausgewiesen.

## Raumplan aktualisieren

1. Im lokalen Editor speichern. Die Quelldatei ist standardmäßig
   `3D MakerSpace/web/editor/data/space.json`. Bei mehreren Kopien die gerade
   bearbeitete Datei ausdrücklich als Argument angeben.
2. In `3D MakerSpace/links.json` jeder Gerätekennung die feste ID der passenden
   Anschaffungsposition zuordnen. Eine geänderte Inventarnummer erfordert keine
   Änderung. Die Zuordnungen lassen sich aus den Feldern id und equipmentId
   der gesicherten model.json wiederherstellen.
3. `npm run space:import` oder `npm run space:import -- "Pfad/zur/space.json"`
   prüft die Zuordnung und schreibt die lokale model.json. Das Skript greift
   weder auf die Live-Datenbank noch auf Railway zu.
4. Bei reinen Planänderungen nur model.json gesichert auf das Volume übertragen,
   vor dem Ersetzen prüfen und atomar austauschen. Keine Neuveröffentlichung
   des Webtools nötig. Die angepasste Oberfläche im Upload-Verzeichnis beibehalten.

Der Integrationstest unter `npm run test:security` verwendet eine eigene
Datenbank und einen synthetischen Raumplan. Für den Produktionsbuild zuerst
`npm run build` ausführen und beim Test `SECURITY_TEST_MODE=production` setzen.
