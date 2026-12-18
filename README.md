# Finanz-Dashboard

Eine einfache Webseite für die privaten Haushaltsfinanzen. Sie läuft auf dem iPhone, dem iPad und dem PC.

Die Seite öffnet deine Excel-Datei und rechnet **alles direkt in deinem Browser** aus. Deine Daten werden **nicht hochgeladen**, an keinen Server geschickt und nie in dieses Repository gespeichert.

## Was das Dashboard zeigt

Eine Seite, die man von oben nach unten liest. Jede Karte beantwortet eine Frage:

0. **Geldfluss:** Einkommen → Konto (Privat, Gem. Konto) → wofür jedes Konto bezahlt. Daueraufträge zwischen deinen Konten werden als «Lohn → Gem. Konto» gezeigt.
1. **Wie viel besitze ich?** Nettovermögen als grosse Zahl, die Veränderung seit dem Vormonat und Balken pro Monat
2. **Wie lief dieser Monat?** Einnahmen und Ausgaben (fix und variabel) als Balken, dazu «Gespart» gross
3. **Bin ich im Budget?** ein Balken pro Topf (Privat, Gem. Konto)
4. **Wohin geht das Geld?** die grössten Kategorien und die Fixkosten als ein Balken
5. **Wo liegt mein Geld?** jedes Konto und jede Anlage, gruppiert nach Konten, Rücklage, Vorsorge, Investments, Schulden und Kinder
6. **Lohnen sich meine Investments?** pro Anlage eingezahlt gegenüber heutigem Wert, mit Gewinn oder Verlust
7. **Was muss ich beachten?** höchstens 3 Hinweise und die nächsten fälligen Rechnungen

Unter **«Mehr Details»** (zugeklappt) findest du die Monatsverläufe, die Sparquote, die Fixkosten nach Gruppe, den Rechnungs-Topf, die Kennzahlen aus dem Sheet und alle Buchungen. Tipp: Heisst eine Kennzahl im Sheet z.B. «Kreditkarte: Limite», erscheint sie gruppiert unter dem Titel «Kreditkarte».

## Fixkosten – dein grösster Hebel

Oben im Reiter **«Fixkosten»** (braucht dein Finanz-Excel mit dem Blatt «Fixkosten») siehst du:
- **Fixkosten pro Monat und pro Jahr** und welchen **Anteil deines Einkommens** sie ausmachen (Durchschnitt der letzten 3 Monate). Sparen, Rücklagen und «nicht mitzählen» (z.B. Geschäftliches) sind separat ausgewiesen.
- die Aufteilung **nach Gruppe**
- **Kleine Posten:** wie viel alle Abos und alle Posten unter CHF 30 im Monat zusammen pro Jahr kosten
- **alle Posten, die teuersten zuerst**, pro Jahr gerechnet. Bei jedem Posten kannst du **«Prüfen»** oder **«Kündigen»** antippen. Oben siehst du dann sofort: *«Wenn du 2 Posten kündigst: + CHF … pro Jahr, Sparquote … → …»*. Die Markierungen bleiben nur auf deinem Gerät.
- **Kündigung bestätigen:** Nach «Kündigen» erscheint «✓ Kündigung bestätigen» mit «Gilt ab» (Monat). Ab diesem Monat zählt der Posten nicht mehr – weder bei den Fixkosten, im Geldfluss noch im Kalender. Er steht dann ganz unten unter **«Gekündigt»** mit dem Betrag, den du pro Jahr sparst. Frühere Monate bleiben unverändert. «Rückgängig» holt ihn zurück.
- **Name oder Betrag ändern (✎):** z.B. nach einem Anbieterwechsel. Der Posten zeigt dann «umbenannt (Excel: …)». Dein Excel bleibt unverändert; die Änderung gilt nur auf diesem Gerät. Leer lassen = wieder der Wert aus dem Excel.
- **Abgleich mit deinen Auszügen:** Hast du Bank- oder Kreditkarten-Auszüge geladen, sucht die App darin deine Fixkosten. Eine Buchung passt, wenn ein Wort aus dem Posten-Namen (mind. 4 Buchstaben, z.B. «Miete») im Text steht und der Betrag zwischen der Hälfte und dem Doppelten liegt.
  - Passende Buchungen zählen **nicht doppelt**: Die Fixkosten zählen schon jeden Monat, die Buchung nicht zusätzlich als variable Ausgabe.
  - **Betrag geändert:** Weicht der Betrag ab, erscheint ein Hinweis «alt → neu».
  - **Fehlt:** Fehlt in einem Monat, den der Auszug ganz abdeckt, eine erwartete Buchung, erscheint ein Hinweis. Das gilt nur für Posten, die schon einmal über dieses Konto bezahlt wurden. Bei jährlichen Rechnungen zählt auch der Monat davor oder danach. Gekündigte Posten werden nicht mehr erwartet.
  - Wird ein Posten nicht erkannt: Benenne ihn mit ✎ so, dass ein Wort aus dem Buchungstext darin vorkommt.
