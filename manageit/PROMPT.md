# ManageIT – Projekt-Prompt

Ich möchte eine Schul-Manager-App bauen, die Daten aus WebUntis zieht. Ich bin Schüler in Österreich. Bitte arbeite schrittweise. Erstelle zuerst einen kurzen Plan und warte auf mein OK, bevor du mit Phase 1 beginnst. Die App soll "ManageIT" heißen.

## Ziel
Eine PWA (installierbare Web-App), die meinen Stundenplan, Tests, Schularbeiten, Präsentationen und Hausübungen (HÜs) verwaltet und mir sagt, wann ich mit dem Lernen anfangen soll.

## Tech-Stack
- Backend: Node.js + TypeScript, Express oder Fastify
- Untis-Anbindung: npm-Paket `webuntis` (inoffizielle JSON-RPC-API). Die Bibliothek läuft nicht im Browser, deshalb laufen alle Untis-Aufrufe im Backend.
- Datenbank: SQLite (z. B. mit Drizzle oder Prisma)
- Frontend: SvelteKit als PWA (installierbar am Handy, mobile-first, Dark Mode)
- Alles in einem Monorepo mit klarer Ordnerstruktur

## Sicherheit (wichtig)
- Untis-Zugangsdaten (Schule, Server, Benutzername, Passwort oder Secret) NUR in einer `.env`-Datei
- `.env` sofort in `.gitignore`, dazu eine `.env.example` ohne echte Werte
- Passwörter niemals loggen oder ans Frontend schicken
- Untis höchstens einmal pro Stunde abfragen (Cron/Scheduler), Ergebnisse in der DB cachen

## Datenmodell (Vorschlag, gerne verbessern)
- Subject: id, name, kurzname, schwierigkeit (1–5, von mir einstellbar), lerntageBenoetigt (Standard je nach Typ), maxFehlstunden
- Lesson: id, subjectId, datum, start, ende, status (normal / entfall / vertretung / geändert), raum, lehrer
- Event: id, subjectId, typ (test / schularbeit / praesentation / hue / sonstiges), datum, titel, beschreibung, quelle (untis / manuell), erledigt
- Absence: id, datum, stunden, subjectId, entschuldigt
- Grade (Phase 2): id, subjectId, note, gewichtung, datum

## Phasen

### Phase 1 – Untis-Verbindung (zuerst!)
- Ein Skript, das sich bei Untis einloggt und Folgendes in der Konsole ausgibt: heutiger Stundenplan, Prüfungen der nächsten 30 Tage, Hausübungen der nächsten 14 Tage
- Ich will damit testen, ob meine Zugangsdaten funktionieren und welche Daten meine Schule überhaupt einträgt
- Fehler sauber behandeln (falsches Passwort, Server nicht erreichbar, Session abgelaufen)

### Phase 2 – Backend + Sync
- Sync-Job, der Untis-Daten in die DB schreibt (Upsert, keine Duplikate, manuelle Einträge nie überschreiben)
- REST-Endpunkte: Stundenplan (Woche), Events (CRUD, manuelle Events anlegen/bearbeiten/löschen), Fächer (Schwierigkeit einstellen), Abwesenheiten

### Phase 3 – Lernplan-Logik
- Für jedes kommende Event: Lernstart = Termin minus benötigte Lerntage (abhängig von Typ und Fachschwierigkeit)
- Wochenansicht der Lernlast pro Tag; wenn sich zu viel an einem Tag staut, früher anfangen vorschlagen
- „Heute anfangen mit ...“-Liste
- Logik in eigenen, gut testbaren Funktionen, mit Unit-Tests (Vitest)

### Phase 4 – Frontend (PWA)
- Startseite: heute + morgen, nächste Termine, „Heute lernen“
- Stundenplan-Wochenansicht mit farbig markierten Entfällen und Vertretungen
- Terminliste mit Filter nach Typ; manuelles Hinzufügen per Formular
- Fächer-Einstellungen (Schwierigkeit, Lerntage, max. Fehlstunden)
- Installierbar (Manifest, Service Worker)

### Phase 5 – Extras (später)
- Abendliche Push-Benachrichtigung: was morgen ansteht, was fällig ist, was entfällt
- Notenverwaltung mit Schnitt pro Fach und Warnung bei kritischen Fächern
- Fehlstunden-Übersicht pro Fach mit Warnung bei Annäherung an das Limit
- iCal-Export für Google/Apple-Kalender
- Abwesenheits-Planer: bewertet jeden Schultag nach Schwierigkeit der Fächer, Nähe zu Tests und verpasstem Prüfungsstoff. Harte Regel: Tage, die ein Fach über sein Fehlstunden-Limit bringen würden, werden nie vorgeschlagen.

## Arbeitsweise
- Beginne mit Phase 1 und mach erst nach meinem OK mit der nächsten Phase weiter
- Erkläre kurz, was du machst, ich will dabei lernen
- Schreib eine README mit Setup-Anleitung (Installation, .env ausfüllen, starten)
- Wenn du dir bei etwas unsicher bist (z. B. wie die Untis-Daten genau aussehen), frag nach oder lass mich das Phase-1-Skript ausführen und dir die Ausgabe schicken
