# Workout Tracker (PWA)

Persönliche Workout- und Progress-Tracking-App – läuft komplett im Browser, offline und ohne Server.
Gebaut mit reinem HTML, CSS und JavaScript (ES-Module), Daten liegen in IndexedDB auf deinem Gerät.

## Funktionen

- **Trainingspläne** erstellen, bearbeiten, duplizieren, löschen – mehrere parallel
- **Workouts pro Trainingstag** (frei wählbarer Wochentag, Pausentage), Übungen hinzufügen/bearbeiten/umsortieren/kopieren
- **Level-System**: pro Trainingstag eigener Fortschritt; alle Endziele erreicht → nächstes Level nur für diesen Tag
- **Workout-Modus** mit Satz-Abhaken, automatischem Pausen-Timer (pausieren, ±15 s, überspringen, Zeit setzen), Signalton, Vibration, Bildschirm-wach-halten, Pausieren/Fortsetzen des gesamten Trainings
- **Historie** mit allen Sätzen, Pausen, Dauer – nachträglich bearbeitbar
- **Statistiken**: Trainingshäufigkeit, Volumen, Übungsverläufe, Rekorde, Level-Fortschritt, Filter (Zeitraum, Plan, Tag, Übung, Level)
- **Backup**: Export/Import als JSON (mit Validierung), Zurücksetzen mit Sicherheitsabfrage

## Auf GitHub Pages veröffentlichen

1. Auf <https://github.com> anmelden und oben rechts **+ → New repository** wählen.
   Name z. B. `workout-app`, Sichtbarkeit **Public**, anlegen.
2. Im neuen Repository auf **uploading an existing file** klicken und den **gesamten Inhalt dieses Ordners**
   hochladen (`index.html`, `style.css`, `manifest.json`, `service-worker.js` und die Ordner `js` und `icons`).
   Die Dateien müssen direkt im Hauptverzeichnis des Repositorys liegen, nicht in einem Unterordner.
   → **Commit changes**.
3. **Settings → Pages**: unter *Build and deployment* bei *Source* **Deploy from a branch** wählen,
   Branch **main** und Ordner **/ (root)** → **Save**.
4. Nach ca. 1–2 Minuten ist die App erreichbar unter
   `https://DEIN-NAME.github.io/workout-app/`

> Alle Pfade in der App sind relativ – es funktioniert deshalb auch im Unterverzeichnis `/workout-app/`.

## Auf dem Smartphone installieren

**Android (Chrome):** Adresse öffnen → Menü (⋮) → **App installieren** bzw. **Zum Startbildschirm hinzufügen**.
Alternativ: *Einstellungen → App → Installieren* in der App.

**iPhone/iPad (Safari):** Adresse in **Safari** öffnen → **Teilen** → **Zum Home-Bildschirm** → **Hinzufügen**.
(Nur Safari kann auf iOS Web-Apps installieren.)

Einmal online öffnen, danach funktioniert die App auch ohne Internet.

## Wichtige Hinweise

- **Datensicherung:** Die Daten liegen nur auf deinem Gerät. Browser-Daten löschen, Gerätewechsel oder
  App-Deinstallation = Daten weg. Exportiere regelmäßig unter *Einstellungen → Datensicherung*.
  Auf iOS löscht Safari Daten von Webseiten, die 7 Tage nicht genutzt werden – als **installierte** Home-Bildschirm-App gilt das nicht.
- **Timer im Hintergrund:** Mobile Browser bremsen Web-Apps bei gesperrtem Display. Die App berechnet die Restzeit
  deshalb aus der Uhrzeit (nicht durch Herunterzählen) und plant den Ton vorab ein. Für maximale Zuverlässigkeit:
  *Bildschirm anlassen* aktiviert lassen, Lautlos-Schalter aus, Lautstärke hoch. Ein Training übersteht
  Neuladen/Schließen der App – es wird automatisch wiederhergestellt.
- **Updates:** Wenn du Dateien änderst, erhöhe in `service-worker.js` die Konstante `VERSION`
  (z. B. `v1.0.1`). Installierte Apps zeigen dann „Neue Version verfügbar“.

## Dateistruktur

```
index.html          App-Gerüst
style.css           Design (Dark Mode)
manifest.json       PWA-Manifest
service-worker.js   Offline-Cache
icons/              App-Icons
js/
  app.js            Start, Router, Navigation
  model.js          Datenmodell, Validierung, Beispielplan
  db.js             IndexedDB-Schicht (Fallback localStorage)
  store.js          Zustand + Speichern, Import/Export
  levels.js         Level-/Freischaltlogik
  workout-ctl.js    Steuerung des aktiven Trainings
  timer.js          Pausen-Timer, Audio
  stats.js          Statistik-Berechnungen
  charts.js         SVG-Diagramme
  dock.js, ui.js, utils.js, pwa.js
  views/            Dashboard, Pläne, Workout, Historie, Statistiken, Einstellungen
```

## Datenmodell (Kurzfassung)

- **Plan** → `levels[]`, `days[]`; jeder **Tag** hat `exercises[levelId]` → gleiche Struktur, pro Level andere Übungen
- **Training (Session)** ist ein vollständiger Schnappschuss (Plan-/Tag-/Level-Name, Übungen, Sätze). Spätere Planänderungen
  verändern die Historie nicht.
- **Fortschritt** je `planId:dayId` mit freigeschalteten Leveln; **Levelaufstiege** werden separat protokolliert.

## Lokal testen

Die App braucht einen (beliebigen) lokalen Webserver, z. B. `python3 -m http.server 8000` im Projektordner,
dann <http://localhost:8000> öffnen. (Service Worker funktionieren nur über `https://` oder `localhost`.)