- **Rechnungsmonat ändern:** Bei Posten, die nicht monatlich sind, tippst du auf «fällig … ✎» und wählst die Monate, in denen die Rechnung kommt. Kalender, Vorschau und Rechnungs-Topf rechnen sofort damit. «Wie im Excel» stellt den ursprünglichen Wert wieder her.
- **Konto und Bereich selbst zuordnen:** Bei jedem Posten kannst du das Konto (z.B. Privat oder Gem. Konto) und den Bereich ändern. Standard ist die Spalte «Konto» aus deinem Excel. Eigene Änderungen werden als «geändert» markiert und nur auf dem Gerät gespeichert.
- **Kalender** der nächsten 12 Monate: wann welche Jahres- und Quartalsrechnungen kommen. Dazu ein Hinweis, welche Posten noch keine Fälligkeit haben.

## Vermögen erfassen (jeden Monat am 27.)

Oben schaltest du zwischen **«Übersicht»** und **«Vermögen»** um.

**So erfasst du:**
1. Tippe in der Ansicht «Vermögen» auf **«＋ Erfassung vom 27.»**. Der Stichtag ist schon auf den 27. des laufenden Monats gesetzt. Am 27. sind Lohn und Daueraufträge gebucht, die Saldi sind also aussagekräftig. Das Datum kannst du im Formular ändern.
   - Seit 25.11.2026 gilt der 27. Ältere Erfassungen mit einem anderen Stichtag (z.B. vom 30. oder vom Monatsende) bleiben unverändert und zählen im Verlauf weiter für ihren Monat.
2. Trag pro Konto den **Stand CHF** ein. Leere Felder bedeuten «nicht erfasst», es wird nichts geschätzt.
   - **Schulden** (Kreditkarte) darfst du positiv eintippen, sie werden negativ gespeichert.
   - **Eingezahlt CHF** gibt es nur bei Vorsorge und Investment, das Feld ist freiwillig.
   - **Fremdwährung:** den CHF-Wert eintragen, den Originalbetrag in die Notiz (z.B. `EUR 120.00`).
3. Trag die **Pikett-Entschädigung** des Monats ein: Anzahl Dienste, Betrag, ob schon auf die Kreditkarte überwiesen. Sie zählt als Einnahme des Monats.
4. Nach dem Speichern zeigt die App die neuen Zeilen **fürs Sheet** an. Mit **«Kopieren»** übernimmst du sie und fügst sie im Sheet in die Blätter «Vermögen» bzw. «Einnahmen» ein. So bleibt dein Sheet die Hauptquelle, und alle Geräte bleiben synchron.

**Regeln:**
- Neue Erfassungen werden **immer angehängt**. Gibt es für einen Stichtag und ein Konto schon einen Wert, wird er **nie überschrieben**.
- Werte aus dem Sheet und Werte aus der App werden zusammengeführt, ohne Doppelte (gleicher Stichtag + Konto).
- Das **Total** ist die Summe aller Stände: Schulden zählen negativ, Kinderkonten zählen mit und werden zusätzlich separat gezeigt («ohne Kinder»).
- **«± Vormonat»** vergleicht nur Konten, die in beiden Monaten erfasst sind. Neu erfasste Konten werden ausgewiesen, aber nicht mitgerechnet.
- Ist ein Konto an einem Stichtag nicht erfasst, verwendet das Total dessen letzten bekannten Stand. In der Tabelle ist das markiert.
- **Art selbst wählen:** In der Tabelle «Konten am Stichtag» kannst du bei jedem Konto die Art ändern (Konto, Rücklage, Vorsorge, Investment, Schulden, Kinder, Andere), falls es falsch eingeordnet ist. Die Änderung gilt für alle Monate und nur auf diesem Gerät. Neue Erfassungen und «Für Excel kopieren» verwenden schon die neue Art. Wählst du wieder die ursprüngliche Art, verschwindet die Anpassung.
- **Verlauf:** Mit **3M · 6M · YTD · 1J · Max** wählst du den Zeitraum. Darüber steht, wie viel dein Vermögen in diesem Zeitraum gewachsen ist. «Beginnt ab» legt den ersten Monat fest. «Automatisch» beginnt beim ersten Monat, in dem mindestens die Hälfte deiner Konten erfasst ist. Ältere, unvollständige Monate werden so ausgeblendet.

**Startdaten oder Verlauf übernehmen:** Mit **«Daten einfügen»** fügst du eine Tabelle ein, eine Zeile pro Konto: `Stichtag · Konto / Anlage · Art · Stand CHF · Eingezahlt CHF · Notiz`. Die Spalten sind mit Tabulator getrennt (aus Excel/Sheets kopiert) oder mit Semikolon. Daraus lernt die App auch deine Kontenliste fürs Formular.

**Gespeichert** werden die Erfassungen nur in diesem Browser auf diesem Gerät. Kopier sie darum nach jeder Erfassung ins Sheet. Mit «Für Excel kopieren» bekommst du jederzeit alle hier erfassten Werte.

## Version und «Was ist neu?»

Ganz unten auf der Seite steht die **Versionsnummer** (z.B. «Version 37 vom 18.12.2026») und daneben **«Was ist neu?»**. Dort sind alle Änderungen aufgelistet, die neueste zuerst. Nach einem Update zeigt die App beim nächsten Öffnen einmal oben den Hinweis **«Neu in Version …»**. Mit «OK, verstanden» verschwindet er. Hast du mehrere Updates verpasst, siehst du alle Neuerungen seit deiner letzten Version.

