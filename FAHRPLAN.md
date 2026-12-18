# Fahrplan

Gemeinsamer Fahrplan für das Finanz-Dashboard. Es wird **ein Schritt nach dem anderen** umgesetzt. Jeder Schritt kommt in einen eigenen Pull Request. Danach wird auf dem iPhone getestet, und erst nach dem OK beginnt der nächste Schritt.

Hier stehen bewusst **keine Namen von Banken, Karten, Apps oder Firmen**, die tatsächlich genutzt werden. Formatnamen wie «Raiffeisen-CSV» sind erlaubt.

## Grundsätze (gelten für jeden Schritt)

- Der Datenschutz aus dem README bleibt: kein Upload, die Content-Security-Policy `default-src 'none'` bleibt, keine neuen fremden Bibliotheken. Ausnahmen sind nur Schritt 8 und Schritt 10b, und nur nach ausdrücklicher Freigabe.
- Echte Finanzdaten kommen nie ins Repository. Tests und Beispieldaten sind erfunden. `.gitignore` erlaubt nur genau benannte Beispieldateien, nie pauschal CSV oder Excel.
- Von einer IBAN werden nur die letzten 4 Ziffern gespeichert, Kartennummern nie.
- Kein Dateiformat wird geraten. Zuerst kommt eine anonymisierte Vorlage: Kopfzeile und 2–3 erfundene Zeilen.
- Alle Tests bleiben grün, und neue Funktionen bekommen neue Tests.
- Jeder Schritt erhöht die Version (`js/version.js` und `sw.js`) und führt das README nach.
- Buchungen der eigenen Firma zählen nie als private Ausgabe. Die Stichwörter dafür stehen nur lokal unter «Einstellungen und Daten».
- Das eigene Google-Sheet bleibt die Hauptquelle. Die App übernimmt eine Aufgabe erst, wenn sie 2 Monate stabil läuft.

## Phase 1 – Die App liest alle Auszüge lokal

| Schritt | Inhalt | Stand |
|---|---|---|
| **1 – Sicherheitsnetz** | Tests mit `node --test`, Stichtag am 27., neutrales Repository. Ergänzt: IBAN und Kartennummern im Buchungstext werden geschwärzt, der Rechnungs-Topf hat einen neutralen Namen. | ✅ erledigt (Version 23 und 27) |
| **2 – Weitere Auszüge** | Zweites Bankkonto (gleiches CSV-Format) und Kreditkarten-Auszug (erst nach einer Vorlage). Beim Import wird pro Datei das Konto gewählt («Privat» / «Gem. Konto»). Eine Kartenbuchung ist eine Ausgabe, die Sammelzahlung an die Karte eine Umbuchung. Umbuchungs-Stichwörter sind anpassbar. Ein erneuter Import ersetzt den gleichen Zeitraum, es entstehen keine doppelten Buchungen. Dazu wird geklärt, warum die Haupt-Excel «0 Einnahmen» zeigt (Spaltennamen ohne Beträge). | ✅ erledigt (Version 30 und 32). «0 Einnahmen»: Die Spalten werden korrekt erkannt (Test). Falls es weiter auftritt, die Datei neu laden und melden. |
| **3 – Fixkosten erkennen** | Passende Buchungen zählen nicht doppelt als variable Ausgabe. Es gibt einen Hinweis, wenn sich der Betrag ändert (alt / neu) und wenn eine erwartete Buchung fehlt. | ✅ erledigt (Version 33) |
| **4 – Händler-Regeln importieren** | Regeln per Einfügen übernehmen (`Stichwort;Art;Kategorie;Ausser wenn enthält;Betrag bis;Notiz`). Vorher gibt es eine Vorschau, nichts wird stillschweigend überschrieben. Export im selben Format. | ✅ erledigt (Version 34) |
| **5 – Export «Monatssumme für Claude»** | Summen je Kategorie und Topf, Einnahmen, Umbuchungen und Fixkosten, als Text und als `.md`. Ohne IBAN, Einzelbuchungen oder Händlernamen. | ✅ erledigt (Version 35) |

