# ManageIT

Schul-Manager-PWA, die Stundenplan, Tests, Schularbeiten, Präsentationen und Hausübungen aus **WebUntis** holt und dir sagt, wann du mit dem Lernen anfangen sollst.

> **Stand:** Alle 5 Phasen umgesetzt: Untis-Sync, REST-API, Lernplan, Web-App (PWA) mit Login, Noten, Fehlstunden + Abwesenheits-Planer, iCal-Abo und abendliche Push-Benachrichtigung. Der Projektauftrag steht in [PROMPT.md](PROMPT.md).

## Ordnerstruktur

```
manageit/
├─ apps/
│  ├─ server/            Backend: Node + TypeScript + Fastify
│  │  ├─ src/
│  │  │  ├─ untis/       Login, Fehler, Umrechnung der Untis-Daten
│  │  │  ├─ db/          Datenbankschema (Drizzle + SQLite)
│  │  │  ├─ sync/        Untis → DB (Upsert, stündliche Sperre)
│  │  │  └─ routes/      REST-Endpunkte
│  │  ├─ drizzle/        SQL-Migrationen (automatisch erzeugt)
│  │  ├─ scripts/        untis-check.ts (Phase-1-Verbindungstest)
│  │  └─ test/           Vitest-Tests
│  └─ web/               SvelteKit-PWA (Seiten, Service Worker, Manifest)
├─ packages/
│  └─ core/              Lernplan-Logik (reine Funktionen) + Tests
├─ .env.example          Vorlage für deine Zugangsdaten
├─ .env                  deine echten Zugangsdaten (NICHT im Git!)
└─ data/                 SQLite-Datenbank (NICHT im Git)
```

## Setup