**Für jede neue Version:**
1. In `js/version.js` einen Eintrag mit der neuen Nummer, dem Datum und kurzen Punkten in einfachen Worten ergänzen.
2. In `sw.js` `VERSION` auf dieselbe Nummer setzen.

Ein Test (`node --test`) prüft, dass beides zusammenpasst.

## Sichern & Wiederherstellen

Deine Anpassungen sind nur im Browser des jeweiligen Geräts gespeichert. Safari löscht diese Daten, wenn du die Seite etwa 7 Tage nicht öffnest. Ausnahme: Du hast sie zum Home-Bildschirm hinzugefügt. Deshalb gibt es unter **«Einstellungen und Daten»** zwei Knöpfe:

- **«Sicherung speichern»** erstellt eine kleine Datei `finanz-sicherung-JJJJ-MM-TT.json` auf deinem Gerät. Auf dem iPhone/iPad öffnet sich das Teilen-Menü: **«In Dateien sichern»** wählen, z.B. in OneDrive. Am PC landet die Datei im Ordner «Downloads».
- **«Sicherung wiederherstellen»** liest so eine Datei wieder ein. Den Knopf gibt es auch auf der Startseite, also bevor eine Excel-Datei geladen ist.

**In der Sicherung:**
- Einstellungen und Kategorie-Regeln
- bei den Fixkosten: Konto/Bereich, Namen, Beträge, Rechnungsmonate, Kündigungen und Markierungen
- die Art pro Vermögenskonto und der Verlauf-Filter
- die in der App erfassten Vermögensstände und Pikett

**Nicht drin** sind die Daten aus deiner Excel-Datei. Die lädst du auf jedem Gerät wie gewohnt.

**Wichtig: Jeder Browser hat einen eigenen Speicher.** Safari, Chrome und die App auf dem Home-Bildschirm sehen nicht die gleichen Daten, auch auf demselben Gerät. Erstelle die Sicherung dort, wo du deine Anpassungen gemacht hast. Ist eine Sicherung leer, sagt dir die App das beim Wiederherstellen.

**Beim Wiederherstellen:**
- Einstellungen und angepasste Posten aus der Sicherung ersetzen die gleichen auf dem Gerät. Alles andere bleibt.
- Vermögensstände werden nur ergänzt, nie überschrieben.
- Die App zeigt vorher an, was übernommen wird, und fragt nach.

**Datenschutz:** Die Datei wird nirgends hochgeladen. Sie enthält deine persönlichen Einstellungen und Vermögensstände. Bewahre sie privat auf und lege sie nie ins Repository; `.gitignore` schliesst `.json`-Dateien aus. Tipp: Nach grösseren Änderungen eine neue Sicherung speichern. Die App zeigt an, wann die letzte war.

## Empfohlen: dein Finanz-Sheet als Excel

Am besten liest das Dashboard dein Finanz-Sheet (Google Sheets oder Excel) mit diesen Blättern:

| Blatt | Spalten |
|---|---|
| **Ausgaben** | Datum · Was / Geschäft · Kategorie · Betrag CHF · Konto · Zahlmittel · Notiz |
| **Einnahmen** | Datum · Was / Quelle · Art · Betrag CHF · Konto · Notiz |
| **Fixkosten** | Posten · Gruppe · Rhythmus · Betrag CHF · Pro Monat · Konto · Notiz · Über Topf · Fällig |

| **Vermögen** | Stichtag · Konto / Anlage · Art · Stand CHF · Eingezahlt CHF · Notiz |

**Blatt «Vermögen»:** Einmal im Monat, am 27., trägst du pro Konto und Anlage eine Zeile mit dem Stand ein. Das dauert etwa 5 Minuten.
- **Art:** Konto · Rücklage · Vorsorge · Investment · Schulden · Kinder
- **Schulden**, zum Beispiel die Kreditkarte, trägst du als negativen Betrag ein.
- **Eingezahlt CHF** brauchst du nur bei Vorsorge und Investments, also die Summe aller bisherigen Einzahlungen. Damit zeigt das Dashboard Gewinn oder Verlust.
- **Kinderkonten** werden separat gezeigt und zählen nicht zum Nettovermögen.
- Fehlt ein Konto in einem Monat, übernimmt das Dashboard den letzten bekannten Stand.

Aus dem Blatt **Übersicht** wird nur die Tabelle «Budget variabel» (Topf · Budget) gelesen. Alles andere, auch der «Jahresplan», berechnet das Dashboard selbst.