### Zusatz

| Schritt | Inhalt | Stand |
|---|---|---|
| **10a – Tägliche Ausgaben von Hand** | Ausgabe erfassen (Betrag, Datum, Kategorie, Bar/Karte/Twint, Topf, Notiz), nur lokal und in der Sicherung. Keine Doppelzählung mit Auszügen (gleicher Betrag, ±3 Tage; Bar nur gegen Sheet/Haushaltsbuch). Rangliste «Wo geht dein Geld hin?» mit Vormonat, eigenem Schnitt und Sparpotenzial, Jahresvergleich Kategorie × Monat. | ✅ erledigt (Version 36) |
| **10b – Quittung und Screenshot lesen** | Foto einer Quittung oder Screenshot einer Zahlung: Betrag, Datum und Geschäft werden vorgeschlagen, das Bild wird nicht gespeichert. Texterkennung mit Tesseract.js 7.0.0 (freigegeben, lokal unter `vendor/tesseract/`, CSP ergänzt um `'wasm-unsafe-eval'`), eigene Auslese-Regeln für Twint und Kassenzettel, Ersatzweg «Text einfügen». | ✅ erledigt (Version 37) |
| **9 – Raiffeisen-Import genauer** | Aufrundung abziehen (Rundung = Sparen), Kaufdatum statt Buchungsdatum (sonst Valuta), Sammel-Daueraufträge in Unterpositionen aufteilen, Bancomat = Umbuchung «Bargeldreserve» (umstellbar), Art «Rückerstattung» im Blatt «Einnahmen». | 🟡 erledigt (Version 31). Sammel-Daueraufträge: Aufteilen ist gebaut und getestet (Version 32), wird mit dem Import verbunden, sobald eine anonymisierte CSV-Zeile vorliegt |

## Phase 2 – Geräte synchron, ohne Server

| Schritt | Inhalt | Stand |
|---|---|---|
| **6 – Verschlüsselte Sicherung** | Die bestehende Sicherung (Version 24) wird um eine Passphrase erweitert: AES-GCM, Schlüssel per PBKDF2, nur Web Crypto. Vor dem Überschreiben gibt es eine Vorschau. Die Passphrase wird nie gespeichert. Dazu kommen eine Anleitung für iCloud Drive und eine **Erinnerung**, wenn die letzte Sicherung älter als 30 Tage ist. | offen |
| **7 – Anpassungen zurück ins Sheet** | Kündigungen, Umbenennungen und Rechnungsmonate werden als fertige Sheet-Zeilen zum Kopieren angeboten. | offen |
| **8 – QR-Rechnungen scannen** | Teil A: Foto, Kamera oder Screenshot. Die QR-Rechnung wird nach den Swiss Payment Standards gelesen. Dazu kommen eine Liste «Offene Rechnungen» und ein Abgleich mit den Auszügen ohne Doppelzählung. Teil B: PDF. **Voraussetzung:** Schritte 1–4 erledigt. Eine Bibliothek kommt nur nach einem Vorschlag und einer Freigabe dazu. | offen |

## Phase 3 – nur auf ausdrückliche Anweisung

Ein Server wird erst nach Freigabe gebaut. Falls es dazu kommt:
- Der Server speichert nur verschlüsselte Daten, der Schlüssel bleibt auf den Geräten.
- Login per Passkey, mit Rate-Limiting.
- Secrets nur als Umgebungsvariablen, das Repository wird privat.
- Tägliche Backups, deren Wiederherstellung getestet ist.

## Phase 4 – kein Code jetzt

Eine direkte Bankanbindung kommt erst, wenn die Bank an eine offene Schnittstelle angebunden ist.

## Ideen ohne Termin

- **Erinnerung am 27.:** Die App zeigt, wenn Vermögen und Pikett für den Monat noch fehlen.
- **Budget pro Kategorie** mit Warnung, wenn es überschritten wird.
- **Jahresrückblick:** Einnahmen, Ausgaben, Sparquote und Vermögen pro Jahr.
