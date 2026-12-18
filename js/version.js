/*
 * Versionsnummer und «Was ist neu?»
 *
 * Bei JEDER neuen Version:
 *   1. «nummer» und «datum» unten erhöhen bzw. setzen
 *   2. oben in «aenderungen» einen Eintrag ergänzen (kurz, in einfachen Worten)
 *   3. in sw.js VERSION auf "finanz-dashboard-v<nummer>" setzen
 * Ein automatischer Test (tests/version.test.js) prüft, dass alles zusammenpasst.
 */
(function (g) {
  "use strict";
  const aenderungen = [
    {
      nummer: 37, datum: "2026-12-18", neu: [
        "Quittung oder Screenshot lesen: Im Formular «Ausgabe erfassen» ein Foto oder einen Screenshot (z.B. Twint) wählen.",
        "Die App schlägt Betrag, Datum, Geschäft und Zahlungsmittel vor – du prüfst und speicherst.",
        "Die Texterkennung läuft nur auf dem Gerät; das Bild wird weder hochgeladen noch gespeichert.",
        "Beim ersten Mal werden ca. 4.5 MB geladen, danach geht es auch offline. Alternative: «Text einfügen».",
      ],
    },
    {
      nummer: 36, datum: "2026-12-18", neu: [
        "Neu oben: «+ Ausgabe» – tägliche Ausgaben von Hand erfassen (Betrag, Datum, Kategorie, Bar/Karte/Twint, Topf, Notiz).",
        "Steht dieselbe Karten- oder Twint-Zahlung später im Auszug (gleicher Betrag, ±3 Tage), zählt sie nur einmal.",
        "Neue Karte «Wo geht dein Geld hin?»: Rangliste der variablen Ausgaben mit Vormonat, eigenem Schnitt und Sparpotenzial.",
        "Neue Karte «Jahresvergleich»: Kategorie × Monat fürs ganze Jahr, mit Total und Monatsschnitt.",
        "Von Hand erfasste Ausgaben sind in der Sicherung enthalten.",
      ],
    },
    {
      nummer: 35, datum: "2026-12-10", neu: [
        "Neu in der Übersicht: «Monatssumme für Claude» fasst den gewählten Monat als Text zusammen.",
        "Enthält Summen je Kategorie und je Topf (z.B. Privat / Gem. Konto), Einnahmen, Umbuchungen, Sparen und Fixkosten.",
        "Ohne IBAN, ohne Kontonummern, ohne Einzelbuchungen und ohne Händlernamen.",
        "Zum Kopieren in einen Chat oder als .md-Datei auf dem Gerät speichern.",
      ],
    },
    {
      nummer: 34, datum: "2026-12-09", neu: [
        "Eigene Händler-Regeln: per Einfügen importieren (Stichwort;Art;Kategorie;Ausser wenn enthält;Betrag bis;Notiz).",
        "Vorschau vor dem Übernehmen: neue, geänderte, doppelte und ungültige Zeilen – ungültige werden nicht übernommen.",
        "Deine Regeln gehen den Standard-Regeln vor; Export im selben Format und in der Sicherung enthalten.",
        "Arten Umbuchung, Fixkosten (erkennt den Posten ohne Umbenennen) und Nicht mitzählen (z.B. Geschäftliches).",
      ],
    },
    {
      nummer: 33, datum: "2026-12-09", neu: [
        "Fixkosten in den Auszügen erkennen: Passende Buchungen zählen nicht mehr doppelt (Fixkosten + variable Ausgabe).",
        "Hinweis, wenn sich der Betrag eines Fixkosten-Postens ändert (alt → neu).",
        "Hinweis, wenn eine erwartete Fixkosten-Buchung in einem Monat fehlt.",
        "Neue Karte «Abgleich mit deinen Auszügen» in der Ansicht Fixkosten.",
      ],
    },
    {
      nummer: 32, datum: "2026-12-09", neu: [
        "Kreditkarten-Auszug (CSV) lesen: Käufe als Ausgabe, Zahlung an die Karte als Umbuchung, Sollzins als Gebühr, Fremdwährung als Hinweis.",
        "Karten- und Transaktionsnummern werden nie gespeichert.",
        "Vorbereitet: Sammel-Daueraufträge in einzelne Posten aufteilen (wird aktiv, sobald das CSV-Format bestätigt ist).",
      ],
    },
    {
      nummer: 31, datum: "2026-12-09", neu: [
        "Raiffeisen: Aufrundungen («inkl. Rundungsbetrag … zugunsten …») werden abgezogen und als Sparen gezählt.",
        "Raiffeisen: Es gilt das Kaufdatum aus dem Text (wichtig am Monatswechsel), sonst die Valuta.",
        "Bancomat-Bezüge sind neu eine Umbuchung «Bargeldreserve» – unter «Einstellungen und Daten» auf Ausgabe umstellbar.",
      ],
    },
    {
      nummer: 30, datum: "2026-12-09", neu: [
        "Bank-Auszüge: Beim ersten Laden fragt die App, ob das Konto zu «Privat» oder «Gem. Konto» gehört (änderbar unter «Geladene Konten»).",
        "Überträge zwischen deinen geladenen Bank-Konten zählen automatisch als Umbuchung, nicht als Ausgabe oder Einnahme.",
        "Mehr Standard-Stichwörter für Umbuchungen, z.B. Depot, Krypto, Kinderkonto, Aufladung, Rechnungskonto.",
        "Erneutes Laden desselben Auszugs ersetzt die Buchungen – die Meldung zeigt, wie viele.",
      ],
    },
    {
      nummer: 29, datum: "2026-12-09", neu: [
        "«Aus deinem Sheet» ist übersichtlicher: Werte wie «Kreditkarte: Limite» stehen gruppiert unter einem Titel.",
        "Lange Bezeichnungen brechen um, die Beträge ragen nicht mehr über den Rand.",
        "Die Auslastung der Kreditkarte wird in Prozent angezeigt, negative Differenzen rot.",
      ],
    },
    {
      nummer: 28, datum: "2026-12-08", neu: [
        "Wiederherstellen: Die Rückfrage zeigt jetzt, was alles in der Sicherung steht.",
        "Enthält eine Sicherung keine Anpassungen, erklärt die App den Grund (Safari, Chrome und Home-Bildschirm haben je einen eigenen Speicher).",
        "Hinweis: Die Excel-Daten sind nie in der Sicherung – nach dem Wiederherstellen die Excel-Datei öffnen.",
      ],
    },
    {
      nummer: 27, datum: "2026-12-07", neu: [
        "Mehr Datenschutz: Steht im Buchungstext eines Auszugs eine IBAN oder Kartennummer, bleiben nur die letzten 4 Ziffern.",
        "Der Topf für Rechnungen heisst neu neutral «Rechnungs-Topf». Deine Spalte im Sheet und dein eingetragener Kontostand funktionieren weiter.",
        "Neu im Projekt: der gemeinsame Fahrplan.",
      ],
    },
    {
      nummer: 26, datum: "2026-12-07", neu: [
        "Updates kommen schneller an: Die App holt neue Versionen sofort statt erst nach einigen Minuten.",
      ],
    },
    {
      nummer: 25, datum: "2026-12-07", neu: [
        "Versionsnummer unten auf der Seite und «Was ist neu?» – nach einem Update erscheint einmal ein kurzer Hinweis.",
      ],
    },
    {
      nummer: 24, datum: "2026-12-07", neu: [
        "Sichern & Wiederherstellen: Anpassungen als Datei auf dem Gerät speichern und auf iPhone, iPad oder PC übernehmen.",
        "Anzeige, wann die letzte Sicherung war.",
      ],
    },
    {
      nummer: 23, datum: "2026-12-07", neu: [
        "Vermögen und Pikett werden neu am 27. erfasst («Erfassung vom 27.»). Ältere Erfassungen bleiben unverändert.",
        "Standard-Regeln und Beispieldaten ohne Namen bestimmter Banken, Karten oder Apps.",
        "Automatische Tests für die Rechenlogik.",
      ],
    },
    {
      nummer: 22, datum: "2026-11-25", neu: [
        "Fixkosten: Gekündigte Posten stehen gesammelt ganz unten.",
        "Fixkosten: Rechnungsmonate pro Posten änderbar («fällig … ✎»).",
      ],
    },
    {
      nummer: 21, datum: "2026-11-25", neu: [
        "Vermögen: Die Karte «Gewinn» zeigt keine doppelten Konten mehr.",
      ],
    },
    {
      nummer: 20, datum: "2026-11-25", neu: [
        "Vermögen-Verlauf: Filter 3M, 6M, YTD, 1J, Max und wählbarer Startmonat.",
      ],
    },
    {
      nummer: 19, datum: "2026-11-25", neu: [
        "Vermögen: Art pro Konto selbst wählen.",
      ],
    },
    {
      nummer: 18, datum: "2026-11-25", neu: [
        "Fixkosten: Kündigung bestätigen, Posten umbenennen und Betrag ändern.",
      ],
    },
  ];
  g.FinanzVersion = { nummer: aenderungen[0].nummer, datum: aenderungen[0].datum, aenderungen };
})(typeof window !== "undefined" ? window : globalThis);