Damit zeigt das Dashboard zusätzlich:
- **Fixkosten nach Gruppe.** «Pro Monat» rechnet das Dashboard immer selbst aus (Betrag ÷ Teiler: monatlich 1, vierteljährlich 3, halbjährlich 6, jährlich 12, alle 3 Jahre 36). So gilt es:
  - «Einnahme» zählt als feste Einnahme, zum Beispiel der Lohn und der 13. Monatslohn.
  - «Sparen & Investieren» zählt als gespart. **Ausnahme:** Rücklagen wie Ferien oder Weiterbildung zählen nicht, weil sie später ausgegeben werden.
  - «Überweisung» ist eine Umbuchung zwischen eigenen Konten.
  - **Interne Einzahlungen:** Steht eine Überweisung (zum Beispiel Privat → Gem. Konto) beim anderen Konto nochmals als «Einnahme», erkennt das Dashboard das am gleichen Betrag und zählt sie im Total nur einmal.
  - **Planwerte** wie «Pikettdienst» zählen nicht, weil das Tatsächliche im Blatt Einnahmen steht.
  - Die Stichwörter für Rücklagen und Planwerte kannst du unter «Einstellungen und Daten» anpassen.
- **Zwei Sichten:**
  - **Alle Konten** ist der ganze Haushalt: interne Überweisungen heben sich auf, und Geschäftliches («nicht mitzählen») bleibt draussen.
  - **Ein Konto** (Topf) zeigt es wie die Tabelle «Töpfe» im Sheet: **Einnahmen · Fix & Sparen · Variabel · Übrig**.
- **Kennzahlen aus deinem Sheet**, zum Beispiel Kreditkarte Schulden oder Limite, so wie sie beim Herunterladen berechnet waren.
- **Fällige Rechnungen** der nächsten 3 Monate, gemäss der Spalte «Fällig» (zum Beispiel `Feb, Mai, Aug, Nov`).
- **Rechnungs-Topf:** Für Rechnungen, die über ein eigenes Konto bezahlt werden (Spalte «Über Topf» = ja): Wie viel muss monatlich einbezahlt werden, und reicht der Topf für die nächsten 12 Monate? Dafür trägst du den aktuellen Kontostand unter «Einstellungen und Daten» ein. Die Spalte darf auch einen eigenen Namen haben, wenn er mit «Über» beginnt, z.B. «Über Sparkonto».
- **Budget variabel pro Topf** (= Konto, z.B. Privat und Gem. Konto). Das Budget liest das Dashboard aus der Tabelle «Budget variabel» (Spalten `Topf · Budget`) im Blatt **Übersicht**. Was ausgegeben wurde, rechnet es für jeden Monat selbst aus den variablen Ausgaben dieses Kontos.
- **Konto-Filter** «Alle Konten / Gem. Konto / Privat»

**So holst du die Excel-Datei:**
- **Google Sheets am PC:** Datei → Herunterladen → Microsoft Excel (.xlsx)
- **Google Sheets auf iPhone/iPad:** ⋯ → Teilen und exportieren → Kopie senden → Excel → «In Dateien sichern»
- **Excel:** die Datei direkt wählen

Das Dashboard verbindet sich bewusst **nicht** mit Google, so bleibt die Netzwerk-Sperre bestehen. Für neue Zahlen lädst du die Datei einfach erneut. Sie ersetzt die Buchungen im gleichen Zeitraum.

**Geschäftliches ausblenden:** Unter «Einstellungen und Daten → nicht mitzählen» trägst du die Kategorie oder Gruppe ein, zum Beispiel deinen Firmennamen. Diese Angabe bleibt nur auf deinem Gerät.

## Tägliche Ausgaben erfassen

Mit **«+ Ausgabe»** oben rechts (auf dem iPhone das **+**) hältst du eine Ausgabe sofort fest: Betrag, Datum (heute ist vorausgefüllt), Kategorie, bezahlt mit (Bar, Karte, Twint, Andere), Topf (Privat / Gem. Konto) und eine freiwillige Notiz. Lässt du die Kategorie leer, ordnen deine Regeln anhand der Notiz zu (z.B. «Apotheke» → Gesundheit).

- Gespeichert wird **nur auf diesem Gerät**. Die Einträge sind in «Sichern & Wiederherstellen» enthalten.
- **Keine Doppelzählung:** Steht dieselbe Karten- oder Twint-Zahlung später in einem Bank- oder Kreditkarten-Auszug oder im Sheet (gleicher Betrag, Datum ±3 Tage), zählt sie nur einmal. In der Liste ist sie dann durchgestrichen. Bar-Einträge werden nur mit dem Sheet/Haushaltsbuch verglichen – die Bank sieht ja nur den Bancomat-Bezug, und der ist eine Umbuchung «Bargeldreserve».
- Antippen eines Eintrags unter «Von Hand erfasst» öffnet ihn zum Ändern oder Löschen.

### Quittung oder Screenshot lesen

Im Formular «Ausgabe erfassen» gibt es oben **«Quittung / Screenshot»**. Du fotografierst eine Quittung oder wählst einen Screenshot einer Zahlung (z.B. Twint) aus deinen Fotos. Die App liest den Text **auf dem Gerät** und schlägt vor:

- **Betrag:** bei Twint «CHF … gesendet/bezahlt» oder «Total: –…», bei Quittungen die Zeile «Total», «Summe» oder «zu bezahlen» (nicht Zwischensumme, Rückgeld oder MWST), sonst der grösste CHF-Betrag
- **Datum** (auch mit 2-stelligem Jahr), **Geschäft** als Notiz und **bezahlt mit** (Twint, Bar, Karte)

