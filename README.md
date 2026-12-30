# Fitnessbudy

Persönliches Garmin-Dashboard als statische Webseite auf GitHub Pages.

GitHub Actions holt mehrmals am Tag die eigenen Daten über die offizielle
[Garmin Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-api),
verschlüsselt sie und veröffentlicht die Seite. Entschlüsselt wird erst im
Browser mit dem Dashboard-Passwort. Im Repository liegen keine Gesundheitsdaten,
und Startkoordinaten der Aktivitäten werden nicht übernommen.

## Einrichten

1. **Settings > Pages > Source**: „GitHub Actions“ wählen.
2. In [Garmin Connect](https://connect.garmin.com/app/settings/personalApiToken) einen Personal API Key erstellen.
3. **Settings > Secrets and variables > Actions**: zwei Secrets anlegen.
   - `GARMIN_API_KEY_CAMILLE`: der Schlüssel von Garmin
   - `DASHBOARD_PASSWORD`: eigenes Passwort, mindestens 16 Zeichen. Die
     verschlüsselte Datei ist öffentlich abrufbar, ein langes zufälliges
     Passwort ist deshalb der eigentliche Schutz.
   - `DASHBOARD_REFRESH_TOKEN` (optional, für den Knopf „Jetzt aktualisieren“): ein
     Fine-grained Token nur für dieses Repository mit „Actions: Read and write“
4. **Actions > Dashboard aktualisieren > Run workflow** starten.

Der Garmin-Schlüssel läuft nach spätestens einem Jahr ab. Dann einen neuen
erstellen und das Secret ersetzen. GitHub pausiert Zeitpläne in öffentlichen
Repositorys nach 60 Tagen ohne Aktivität; unter „Actions“ lassen sie sich wieder
einschalten.

## Testkonto

Mit dem Passwort aus dem Secret `TEST_PASSWORD` öffnet sich ein Konto mit erfundenen Garmin-Werten,
das sich wie das einer neuen Person verhält (`site/testkonto.js`). Eingaben bleiben
im Browser. Das Konto enthält weder echte Daten noch den GitHub-Schlüssel und ruft
Claude nicht auf: Der Trainingsplan ist dort ein Beispiel nach festen Regeln.

## Weitere Personen

Bis zu fünf weitere Personen bekommen unter derselben Adresse ihr eigenes
Dashboard. Je Person drei Secrets, `<n>` ist ein freier Platz von 2 bis 6:

- `PERSON_<n>_GARMIN_KEY`: Personal API Key aus dem Garmin-Konto der Person
- `PERSON_<n>_PASSWORD`: eigenes Passwort, mindestens 16 Zeichen
- `PERSON_<n>_NAME` (optional): Vorname für die Begrüssung

Jedes Passwort öffnet nur die eigenen Werte. Zum Entfernen die Secrets löschen
und den Ablauf neu starten. Scheitert der Abruf einer Person, bleibt ihr letzter
Stand online. Wer das Repository verwaltet, könnte die Daten aller einsehen.

## Trainingsplan

Unter „Plan“ füllt jede Person ihren Fragebogen aus. Der Browser verschlüsselt
die Angaben mit ihrem Schlüssel und schickt sie als Eingabe an den Ablauf.
`scripts/plan.py` fragt damit Claude (`claude-opus-5-6`) nach einem Plan für sechs
Wochen samt Prognose je Wettkampf und einem groben Ausblick (Minuten je Sportart
und Woche) bis Saisonende, prüft ihn gegen die verfügbare Zeit und legt ihn verschlüsselt im Zweig
`plaene` ab. Neu geplant wird in der Nacht auf Montag, nach geänderten Angaben
und nach einem nachgereichten Wochenbericht, höchstens sechsmal je Person und Tag.

Mit einer Postleitzahl in den Angaben kommt die Neun-Tage-Prognose von MeteoSchweiz dazu
(`scripts/weather.py`, Open Data ohne Schlüssel, Quelle: MeteoSchweiz).

Nötig sind `DASHBOARD_REFRESH_TOKEN` (siehe oben) und das Secret
`ANTHROPIC_API_KEY` aus der [Claude Console](https://platform.claude.com/settings/keys).
Der Schlüssel gilt für alle Personen und wird nach Verbrauch abgerechnet. An
Claude gehen Angaben, Wochenberichte und verdichtete Garmin-Werte, aber keine
Namen von Einheiten. Nach einem Passwortwechsel muss die Person ihre Angaben neu
eingeben, weil die alten nur mit dem alten Passwort lesbar sind.

## Kennzahlen

- **Fitness, Ermüdung, Form**: exponentiell gewichtetes Mittel der
  Trainingsbelastung über 42 und 7 Tage sowie deren Differenz. Fehlt Garmins
  Belastungswert, wird er aus der Zeit in Pulszonen geschätzt.
- **Tagesempfehlung**: prüft HRV gegen den Normalbereich, Ruhepuls gegen das
  4-Wochen-Mittel (ab +4), Schlaf (unter 6 Stunden oder Wert unter 60) und
  Belastung (ab 135 % des gewohnten Niveaus). Ein auffälliges Signal bedeutet
  locker, zwei oder mehr bedeuten Erholung. Das sind Faustregeln, kein
  medizinischer Rat.

- **Rhythmus**: Jede Person wählt unter „Übersicht“ bis zu fünf Sportarten mit Ziel
  pro Woche, zwei Wochen, Monat oder Jahr. Gespeichert wird verschlüsselt im Zweig `plaene`. Die
  Liste der Garmin-Sportarten steht in `site/sports.js`.

Das Strandbild ist von Nattu Adnan ([Unsplash](https://unsplash.com/photos/Ai2TRdvI6gM)).

## Entwickeln

    python -m http.server -d site 8000
    python -m unittest discover -s tests
    node --test tests/*.test.mjs

Ohne `site/data.enc.json` zeigt die Seite erfundene Beispieldaten.