### 1. Voraussetzungen
- [Node.js](https://nodejs.org) **20.12 oder neuer** (prüfen mit `node -v`)

### 2. Installieren
Im Ordner `manageit`:

```powershell
npm install
```

### 3. `.env` anlegen und ausfüllen

```powershell
Copy-Item .env.example .env
```

Öffne `.env` und trag deine Daten ein. Am einfachsten findest du sie, wenn du dich im Browser bei WebUntis einloggst:

| Variable | Woher? | Beispiel |
|---|---|---|
| `UNTIS_SERVER` | Hostname in der Adresszeile | `neilo.webuntis.com` |
| `UNTIS_SCHOOL` | Wert nach `school=` in der URL. Bei neuen URLs wie `https://htl-donaustadt.webuntis.com/timetable/...` meist der erste Teil des Hostnamens | `htl-donaustadt` |
| `UNTIS_USERNAME` | dein Benutzername | `mustermax` |
| `UNTIS_PASSWORD` | dein Passwort | |
| `UNTIS_SECRET` | *Alternative zum Passwort*, siehe unten | |

**Passwort oder Secret?** Wenn du dich normal mit Benutzername und Passwort einloggst, reicht das Passwort. Wenn deine Schule den Login über Microsoft/Office 365 (SSO) abwickelt, funktioniert das Passwort hier nicht. Dann brauchst du das **Secret**:
WebUntis → Profil → *Freigaben* → *Zugriff über Untis Mobile* → *Anzeigen*. Dort steht neben dem QR-Code ein „Schlüssel“, und der kommt in `UNTIS_SECRET`.
Ist `UNTIS_SECRET` gesetzt, wird es statt des Passworts verwendet.

### 4. Verbindung testen

```powershell
npm run untis:check
```

Das Skript loggt sich ein und zeigt:
- den **heutigen Stundenplan** mit Entfällen, Vertretungen und Raumänderungen
- **Prüfungen** der nächsten 30 Tage
- **Hausübungen**, die in den nächsten 14 Tagen fällig sind

Nützliche Optionen:

```powershell
npm run untis:check -- --raw
```
zeigt zusätzlich die Rohdaten (JSON), die Untis liefert. So siehst du, welche Felder deine Schule tatsächlich befüllt.

```powershell
npm run untis:check -- --date=2026-12-01
```
nimmt einen anderen Tag statt heute, praktisch am Wochenende.

### 5. App starten

**Zum Entwickeln** (Backend und Web-App, beide starten bei Code-Änderungen neu):

```powershell
npm run dev
```

Die App öffnest du dann unter <http://localhost:5173>. Vite leitet `/api` an das Backend auf Port 3001 weiter.

**Für den Alltag** (schneller, so wie am Handy):

```powershell
npm run build
```
```powershell
npm start
```

Danach läuft alles unter <http://localhost:3001>: Das Backend liefert die gebaute Web-App gleich mit aus.

Beim Start synchronisiert der Server sofort mit Untis, wenn der letzte Abruf über eine Stunde her ist, und danach automatisch jede Stunde. Die Daten landen in `data/manageit.db`.

### 6. Tests

```powershell
npm test
```

> **Windows-Tipp:** Kommt die Meldung *„running scripts is disabled on this system“*, schreib `npm.cmd` statt `npm` oder führe einmalig `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` aus.

## REST-API (Phase 2)

Alle Antworten sind JSON. Fehler sehen immer so aus: `{ "error": "…", "issues": [...] }`.

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/api/timetable?date=2026-12-02` | Stundenplan der Woche, in der `date` liegt (Standard: heute). `&includeHidden=true` zeigt auch ausgeblendete Fächer |
| GET | `/api/events?from=&to=&type=&done=` | Termine, Standard ab heute. `type` ist `test`, `schularbeit`, `praesentation`, `hue` oder `sonstiges` |
| GET | `/api/events/:id` | ein Termin |
| POST | `/api/events` | manuellen Termin anlegen: `{ type, date, title, startTime?, endTime?, description?, subjectId? }` |
| PATCH | `/api/events/:id` | ändern. Bei Untis-Terminen nur `done` und `studyDays` |
| DELETE | `/api/events/:id` | löschen, nur bei manuellen Terminen |
| GET | `/api/subjects` | Fächer (legt der Sync automatisch an) |
| PATCH | `/api/subjects/:id` | `{ difficulty (1–5), studyDays, maxAbsences, hidden }` |
| GET/POST | `/api/absences` | Fehlstunden: `{ date, hours, subjectId?, excused?, note? }` |
| PATCH/DELETE | `/api/absences/:id` | ändern/löschen |
| GET | `/api/plan?date=&days=` | Lernplan: „Heute lernen“, Lernlast pro Tag, Lernstart je Termin. `date` ist „heute“ zum Ausprobieren, `days` die Länge der Lastübersicht (Standard 7) |
| GET/POST | `/api/auth/status`, `/api/auth/login`, `/api/auth/logout` | Login mit `APP_PASSWORD` (nur wenn gesetzt) |
| GET | `/api/sync/status` | letzter Sync und wann der nächste erlaubt ist |
| POST | `/api/sync` | jetzt synchronisieren (429, falls der letzte Abruf unter einer Stunde her ist) |
| GET/POST | `/api/grades`, `/api/grades/summary` | Noten `{ subjectId, grade 1–5, weight, date, kind? }` und Schnitt pro Fach (Phase 5) |
| PATCH/DELETE | `/api/grades/:id` | Note ändern/löschen |
| GET | `/api/absences/summary` | Fehlstunden pro Fach im Vergleich zum Limit |
| POST | `/api/absences/day` | ganzen Fehltag eintragen `{ date, excused? }`. Legt pro Fach die Stunden laut Stundenplan an |
| GET | `/api/absences/planner?days=21` | Abwesenheits-Planer: Bewertung jedes Schultags |
| GET/POST | `/api/calendar`, `/api/calendar/rotate` | iCal-Abo-Link anzeigen bzw. neu erzeugen |
| GET | `/api/calendar/<token>/manageit.ics` | der Kalender selbst. Ohne Login, aber nur mit geheimem Token. `?lernen=0` lässt die Lernstarts weg |
| GET/POST | `/api/push/status`, `/subscribe`, `/unsubscribe`, `/test` | Push-Benachrichtigungen |

## Wie der Sync funktioniert

- **Upsert statt Duplikate:** Stunden erkennt der Sync an Untis-ID, Datum und Beginn. Prüfungen erkennt er an einem eigenen Schlüssel aus Datum, Uhrzeit, Fach und Art, weil Untis bei Prüfungen immer `id: 0` liefert.
- **Manuelle Termine sind tabu:** Sie haben keinen Untis-Schlüssel, also kann der Sync sie weder finden noch überschreiben oder löschen.
- **Deine Einstellungen bleiben:** „erledigt“ bei Prüfungen sowie Schwierigkeit, Lerntage, Fehlstunden-Limit und „ausgeblendet“ bei Fächern überschreibt der Sync nicht.
- **Absagen werden übernommen:** Verschwindet eine Prüfung oder Stunde in Untis, wird sie gelöscht. Das gilt nur für den abgefragten Zeitraum (Stundenplan: diese plus 3 Wochen, Prüfungen: 90 Tage) und nur, wenn die Abfrage geklappt hat.
- **Prüfungsarten** ordnet `EXAM_TYPE_MAP` in [mappers.ts](apps/server/src/untis/mappers.ts) zu: `SA` wird zur Schularbeit, `Test`, `WDH` und `m. Prüfung` werden zum Test, alles andere wird zu „sonstiges“.
- **Hausübungen** trägt deine Schule nicht in Untis ein. Du legst sie manuell an (`type: "hue"`).
- **Lernwerkstätten** (Fächer, die mit `LWS` beginnen) sind freiwillig und werden beim Anlegen automatisch ausgeblendet (`HIDDEN_BY_DEFAULT` in [mappers.ts](apps/server/src/untis/mappers.ts)).

## Wie der Lernplan rechnet

Die Logik steckt in [packages/core/src/plan.ts](packages/core/src/plan.ts). Das sind reine Funktionen ohne Datenbank, deshalb lassen sie sich gut testen. Die Stellschrauben stehen in [settings.ts](packages/core/src/settings.ts).

**1. Lerntage pro Termin**, in dieser Reihenfolge:
1. eigene Lerntage beim Termin (`studyDays` am Event)
2. eigene Lerntage beim Fach (`studyDays` am Fach), nur für Tests und Schularbeiten
3. sonst: Standard je Typ × Schwierigkeitsfaktor, mindestens 1 Tag

| Typ | Standard-Lerntage | Aufwand |
|---|---|---|
| Schularbeit | 7 | 8 h |
| Test | 4 | 4 h |
| Präsentation | 5 | 4 h |
| HÜ | 1 | 1 h |
| Sonstiges | 2 | 2 h |

Die Schwierigkeit ändert Lerntage *und* Aufwand: 1 ergibt × 0,6, 2 ergibt × 0,8, 3 ergibt × 1,0, 4 ergibt × 1,2 und 5 ergibt × 1,4. Ein Test in einem Fach mit Schwierigkeit 5 braucht also 6 Lerntage und rund 5,6 h.

**2. Lernstart** = Termin − Lerntage. Der Aufwand wird gleichmäßig auf diese Tage verteilt. Wochenenden zählen als Lerntage.

**3. Stau vermeiden:** Die Termine werden nach Datum abgearbeitet. Würde ein Tag über **2 h** Lernzeit kommen, fängt der spätere Termin Tag für Tag früher an, höchstens 7 Tage und nie vor heute. Mehr Tage bedeuten weniger Stunden pro Tag.

**4. „Spät dran“:** Liegt der berechnete Start schon in der Vergangenheit, beginnt der Plan heute und verteilt den Aufwand auf die restlichen Tage.

**5. „Heute lernen“** zeigt alle Termine, deren Lernzeitraum heute läuft. Die dringendsten stehen oben, und 🆕 heißt, dass heute der erste Lerntag ist.

Erledigte Termine und ausgeblendete Fächer zählen nicht mit.

## Datenbank ändern

Das Schema steht in [schema.ts](apps/server/src/db/schema.ts). Nach einer Änderung erzeugst du so eine Migration:

```powershell
npm run db:generate
```

Der Server wendet neue Migrationen beim nächsten Start automatisch an.

## Sicherheit
- Zugangsdaten stehen **nur** in `.env`, und die steht in `.gitignore`. Die Datenbank (`data/`) ist ebenfalls ausgeschlossen.
- Skript und Server geben Passwort und Secret nie aus. Untis-Fehler werden bereinigt (`UntisError`), bevor sie geloggt oder gespeichert werden.
- Untis wird höchstens einmal pro Stunde abgefragt. Diese Sperre steht in der Datenbank und gilt deshalb auch nach einem Neustart.
- Der Server hört standardmäßig nur auf `127.0.0.1`, ist also nur von deinem PC erreichbar. Ohne `APP_PASSWORD` gibt es keinen Login. Stellst du `HOST` auf etwas anderes, **startet der Server ohne `APP_PASSWORD` gar nicht erst**.
- **Login:** Das Cookie ist signiert (HMAC), `httpOnly` und `SameSite=Strict` und gilt 90 Tage. Nach 5 falschen Passwörtern ist die IP 15 Minuten gesperrt.
- **Sicherheits-Header:** CSP, `X-Frame-Options: DENY` und `nosniff` bei jeder Antwort.
- **Offline-Daten:** Der Service Worker speichert API-Antworten im Browser, damit die App offline funktioniert. „Abmelden“ löscht diese Kopien.

## Am Handy nutzen (Phase 4)

ManageIT ist eine PWA. Du kannst sie am Handy „installieren“, dann startet sie wie eine App ohne Browserleiste und funktioniert auch offline. Dafür braucht der Browser **HTTPS**, und dein PC muss laufen, weil der Server darauf läuft.

**Empfohlen: [Tailscale](https://tailscale.com)** (kostenlos für private Nutzung). Das ist ein privates Netz zwischen deinen Geräten, mit echtem HTTPS-Zertifikat und ohne Router-Einstellungen. Deine Daten bleiben unter deinen Geräten.

1. Tailscale auf PC und Handy installieren und mit demselben Konto anmelden.
2. In der `.env` ein **App-Passwort** setzen, mit mindestens 10 Zeichen und **nicht** dein Untis-Passwort:
   ```
   APP_PASSWORD=dein-langes-app-passwort
   ```
3. Die App bauen und starten (`npm run build`, dann `npm start`). `HOST` bleibt `127.0.0.1`.
4. Den Server über Tailscale mit HTTPS freigeben:
   ```powershell
   tailscale serve --bg 3001
   ```
   Tailscale zeigt dir eine Adresse wie `https://dein-pc.tailxxxx.ts.net`.
5. Die Adresse am Handy öffnen und mit dem App-Passwort anmelden. Dann im Browsermenü **„Zum Startbildschirm hinzufügen“** bzw. **„App installieren“** wählen.

**Alternative im selben WLAN, ohne Tailscale:** `HOST=0.0.0.0` und `APP_PASSWORD` setzen, dann `http://<IP-deines-PCs>:3001` öffnen. Das funktioniert als Webseite, aber ohne HTTPS gibt es keine Installation und keinen Offline-Modus, und das Passwort geht unverschlüsselt durchs WLAN. Nur zu Hause verwenden.

## Web-App (Phase 4)

| Seite | Inhalt |
|---|---|
| **Heute** | „Heute lernen“ (dringendste zuerst, „spät dran“ / „heute starten“), Stunden von heute und morgen mit Entfall/Vertretung, die nächsten Termine, Lernlast der Woche als Balkendiagramm, Untis-Status mit „Aktualisieren“ |
| **Stundenplan** | Wochenraster mit Wochenwechsel, Entfall rot, Vertretung orange, Änderung lila. Antippen zeigt Raum, Lehrer und Info. Am Wochenende öffnet sich die kommende Woche |
| **Termine** | Filter nach Typ, abhaken, anlegen und bearbeiten. Zu jedem Termin steht der Lernstart dabei. Bei Untis-Terminen sind nur Lerntage und „erledigt“ änderbar |
| **Noten** | Schnitt pro Fach (gewichtet), Warnung bei kritischen Fächern, Noten eintragen und löschen |
| **Mehr → Fehlstunden** | Fehlstunden pro Fach mit Fortschrittsbalken zum Limit, ganzen Fehltag eintragen, Abwesenheits-Planer |
| **Mehr → Fächer** | Schwierigkeit 1–5, Lerntage, max. Fehlstunden, ausblenden. Wird sofort gespeichert |
| **Mehr → Kalender-Abo** | iCal-Link kopieren, „In Kalender öffnen“, .ics herunterladen, neuen Link erzeugen |
| **Mehr → Benachrichtigungen** | Push für dieses Gerät ein- und ausschalten, Test senden |

Das Farbschema (automatisch, dunkel oder hell) wechselst du über das Symbol rechts oben.

Aufbau: [apps/web/src/routes](apps/web/src/routes) enthält die Seiten, [apps/web/src/lib](apps/web/src/lib) die Bausteine. Offline-Modus und Push regelt [service-worker.ts](apps/web/src/service-worker.ts).

## Extras (Phase 5)

### Noten
Österreichisch: 1 = Sehr gut … 5 = Nicht genügend. Der Schnitt ist gewichtet, typische Werte sind Schularbeit 2, Test 1 und Mitarbeit 0,5. Logik in [grades.ts](packages/core/src/grades.ts).
- **Kritisch:** Schnitt ≥ 4,5 oder die letzten beiden Noten sind 5er.
- **Achtung:** Schnitt ≥ 3,75 oder die letzten drei Noten haben im Schnitt ≥ 4 (Abwärtstrend).

### Fehlstunden
Trag unter *Fächer* je Fach die **max. Fehlstunden** ein. Ab 75 % warnt die App, ab 100 % zeigt sie „Limit erreicht“. Entschuldigte und unentschuldigte Stunden zählen beide, die unentschuldigten werden zusätzlich angezeigt. „Fehltag“ trägt für jedes Fach des Tages automatisch die Stunden laut Stundenplan ein, Entfälle ausgenommen.

### Abwesenheits-Planer
Bewertet jeden Schultag der nächsten 3 Wochen danach, wie „teuer“ Fehlen wäre (Logik in [absences.ts](packages/core/src/absences.ts)):
1. **Schwierigkeit:** jede verpasste Stunde × Schwierigkeitsfaktor des Fachs (0,6–1,4)
2. **Verpasster Prüfungsstoff:** Stunden eines Fachs mit Prüfung in den nächsten 7 Tagen kosten extra. Je näher die Prüfung, desto mehr, und SA zählen mehr als Tests.
3. **Fehlstunden-Druck:** Ab 50 % vom Limit wird es zunehmend teurer.

Entfälle senken die Kosten, weil man sie nicht verpasst. **Harte Regeln:** Ein Tag, der ein Fach **über sein Limit** bringen würde, oder ein Tag **mit Prüfung** wird nie vorgeschlagen.

### Kalender-Abo (iCal)
Unter *Mehr → Kalender-Abo* bekommst du einen Link zu deinem Kalender. Er enthält Termine (60 Tage zurück, 180 Tage voraus) und optional die Lernstarts als Ganztages-Einträge. Kalender-Apps können sich nicht anmelden, darum schützt ein **geheimer Token im Link** die Daten. Gib den Link nicht weiter, und erzeuge im Zweifel einen neuen. Im Server-Log wird der Token unkenntlich gemacht.

Wichtig: Der Link funktioniert nur dort, wo dein Server erreichbar ist. Über Tailscale klappt das am iPhone und Mac. **Google Kalender** kann private Adressen nicht abrufen, dort bleibt nur „.ics herunterladen“ und importieren, dann aber ohne automatische Updates.

### Abendliche Benachrichtigung (Web Push)
Jeden Abend ab `NOTIFY_TIME` (Standard 19:00) kommt eine Zusammenfassung für morgen:
- Prüfungen und fällige HÜs
- Anzahl der Stunden
- Entfall und Vertretung
- womit du lernen solltest

Ist morgen nichts los (kein Unterricht, keine Termine), kommt nichts. Schickt die App mehrmals am selben Abend Anfragen, wird trotzdem nur einmal pro Tag gesendet, auch nach einem Neustart.

So schaltest du sie ein: *Mehr → Benachrichtigungen → Einschalten*, und zwar auf jedem Gerät, das sie bekommen soll. Voraussetzungen:
- **HTTPS**, also über Tailscale (siehe oben)
- am **iPhone** muss die App über „Zum Home-Bildschirm“ installiert sein (iOS 16.4+)
- der PC mit dem Server muss laufen

Technik: Der Server erzeugt beim ersten Start ein VAPID-Schlüsselpaar und speichert es in der Datenbank. Die Nachricht ist Ende-zu-Ende verschlüsselt, der Push-Dienst von Google oder Apple kann sie nicht lesen. Setz in der `.env` `VAPID_SUBJECT` auf eine Kontaktadresse, sie geht nur an die Push-Dienste.

## Fehlermeldungen

| Meldung | Bedeutung |
|---|---|
| *Benutzername oder Passwort falsch* | Zugangsdaten prüfen. Bei SSO-Schulen das Secret nehmen. |
| *Schule … nicht gefunden* | `UNTIS_SCHOOL` stimmt nicht mit der URL überein |
| *Server … nicht erreichbar* | `UNTIS_SERVER` falsch oder kein Internet |
| *fehlende Berechtigung* | Deine Schule gibt diese Daten (oft Prüfungen) für Schüler nicht frei |
| *Session abgelaufen* | wird automatisch mit einem neuen Login behoben. Nur wenn das scheitert, kommt die Meldung. |

## Design

Die Richtung ist ein kariertes Schulheft mit Textmarker. Alle Farben, Abstände und Radien stehen als Variablen in [app.css](apps/web/src/app.css).

- **Flächen** sind neutrales Graphit (dunkel) bzw. fast Weiß (hell). Die Farbe gehört dem Inhalt.
- **Ein Akzent:** Textmarker-Gelb, sparsam eingesetzt. Ein Textmarker-Strich (`.marker`) zeigt nur „heute“ und das Dringendste.
- **Bedeutungsfarben** nur, wo sie etwas sagen: Entfall rot, Vertretung blau, Änderung lila. Termin-Typen erkennst du an kleinen Farbpunkten.
- **Schrift:** Geist für die Oberfläche, Geist Mono für Uhrzeiten, Daten und Zahlen. Beide liegen lokal (`@fontsource-variable`), also offline nutzbar und ohne Google-Fonts-Anfrage.
- **Abstände** auf dem 4px-Raster. Radien: Steuerelemente 10, Karten 14, Sheets 20.
- **Karopapier** (`.graph-paper`) gibt es nur unter dem Lernlast-Diagramm und dem Stundenplan.

## Technik
- **Untis:** inoffizielles npm-Paket [`webuntis`](https://www.npmjs.com/package/webuntis). Es läuft nur im Backend, nie im Browser.
- **Server:** [Fastify](https://fastify.dev). Eingaben prüft [zod](https://zod.dev).
- **Datenbank:** SQLite über [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) und [Drizzle ORM](https://orm.drizzle.team).
- **Tests:** [Vitest](https://vitest.dev), mit einer Datenbank im Arbeitsspeicher und einer Fake-Untis-Quelle.
- **Web-App:** [SvelteKit 2](https://svelte.dev/docs/kit) mit Svelte 5 als Single-Page-App (adapter-static). Eigenes CSS mit Farb-Variablen, keine UI-Bibliothek.
- TypeScript läuft im Backend über [`tsx`](https://tsx.is) direkt, ohne Build-Schritt.