Du prüfst und tippst auf «Speichern». **Das Bild wird weder hochgeladen noch gespeichert**, ebenso wenig IBAN-Reste, Kartennummern, Transaktionsnummern oder der Name einer Person bei einer Geldsendung. Steht «erhalten», weist die App darauf hin, dass das eine Einnahme ist.

Beim ersten Scan lädt die App die Texterkennung (ca. 4.5 MB, von dieser Webseite, nicht von einem fremden Server). Danach bleibt sie auf dem Gerät gespeichert und funktioniert auch offline. Alternative ohne Texterkennung: **«Text einfügen»** – auf dem iPhone im Foto lange auf den Text drücken, «Kopieren», einfügen, «Auslesen».

**Wo geht dein Geld hin?** zeigt die variablen Ausgaben des gewählten Monats (ohne Fixkosten), grösste zuerst, mit Anteil, Vormonat und deinem Schnitt der bis zu 12 Monate davor. Liegt eine Kategorie deutlich über deinem Schnitt (mindestens 20 % und CHF 30), erscheint ein Hinweis **«Sparpotenzial»**.

**Jahresvergleich** zeigt eine Tabelle Kategorie × Monat für das gewählte Jahr, mit Total und Schnitt pro Monat – wahlweise nur variable oder alle Ausgaben. Rote Zahlen liegen mehr als 20 % über dem eigenen Monatsschnitt. Auf dem iPhone seitlich wischen.

## Monatssumme für Claude

In der Übersicht unten gibt es die Karte **«Monatssumme für Claude»**. Ein Tipp auf **«Monatssumme erstellen»** fasst den oben gewählten Monat als Text (Markdown) zusammen:

- **Überblick:** Einnahmen, Ausgaben total, davon Fixkosten und variabel, Rückerstattungen, Übrig, Sparquote, Sparen, Umbuchungen raus/rein.
- **Je Topf:** pro Konto bzw. Topf (z.B. Privat / Gem. Konto) Einnahmen, Fixkosten und variable Ausgaben.
- **Ausgaben je Kategorie** mit Anteil fix/variabel und **Einnahmen je Art**.

Bewusst **nicht** enthalten: IBAN, Kontonummern (Endungen wie «···1234» werden entfernt), Einzelbuchungen, Buchungstexte und Händlernamen. Buchungen mit der Art «Nicht mitzählen» fehlen wie überall. Hast du oben ein einzelnes Konto gewählt, gilt die Summe nur für dieses Konto.

Mit **«Kopieren»** kommt der Text in die Zwischenablage, zum Einfügen in einen Chat. **«Als .md speichern»** legt die Datei `monatssumme-JJJJ-MM.md` auf deinem Gerät ab. Es wird nichts hochgeladen. Die Datei bitte nicht ins Repository legen.

## Eigene Händler-Regeln

Unter «Einstellungen und Daten» → **«Eigene Händler-Regeln»** fügst du deine Regeln als Text ein: mit Semikolon getrennt, eine Zeile pro Stichwort. Die Kopfzeile darf dabei sein.

```
Stichwort;Art;Kategorie;Ausser wenn enthält;Betrag bis;Notiz
Mustermarkt;Ausgabe;Lebensmittel;Mustermarkt Restaurant;;
Tankstelle Beispiel;Ausgabe;Restaurant;;15.00;kleiner Betrag = Kaffee
Tankstelle Beispiel;Ausgabe;Mobilität;;;sonst Tanken
Muster Sparplan;Umbuchung;;;;
```

- **Stichwort:** ein Teil des Buchungstexts. Gross- und Kleinschreibung spielt keine Rolle.
- **Art:**
  - **Ausgabe:** Die Kategorie muss es in der App schon geben.
  - **Einnahme**
  - **Umbuchung:** zählt weder als Ausgabe noch als Einnahme.
  - **Fixkosten:** Als Kategorie steht der Name des Fixkosten-Postens. So wird der Posten erkannt, ohne dass du ihn umbenennst.
  - **Nicht mitzählen:** zählt gar nicht, z.B. für Geschäftliches.
- **Ausser wenn enthält:** Die Regel gilt nicht, wenn dieser Text auch im Buchungstext steht.
- **Betrag bis:** Die Regel gilt nur bis zu diesem Betrag. Beim gleichen Stichwort gewinnt die Regel mit Grenze vor der ohne Grenze.

**Vorschau:** Bevor etwas übernommen wird, zeigt die App neue, geänderte, schon vorhandene oder doppelte und ungültige Zeilen. Ungültig ist z.B. eine unbekannte Kategorie oder Art. Ungültige Zeilen werden nicht übernommen.

**Vorrang und Speicherung:** Deine Regeln gehen den Standard-Regeln vor. Sie gelten für Bank- und Kreditkarten-Auszüge und werden nur auf dem Gerät gespeichert. In der Sicherung sind sie enthalten.

**Export:** «Exportieren» speichert `haendler-regeln.csv` im selben Format. Die Datei gehört nicht ins Repository, `.gitignore` schliesst CSV-Dateien aus.

## Andere Formate: einfaches Haushaltsbuch

Die erste Zeile enthält diese Spaltennamen (die Reihenfolge ist egal):

| Datum | Kategorie | Beschreibung | Einnahmen (CHF) | Ausgaben (CHF) | Zahlungsmittel | Saldo |
|---|---|---|---|---|---|---|
| 01.10.2026 | Wohnen | Miete Wohnung | | 1850.00 | Dauerauftrag | 7200.00 |
| 25.10.2026 | Lohn | Nettolohn | 6420.00 | | Überweisung | 13620.00 |

- Alle Buchungen stehen auf **einem Tabellenblatt**. Es wird das erste Blatt gelesen.
- Beträge sind **positive Zahlen**: Einnahmen in die eine Spalte, Ausgaben in die andere.
- Das Datum darf als Excel-Datum oder als Text wie `24.11.2026` oder `24.11.26` eingetragen sein.
- Eine Titelzeile über der Kopfzeile und leere Zeilen stören nicht.
- **Umbuchungen** (zum Beispiel aufs oder vom Sparkonto) bekommen die Kategorie **«Umbuchung»**. Sie zählen dann nicht als Einnahme oder Ausgabe, und die Sparquote stimmt. Unter «Einstellungen und Daten» kannst du weitere Kategorien als Umbuchung festlegen, zum Beispiel `Sparkonto, Säule 3a`.
- Unterstützt werden `.xlsx` und `.csv`. Eine alte `.xls`-Datei speicherst du in Excel mit «Speichern unter» als `.xlsx`. Aus Numbers exportierst du mit «Ablage → Exportieren → Excel».

### Bank-Exporte (CSV)

Statt oder zusätzlich zum Haushaltsbuch kannst du die **CSV-Exporte deiner Bank** öffnen. Getestet ist das Format der **Raiffeisenbank** (Spalten `IBAN, Booked At, Text, Credit/Debit Amount, Balance, Valuta Date`). Andere Banken mit Datum, Text und Betrag funktionieren oft auch.

- **Mehrere Dateien** gleichzeitig wählen oder später mit «Datei hinzufügen» ergänzen. Jedes Konto wird separat geführt, der Kontostand ist die Summe aller Konten.
- **Keine Doppelten:** Lädst du einen neuen Export vom gleichen Konto, ersetzt er die alten Buchungen im selben Zeitraum.
- **Kategorien** werden aus dem Buchungstext erkannt, zum Beispiel «Coop» → Lebensmittel. Die Regeln kannst du unter «Einstellungen und Daten» anpassen. Dort siehst du auch die häufigsten Texte, die noch keine Kategorie haben.
- **Umbuchungen** zwischen deinen eigenen Konten (Sparkonto, Kreditkarten-Rechnung) erkennen die Standard-Regeln als «Umbuchung». So zählt nichts doppelt.
- **Eigene Regeln:** Die Standard-Regeln enthalten bewusst nur allgemeine Begriffe und keine Namen von bestimmten Banken, Karten oder Apps. Deine persönlichen Regeln (z.B. «Name deiner Karte oder App => Umbuchung») trägst du unter **«Einstellungen und Daten»** ein. Sie bleiben nur auf deinem Gerät und kommen nie ins Repository.
- **Kreditkarten-CSV:** Erkannt an den Spalten `TransactionId, CardId, Date, …, Amount, …, MerchantName, …, Details`.
  - Massgebend ist «Amount» in CHF, das Datum ist das Kaufdatum.
  - Die Zahlung an die Karte (ohne Kartennummer, negativer Betrag) ist eine Umbuchung.
  - «Sollzins» ist eine Ausgabe «Rechnungen & Gebühren».
  - Eine Gutschrift eines Händlers ist eine Rückerstattung.
  - Bei Fremdwährung steht der Originalbetrag nur als Hinweis im Text.
  - Karten- und Transaktionsnummer werden **nie** gespeichert.
  - Auf dem Bankkonto ist die Zahlung an die Karte eine Umbuchung, wenn eine Regel passt, z.B. «kreditkarte» oder der Name deiner Kartenfirma. Den ergänzt du nur lokal in deinen Regeln.
- **Konto wählen:** Beim ersten Laden eines Bank-Exports fragt die App, ob das Konto zu **«Privat»** oder **«Gem. Konto»** gehört. Die Wahl wird nur auf dem Gerät gespeichert (und in der Sicherung). Ändern kannst du sie unter «Einstellungen und Daten» → «Geladene Konten».
- **Umbuchungen zwischen eigenen Konten:** Steht im Buchungstext die Endung eines anderen geladenen Kontos (z.B. «···2222»), zählt die Buchung als Umbuchung. Weitere Umbuchungen erkennt die App an Stichwörtern wie Sparkonto, Säule 3a, Depot, Krypto, Kinderkonto, Aufladung, Rechnungskonto oder Kartenabrechnung. Die Stichwörter passt du in den Kategorie-Regeln an.
- **Aufrundung (Raiffeisen):** Steht im Text «inkl. Rundungsbetrag von CHF 0.35 zugunsten …», zählt als Ausgabe nur der Betrag ohne Rundung. Der Rundungsbetrag erscheint als eigene Buchung «Aufrundung» und zählt als Sparen.
- **Kaufdatum statt Buchungsdatum:** Steht im Text ein Kaufdatum wie «30.11.2026, 18:45, Debitkarte», gilt dieses Datum. Ein Einkauf vom 30. November zählt so zum November, auch wenn er erst im Dezember gebucht wird. Ohne Kaufdatum (z.B. TWINT) gilt die Valuta.
- **Bancomat-Bezüge** zählen standardmässig als Umbuchung «Bargeldreserve», weil das Geld noch da ist, nur in bar. Unter «Einstellungen und Daten» kannst du sie auf Ausgabe umstellen.
- **Keine Doppelten:** Lädst du denselben Auszug nochmals, ersetzt er die Buchungen desselben Kontos im gleichen Zeitraum.
- **Datenschutz:** Von der IBAN werden nur die letzten 4 Ziffern gespeichert, zum Beispiel «Raiffeisen ···1234». Stehen im Buchungstext eine IBAN oder eine Kartennummer, werden sie beim Einlesen ebenfalls auf die letzten 4 Ziffern gekürzt.
- **Achtung:** Lade nicht dieselben Ausgaben doppelt, zum Beispiel das Haushaltsbuch **und** den Bank-Export für denselben Zeitraum. Das Dashboard warnt dich in diesem Fall.

Zum Ausprobieren gibt es **erfundene Beispieldaten** im Sheet-Format unter [`beispieldaten/beispiel-finanzen.xlsx`](beispieldaten/beispiel-finanzen.xlsx). Auf der Startseite lädst du sie mit «Beispieldaten ansehen».

## Datenschutz – so ist er umgesetzt

1. **Kein Upload.** Die Excel-Datei wird nur im Browser gelesen. Den Code dafür findest du in `js/xlsx-reader.js`. Es wird keine fremde Excel-Bibliothek verwendet.
2. **Netzwerk-Sperre.** Eine Sicherheitsregel in `index.html` (die «Content-Security-Policy») verbietet dem Browser, Verbindungen zu anderen Servern aufzubauen. Selbst ein Fehler im Code könnte so keine Daten verschicken.
3. **Keine fremden Server.** Auch die Diagramm-Bibliothek (Chart.js) und die Texterkennung (Tesseract.js) liegen im Repository unter `vendor/`. Für die Texterkennung erlaubt die Sicherheitsregel zusätzlich `'wasm-unsafe-eval'`: Damit darf der Browser deren WebAssembly-Programm aus `vendor/tesseract/` ausführen – fremde Server bleiben gesperrt. Es gibt keine Schriften, kein Tracking und keine Statistik von anderen Anbietern.
4. **Keine echten Daten im Repository.** Die Datei `.gitignore` sorgt dafür, dass Git **alle** Excel-, CSV- und Numbers-Dateien, Fotos (JPG, HEIC, «IMG_…», «Screenshot…») und Exporte aus der App ignoriert. Die einzige Ausnahme sind die Beispieldaten.
5. **Speichern nur auf deinem Gerät.** Damit du die Datei nicht jedes Mal neu wählen musst, merkt sich der Browser die Buchungen. Sie liegen nur in diesem Browser auf diesem Gerät. Auf anderen Geräten musst du die Datei einmal separat öffnen. Löschen kannst du sie jederzeit unter «Einstellungen und Daten → Daten von diesem Gerät löschen».

> **Gut zu wissen (iPhone/iPad):** Safari löscht gespeicherte Webseiten-Daten, wenn du eine Seite 7 Tage lang nicht benutzt. Fügst du die Seite zum Home-Bildschirm hinzu (siehe unten), passiert das nicht. Deine Excel-Datei selbst ist davon nie betroffen.

### Selbst nachprüfen, dass nichts hochgeladen wird

Am PC in Chrome, Edge oder Firefox:

1. Drücke `F12`, um die Entwicklerwerkzeuge zu öffnen.
2. Wähle den Tab **«Netzwerk»** (Network).
3. Öffne deine Excel-Datei.

Du siehst nur Dateien von der eigenen Seite (`.js`, `.css`, Icons) und keine Anfrage an einen anderen Server.

## Benutzen

### Auf dem iPhone oder iPad

1. Öffne die Webadresse der Seite in **Safari** (siehe «Online stellen» unten).
2. Tippe auf **«Excel-Datei wählen»** und wähle deine Datei aus der Dateien-App, aus iCloud Drive oder aus OneDrive.
3. Als App auf dem Home-Bildschirm: Tippe auf **Teilen** (Quadrat mit Pfeil), dann auf **«Zum Home-Bildschirm»**. Danach startet die Seite wie eine App und funktioniert auch ohne Internet.

### Am PC

Öffne die Webadresse im Browser und klicke auf **«Excel-Datei wählen»**.

### Daten aktualisieren

Hast du in deiner Excel neue Buchungen eingetragen, wähle die Datei einfach erneut über «Andere Datei». Die alten Daten werden dabei ersetzt.

## Online stellen (GitHub Pages)

Online gestellt wird **nur der Programmcode** dieser Seite. Deine Finanzdaten liegen nie auf GitHub.

**Wichtig:** Bei einem **privaten** Repository gibt es GitHub Pages nur mit einem kostenpflichtigen Abo (GitHub Pro). Du hast zwei Möglichkeiten:

- **A) Repository öffentlich machen** (gewählt). Das ist gratis und unbedenklich, weil darin nur Code und erfundene Beispieldaten liegen. Vorher solltest du kurz prüfen, dass wirklich keine echte Datei im Repository ist (`git ls-files` zeigt alle Dateien). Auf GitHub: **Settings → General → ganz unten «Danger Zone» → Change visibility → Make public**.
- **B) GitHub Pro abonnieren** und das Repository privat lassen. Die Webseite selbst ist auch dann öffentlich erreichbar, sie enthält aber keine Daten.

So schaltest du die Seite ein:

1. Den Code in den Branch `main` übernehmen, zum Beispiel über einen Pull Request.
2. Auf GitHub: **Settings → Pages → Source: «Deploy from a branch» → Branch `main`, Ordner `/ (root)` → Save**.
3. Nach 1–2 Minuten ist die Seite erreichbar unter: `https://<dein-github-name>.github.io/finanz-dashboard/`

## Für später: Dateien im Projekt

Was als Nächstes kommt, steht im **[Fahrplan](FAHRPLAN.md)**.

```
FAHRPLAN.md                 Gemeinsamer Fahrplan, Schritt für Schritt
index.html                  Die Webseite (mit Netzwerk-Sperre)
css/style.css               Aussehen (hell/dunkel, iPhone/iPad/PC)
js/xlsx-reader.js           Liest Excel und CSV direkt im Browser
js/version.js               Versionsnummer und Liste «Was ist neu?»
js/sicherung.js             Sichern & Wiederherstellen der Anpassungen (Datei bleibt auf dem Gerät)
js/rechnen.js               Erkennt Spalten/Bank-Formate, Kategorie-Regeln, rechnet Monate,
                            Sparquote, Kontostand und Warnungen aus
js/app.js                   Bedienung, Diagramme und Speichern auf dem Gerät
vendor/chart.umd.min.js     Diagramm-Bibliothek Chart.js 4.5.1 (MIT-Lizenz)
vendor/tesseract/           Texterkennung Tesseract.js 7.0.0 + deutsche Sprachdaten (Apache-2.0), siehe README dort
sw.js, manifest.webmanifest Offline-Funktion und «App» auf dem Home-Bildschirm
beispieldaten/              Erfundene Beispieldaten (einzige erlaubte Excel-Datei)
tools/erzeuge_beispieldaten.py  Erzeugt die Beispieldaten neu
tests/                      Automatische Tests für Rechenlogik und Sicherung (nur erfundene Daten)
```

Beispieldaten neu erzeugen: `pip install openpyxl` und danach `python3 tools/erzeuge_beispieldaten.py`

Nach Änderungen am Code erhöhst du in `sw.js` die Zeile `VERSION`, damit iPhone und iPad die neue Version laden.

Zum lokalen Testen am PC: Starte im Projektordner `python3 -m http.server` und öffne `http://localhost:8000`.

## Automatische Tests

Die Rechenlogik in `js/rechnen.js` wird mit automatischen Tests geprüft. Dazu brauchst du nur **Node.js** (ab Version 18). Es wird nichts installiert, und es gibt keine weiteren Abhängigkeiten.

```
node --test
```

Im Projektordner ausführen. Am Schluss steht z.B. `# pass 111` und `# fail 0`. Alle Tests müssen grün sein, bevor eine Änderung online geht.

Die Tests prüfen:
- die Erkennung der Blätter und Spalten des Finanz-Sheets und des Bank-Exports (IBAN nur gekürzt),
- dass IBANs und Kartennummern im Buchungstext geschwärzt werden,
- Bank-Auszüge: Konto wählen, erneuter Import ohne Doppelte, Überträge zwischen eigenen Konten als Umbuchung,
- Raiffeisen-Details: Aufrundung, Kaufdatum/Valuta, Bancomat, und die Arten Pikett, Andere und Rückerstattung im Blatt «Einnahmen»,
- den Kreditkarten-CSV (ohne gespeicherte Kartennummer) und das Aufteilen von Sammel-Daueraufträgen,
- den Abgleich der Fixkosten mit den Auszügen (keine Doppelzählung, geänderter Betrag, fehlende Buchung),
- eigene Händler-Regeln: Vorschau (neu, geändert, doppelt, ungültig), Ausser-Text, Betragsgrenze, Vorrang, Export,
- Fixkosten pro Monat und Fälligkeiten,
- dass Umbuchungen und die Kreditkarten-Begleichung nicht als Ausgabe zählen,
- «nicht mitzählen», den ignorierten Planwert Pikett,
- das Budget je Topf,
- das Vermögen mit negativen Schulden,
- Sichern & Wiederherstellen: fremde oder kaputte Dateien werden abgelehnt, Vermögensstände nie überschrieben,
- dass Versionsnummer, «Was ist neu?» und `sw.js` zusammenpassen und alle Programmdateien offline verfügbar sind.

Alle Testdaten sind **erfunden** und stehen direkt in `tests/rechnen.test.js`. Echte Daten gehören nie in die Tests.
