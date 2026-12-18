/*
 * Automatische Tests für js/rechnen.js
 *
 * Start:  node --test
 * Ohne Abhängigkeiten – nur der eingebaute Test-Runner von Node (ab Version 18).
 * Alle Testdaten sind ERFUNDEN und stehen direkt in dieser Datei.
 */
"use strict";
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// rechnen.js ist für den Browser geschrieben (setzt window.Analyse).
// Hier wird es in einer kleinen Sandbox mit einem «window»-Objekt geladen.
function ladeAnalyse() {
  const code = fs.readFileSync(path.join(__dirname, "..", "js", "rechnen.js"), "utf8");
  const window = {
    // einfache Formatierung für die Texte der Warnungen
    Format: {
      chf: v => `CHF ${Number(v).toFixed(2)}`,
      prozent: v => `${(v * 100).toFixed(1)} %`,
      datum: iso => iso,
    },
  };
  vm.runInNewContext(code, { window });
  return window.Analyse;
}
const A = ladeAnalyse();

// Objekte aus der Sandbox haben eigene Prototypen -> über JSON vergleichen
const gleich = (ist, soll, text) => assert.deepEqual(JSON.parse(JSON.stringify(ist)), soll, text);
// Werte auf Rappen genau vergleichen
const rappen = (ist, soll, text) => assert.equal(Math.round(ist * 100), Math.round(soll * 100), text);
const gleichListe = (ist, soll) => assert.deepEqual(JSON.parse(JSON.stringify(ist)), soll);
const gleichMenge = (ist, soll) => gleichListe([...ist].sort(), [...soll].sort());

// ---------- Erfundene Arbeitsmappe im Format des Finanz-Sheets ----------
// (So, wie der Excel-Leser sie liefert: [{ name, zeilen: [[...], ...] }])
function beispielMappe() {
  return [
    {
      name: "Übersicht",
      zeilen: [
        [],
        ["", "Finanz-Übersicht"],
        [],
        ["", "Monat", "01.10.2026"],
        [], [], [],
        ["", "Topf", "Budget"],
        ["", "Privat", 800],
        ["", "Gem. Konto", "1'200.00"],
        ["", "Total", 2000],
        [],
      ],
    },
    {
      name: "Ausgaben",
      zeilen: [
        ["Datum", "Was / Geschäft", "Kategorie", "Betrag CHF", "Konto", "Zahlmittel", "Notiz"],
        ["03.10.2026", "Wocheneinkauf", "Lebensmittel", 120.5, "Gem. Konto", "Debitkarte", ""],
        ["12.10.2026", "Pizzeria", "Auswärts & Kaffee", 64, "Privat", "Kreditkarte", ""],
        ["", "", "", "", "", "", ""],
        ["20.10.2026", "ohne Betrag", "Lebensmittel", "", "Privat", "", ""],
      ],
    },
    {
      name: "Einnahmen",
      zeilen: [
        ["Datum", "Was / Quelle", "Kategorie", "Betrag CHF", "Konto"],
        ["25.10.2026", "Arbeitgeber", "Lohn", 5000, "Privat"],
      ],
    },
    {
      name: "Fixkosten",
      zeilen: [
        ["Posten", "Gruppe", "Rhythmus", "Betrag CHF", "Pro Monat", "Konto", "Notiz", "Über Topf", "Fällig"],
        ["Miete", "Wohnen", "monatlich", 1500, "=FORMEL", "Gem. Konto", "", false, ""],
        ["Hausrat", "Versicherungen", "jährlich", 240, 999, "Gem. Konto", "", "ja", "Apr"],
      ],
    },
    {
      name: "Vermögen",
      zeilen: [
        ["Stichtag", "Konto / Anlage", "Art", "Stand CHF", "Eingezahlt CHF", "Notiz"],
        ["27.10.2026", "Bank A", "Konto", 3000, "", ""],
        ["27.10.2026", "Karte Z", "Schulden", 400, "", "positiv eingetragen"],
      ],
    },
  ];
}

// =====================================================================
describe("Erkennung der Blätter und Spalten", () => {
  test("Finanz-Sheet wird an den Blattnamen erkannt", () => {
    const r = A.ausArbeitsmappe(beispielMappe(), "test.xlsx");
    assert.equal(r.typ, "sheet");
    assert.equal(r.anzahlAusgaben, 2);
    assert.equal(r.anzahlEinnahmen, 1);
    assert.equal(r.uebersprungen, 1, "Zeile ohne Betrag wird übersprungen, leere Zeile ignoriert");
    assert.equal(r.fixkosten.length, 2);
    assert.equal(r.vermoegen.length, 2);
    assert.equal(r.von, "2026-10-03");
    assert.equal(r.bis, "2026-10-25");
  });

  test("Spalten der Ausgaben werden richtig zugeordnet", () => {
    const r = A.ausArbeitsmappe(beispielMappe());
    const b = r.buchungen.find(x => x.beschreibung === "Pizzeria");
    assert.equal(b.datum, "2026-10-12");
    assert.equal(b.kategorieDatei, "Auswärts & Kaffee");
    assert.equal(b.konto, "Privat");
    assert.equal(b.zahlungsmittelDatei, "Kreditkarte");
    assert.equal(b.ausgabe, 64);
    assert.equal(b.einnahme, 0);
    const lohn = r.buchungen.find(x => x.kategorieDatei === "Lohn");
    assert.equal(lohn.einnahme, 5000);
  });

  test("Fixkosten-Blatt mit anderem Namen wird an den Spalten erkannt", () => {
    const r = A.ausArbeitsmappe([{
      name: "Tabelle1",
      zeilen: [
        ["Meine Fixkosten"],
        [],
        ["Posten", "Gruppe", "Rhythmus", "Betrag CHF", "Konto"],
        ["Handy", "Telefon", "monatlich", 30, "Privat"],
      ],
    }]);
    assert.equal(r.typ, "sheet");
    assert.equal(r.fixkosten.length, 1);
    assert.equal(r.fixkosten[0].posten, "Handy");
  });

  test("Unbekannte Datei: Fehler nennt Blätter und Spalten, aber keine Werte", () => {
    assert.throws(
      () => A.ausArbeitsmappe([{ name: "Irgendwas", zeilen: [["Spalte A", "Spalte B"], ["geheim", 123]] }]),
      e => {
        assert.match(e.details, /«Irgendwas»: Spalte A · Spalte B/);
        assert.doesNotMatch(e.details, /geheim|123/);
        return true;
      },
    );
  });

  test("Bank-Export (Raiffeisen-CSV-Format) wird erkannt, IBAN nur gekürzt", () => {
    const r = A.ausArbeitsmappe([{
      name: "export",
      zeilen: [
        ["IBAN", "Booked At", "Text", "Credit/Debit Amount", "Balance", "Valuta Date"],
        ["CH00 0000 0000 0000 0000 9", "2026-10-02 00:00:00.0", "Einkauf Laden", "-45.30", "1954.70", "2026-10-02"],
        ["CH00 0000 0000 0000 0000 9", "2026-10-01 00:00:00.0", "Gutschrift Lohn", "2000.00", "2000.00", "2026-10-01"],
      ],
    }]);
    assert.equal(r.typ, "tabelle");
    assert.equal(r.istBank, true);
    assert.equal(r.konto, "Raiffeisen ···0009");
    assert.ok(!JSON.stringify(r).includes("CH00 0000"), "volle IBAN darf nirgends vorkommen");
    assert.equal(r.buchungen[0].datum, "2026-10-01", "älteste Buchung zuerst");
    assert.equal(r.buchungen[1].ausgabe, 45.3);
  });

  test("Beträge und Daten in Schweizer Schreibweise", () => {
    assert.equal(A.zuBetrag("1'234.50"), 1234.5);
    assert.equal(A.zuBetrag("CHF −20.00"), -20);
    assert.equal(A.zuBetrag("1.234,50"), 1234.5);
    assert.equal(A.zuDatum("27.11.26"), "2026-11-27");
    assert.equal(A.zuDatum(46000), "2025-12-09", "Excel-Datumszahl");
    assert.equal(A.zuDatum("31.13.2026"), null);
  });
});

// =====================================================================
describe("Fixkosten pro Monat", () => {
  const blatt = rhythmen => A.ausArbeitsmappe([{
    name: "Fixkosten",
    zeilen: [["Posten", "Gruppe", "Rhythmus", "Betrag CHF", "Pro Monat", "Konto", "Fällig"]]
      .concat(rhythmen.map(([posten, rhythmus, betrag, faellig]) => [posten, "Diverses", rhythmus, betrag, 1, "Privat", faellig || ""])),
  }]).fixkosten;

  test("Pro Monat = Betrag × Häufigkeit ÷ 12 (die Spalte «Pro Monat» wird neu berechnet)", () => {
    const f = blatt([
      ["Monatlich", "monatlich", 100],
      ["Quartal", "vierteljährlich", 300],
      ["Halbjahr", "halbjährlich", 600],
      ["Jahr", "jährlich", 1200],
      ["Drei Jahre", "alle 3 Jahre", 360],
    ]);
    const pro = Object.fromEntries(f.map(x => [x.posten, x.proMonat]));
    gleich(pro, { Monatlich: 100, Quartal: 100, Halbjahr: 100, Jahr: 100, "Drei Jahre": 10 });
  });

  test("Fälligkeit: Monatsnamen und Zahlen werden gelesen", () => {
    const f = blatt([["Q", "vierteljährlich", 30, "Jan, Apr, Jul, Okt"], ["J", "jährlich", 10, "März"], ["M", "monatlich", 5]]);
    gleich(f[0].faellig, [1, 4, 7, 10]);
    gleich(f[1].faellig, [3]);
    assert.equal(f[2].faellig.length, 12, "monatlich ohne Angabe = jeden Monat");
  });

  test("Fixkosten zählen in jedem Monat als Ausgabe (Haushalts-Sicht)", () => {
    const fix = blatt([["Miete", "monatlich", 1500], ["Versicherung", "jährlich", 600]]);
    const liste = A.fixBuchungen(fix, ["2026-09", "2026-10"]);
    A.zuordnen(liste, "");
    const d = A.berechne(liste, ["Umbuchung"]);
    rappen(d.proMonat["2026-10"].ausgaben, 1550);
    rappen(d.proMonat["2026-10"].fixAusgaben, 1550);
  });

  test("Gekündigte Posten zählen ab dem Kündigungsmonat nicht mehr", () => {
    const fix = blatt([["Abo", "monatlich", 20]]).map(f => ({ ...f, gekuendigtAb: "2026-10" }));
    const liste = A.fixBuchungen(fix, ["2026-09", "2026-10", "2026-11"]);
    gleich(liste.map(b => b.datum), ["2026-09-01"]);
  });
});

// =====================================================================
describe("Umbuchungen und Kreditkarten-Begleichung zählen nicht als Ausgabe", () => {
  const buchung = (datum, beschreibung, einnahme, ausgabe, extra = {}) =>
    ({ datum, beschreibung, kategorieDatei: "", zahlungsmittelDatei: "", konto: "Bank ···0001", einnahme, ausgabe, saldo: null, nr: 0, ...extra });

  test("Bank-Buchungen mit den Standard-Regeln", () => {
    const liste = [
      buchung("2026-10-25", "Gutschrift Lohn Arbeitgeber", 5000, 0),
      buchung("2026-10-03", "Einkauf Coop", 0, 200),
      buchung("2026-10-10", "Übertrag auf Sparkonto", 0, 1000),
      buchung("2026-10-28", "Kreditkarte Monatsrechnung", 0, 800),
      buchung("2026-10-29", "Rückzahlung vom Sparkonto", 300, 0),
    ];
    A.zuordnen(liste, A.STANDARD_REGELN);
    const pm = A.berechne(liste, ["Umbuchung"]).proMonat["2026-10"];
    rappen(pm.einnahmen, 5000, "Rückzahlung vom eigenen Konto ist kein Einkommen");
    rappen(pm.ausgaben, 200, "nur der Einkauf zählt als Ausgabe");
    rappen(pm.umbuchungRaus, 1800);
    rappen(pm.umbuchungRein, 300);
    assert.equal(liste.find(b => /Kreditkarte/.test(b.beschreibung)).kategorie, "Umbuchung");
  });

  test("Kategorie aus dem Sheet hat Vorrang vor den Regeln", () => {
    const liste = [buchung("2026-10-03", "Kreditkarte", 0, 50, { kategorieDatei: "Kleider", quelle: "sheet" })];
    A.zuordnen(liste, A.STANDARD_REGELN);
    assert.equal(liste[0].kategorie, "Kleider");
  });

  test("Fixkosten: Überweisungen (auch Kreditkarten-Rückzahlung) und interne Einzahlungen zählen nicht", () => {
    const fix = A.ausArbeitsmappe([{
      name: "Fixkosten",
      zeilen: [
        ["Posten", "Gruppe", "Rhythmus", "Betrag CHF", "Konto"],
        ["Lohn", "Einnahme", "monatlich", 5000, "Privat"],
        ["Überweisung aufs Gem. Konto", "Überweisung", "monatlich", 1500, "Privat"],
        ["Einzahlung von Privat", "Einnahme", "monatlich", 1500, "Gem. Konto"],
        ["Kreditkarte Rückzahlung", "Überweisung", "monatlich", 400, "Privat"],
        ["Miete", "Wohnen", "monatlich", 1400, "Gem. Konto"],
        ["Säule 3a", "Sparen & Investieren", "monatlich", 300, "Privat"],
      ],
    }]).fixkosten;
    const intern = fix.find(f => f.posten === "Einzahlung von Privat");
    assert.equal(intern.interneEinzahlung, true);
    assert.equal(intern.vonKonto, "Privat");
    assert.equal(A.fixArtGenau(intern), "intern");

    const liste = A.fixBuchungen(fix, ["2026-10"]);
    assert.ok(!liste.some(b => /Überweisung|Rückzahlung|Einzahlung von/.test(b.beschreibung)));
    A.zuordnen(liste, "");
    const pm = A.berechne(liste, ["Umbuchung"]).proMonat["2026-10"];
    rappen(pm.einnahmen, 5000);
    rappen(pm.ausgaben, 1400, "nur die Miete ist eine Ausgabe");
    rappen(pm.sparen, 300, "Säule 3a zählt als gespart, nicht als Ausgabe");
  });
});

// =====================================================================
describe("«Nicht mitzählen»", () => {
  test("Kategorien aus der Liste zählen weder als Einnahme noch als Ausgabe", () => {
    const liste = [
      { datum: "2026-10-01", beschreibung: "Lohn", kategorieDatei: "Lohn", einnahme: 4000, ausgabe: 0, konto: "Privat", nr: 0 },
      { datum: "2026-10-05", beschreibung: "Material", kategorieDatei: "Nebengeschäft", einnahme: 0, ausgabe: 300, konto: "Privat", nr: 1 },
      { datum: "2026-10-06", beschreibung: "Verkauf", kategorieDatei: "Nebengeschäft", einnahme: 450, ausgabe: 0, konto: "Privat", nr: 2 },
      { datum: "2026-10-07", beschreibung: "Einkauf", kategorieDatei: "Lebensmittel", einnahme: 0, ausgabe: 100, konto: "Privat", nr: 3 },
    ];
    A.zuordnen(liste, "");
    const pm = A.berechne(liste, ["Umbuchung", " nebengeschäft "]).proMonat["2026-10"];
    rappen(pm.einnahmen, 4000);
    rappen(pm.ausgaben, 100);
    assert.equal(pm.nachKategorie["Nebengeschäft"], undefined);
  });

  test("Fixkosten-Gruppen aus der Liste fehlen in der Übersicht nach Gruppe", () => {
    const fix = [
      { posten: "Miete", gruppe: "Wohnen", haeufigkeit: 12, betrag: 1400, proMonat: 1400, konto: "Privat", faellig: [] },
      { posten: "Lager", gruppe: "Nebengeschäft", haeufigkeit: 12, betrag: 200, proMonat: 200, konto: "Privat", faellig: [] },
    ];
    const u = A.fixUebersicht(fix, { nichtMitzaehlen: "Umbuchung, Nebengeschäft" });
    gleich(Object.keys(u.nachGruppe), ["Wohnen"]);
  });
});

// =====================================================================
describe("Planwert Pikett wird ignoriert", () => {
  const fix = A.ausArbeitsmappe([{
    name: "Fixkosten",
    zeilen: [
      ["Posten", "Gruppe", "Rhythmus", "Betrag CHF", "Konto"],
      ["Lohn", "Einnahme", "monatlich", 5000, "Privat"],
      ["Pikettdienst (Planwert)", "Einnahme", "monatlich", 300, "Privat"],
    ],
  }]).fixkosten;
  const opt = { ignorieren: "Pikett" };   // Standard-Einstellung der App

  test("fixArtGenau liefert «ignorieren»", () => {
    assert.equal(A.fixArtGenau(fix[1], opt), "ignorieren");
    assert.equal(A.fixArtGenau(fix[0], opt), "einnahme");
  });

  test("zählt nicht als Einnahme, erscheint aber als ignoriert", () => {
    const liste = A.fixBuchungen(fix, ["2026-10"], opt);
    assert.equal(liste.length, 1);
    A.zuordnen(liste, "");
    rappen(A.berechne(liste, ["Umbuchung"]).proMonat["2026-10"].einnahmen, 5000);
    const u = A.fixUebersicht(fix, opt);
    rappen(u.einnahmen, 5000);
    rappen(u.ignoriert, 300);
  });
});

// =====================================================================
describe("Budget je Topf", () => {
  test("Budgets werden aus der Übersicht gelesen (ohne Total-Zeile)", () => {
    const r = A.ausArbeitsmappe(beispielMappe());
    gleich(r.budgets, { Privat: 800, "Gem. Konto": 1200 });
  });

  test("Warnung nur, wenn die variablen Ausgaben eines Topfs das Budget übersteigen", () => {
    const b = (nr, konto, ausgabe, extra = {}) =>
      ({ datum: "2026-10-10", beschreibung: "x", kategorieDatei: "Einkauf", konto, einnahme: 0, ausgabe, nr, ...extra });
    const liste = [
      { datum: "2026-10-01", beschreibung: "Lohn", kategorieDatei: "Lohn", konto: "Privat", einnahme: 6000, ausgabe: 0, nr: 0 },
      b(1, "Privat", 500), b(2, "Privat", 400),                 // 900 > 800
      b(3, "Gem. Konto", 700),                                  // 700 < 1200
      b(4, "Gem. Konto", 1500, { fix: true }),                  // Fixkosten zählen nicht fürs Budget
    ];
    A.zuordnen(liste, "");
    const daten = A.berechne(liste, ["Umbuchung"]);
    rappen(daten.proMonat["2026-10"].variabelNachKonto["Privat"], 900);
    rappen(daten.proMonat["2026-10"].variabelNachKonto["Gem. Konto"], 700);
    const w = A.warnungen(daten, "2026-10",
      { kategorieProzent: 30, minSparquote: 10, grosseAusgabe: 5000, budgetsKonto: { Privat: 800, "Gem. Konto": 1200 } },
      new Date("2026-12-01"));
    const titel = w.map(x => x.titel);
    assert.ok(titel.includes("Budget Privat überschritten"));
    assert.ok(!titel.includes("Budget Gem. Konto überschritten"));
  });
});

// =====================================================================
describe("Vermögen", () => {
  test("Schulden aus dem Sheet werden negativ, das Total zieht sie ab", () => {
    const vmListe = A.ausArbeitsmappe(beispielMappe()).vermoegen;
    const karte = vmListe.find(e => e.konto === "Karte Z");
    assert.equal(karte.art, "Schulden");
    assert.equal(karte.stand, -400);
    const V = A.vermoegenBerechnen(vmListe);
    rappen(V.proMonat["2026-10"].total, 2600);
    rappen(V.proMonat["2026-10"].nachArt.Schulden, -400);
  });

  test("Erfassung in der App: Schulden negativ, «Eingezahlt» nur bei Vorsorge/Investment", () => {
    const s = A.vermoegenEintrag({ datum: "2026-11-27", konto: "Karte Z", art: "Schulden", stand: "250.50" });
    assert.equal(s.stand, -250.5);
    const k = A.vermoegenEintrag({ datum: "2026-11-27", konto: "Bank A", art: "Konto", stand: 100, eingezahlt: 50 });
    assert.equal(k.eingezahlt, null);
    const i = A.vermoegenEintrag({ datum: "2026-11-27", konto: "Depot", art: "Investment", stand: 1100, eingezahlt: 1000 });
    assert.equal(i.eingezahlt, 1000);
  });

  test("Eingefügter Text (Tab-getrennt) wird gelesen, Kopfzeile übersprungen", () => {
    const r = A.vermoegenAusText("Stichtag\tKonto\tArt\tStand\n27.11.2026\tBank A\tKonto\t1'000.00\n27.11.2026\tKarte Z\tSchulden\t90");
    assert.equal(r.fehler.length, 0);
    gleich(r.eintraege.map(e => e.stand), [1000, -90]);
  });

  test("Fehlt ein Konto im Monat, zählt sein letzter Stand weiter (markiert als übernommen)", () => {
    const V = A.vermoegenBerechnen([
      { datum: "2026-10-27", konto: "Bank A", art: "Konto", stand: 1000 },
      { datum: "2026-10-27", konto: "Depot", art: "Investment", stand: 500 },
      { datum: "2026-11-27", konto: "Bank A", art: "Konto", stand: 1200 },
    ]);
    const nov = V.proMonat["2026-11"];
    rappen(nov.total, 1700);
    assert.equal(nov.uebernommen, 1);
    rappen(nov.veraenderung, 200, "nur Bank A hat sich verändert");
  });

  test("Unterschiedliche Stichtage (30. und 27.) landen im richtigen Monat", () => {
    const V = A.vermoegenBerechnen([
      { datum: "2026-10-30", konto: "Bank A", art: "Konto", stand: 1000 },
      { datum: "2026-11-27", konto: "Bank A", art: "Konto", stand: 1100 },
    ]);
    gleich(V.monate, ["2026-10", "2026-11"]);
    rappen(V.proMonat["2026-11"].veraenderung, 100);
  });
});

// =====================================================================
describe("Datenschutz beim Einlesen: IBAN und Kartennummern", () => {
  // Erfundene Nummern (keine echten Konten oder Karten)
  test("IBAN im Buchungstext: nur die letzten 4 Ziffern bleiben", () => {
    assert.equal(A.schwaerzen("Überweisung an CH00 0000 0000 0000 1234 5"), "Überweisung an ···2345");
    assert.equal(A.schwaerzen("Gutschrift von CH0000000000000009876"), "Gutschrift von ···9876");
    assert.equal(A.schwaerzen("CH00 0000 0000 0000 1234 5 MUSTER AG"), "···2345 MUSTER AG", "Firmenname bleibt");
  });

  test("Kartennummer im Buchungstext: nur die letzten 4 Ziffern bleiben", () => {
    assert.equal(A.schwaerzen("Karte 4000 0000 0000 0042 Einkauf"), "Karte ···0042 Einkauf");
    assert.equal(A.schwaerzen("Karte 4000-0000-0000-0042"), "Karte ···0042");
  });

  test("Beträge, Daten und kurze Nummern bleiben unverändert", () => {
    for (const t of ["Supermarkt 24.10.2026 CHF 1'234.50", "Rechnung Nr. 123456", "Kundennummer 98765432", "Gebühr 12.00"]) {
      assert.equal(A.schwaerzen(t), t);
    }
  });

  test("beim Einlesen eines Bank-Auszugs wird geschwärzt", () => {
    const r = A.buchungenAusTabelle([
      ["Booked At", "Text", "Credit/Debit Amount", "Balance", "IBAN"],
      ["2026-10-02", "Zahlung an CH00 0000 0000 0000 5555 1", -50, 950, "CH00 0000 0000 0000 7777 7"],
    ]);
    assert.equal(r.buchungen[0].beschreibung, "Zahlung an ···5551");
    assert.ok(!JSON.stringify(r).includes("0000 0000"), "keine vollständige IBAN gespeichert");
    assert.match(r.konto, /···7777$/);
  });
});

describe("Rechnungs-Topf: Spalte «Über …»", () => {
  const mappe = kopf => [{
    name: "Fixkosten",
    zeilen: [
      ["Posten", "Gruppe", "Rhythmus", "Betrag CHF", "Konto", kopf],
      ["Hausrat", "Versicherungen", "jährlich", 240, "Gem. Konto", "ja"],
      ["Handy", "Telefon", "monatlich", 30, "Privat", ""],
    ],
  }];
  for (const kopf of ["Über Topf", "Über Sparkonto", "Ueber Rechnungskonto"]) {
    test(`Spalte «${kopf}» wird erkannt`, () => {
      const f = A.ausArbeitsmappe(mappe(kopf)).fixkosten;
      assert.equal(f.find(x => x.posten === "Hausrat").ueberTopf, true);
      assert.equal(f.find(x => x.posten === "Handy").ueberTopf, false);
    });
  }
});

describe("Kennzahlen aus dem Sheet anzeigen", () => {
  const werte = [
    { label: "Sparquote privat (vom Lohn)", wert: 0.12 },
    { label: "Kreditkarte: Schulden", wert: 640 },
    { label: "Kreditkarte: Auslastung", wert: 0.128 },
    { label: "Topf A: Differenz", wert: -55.5 },
    { label: "Tage bis Monatsende", wert: 10 },
  ];
  const g = A.kennzahlenGruppieren(werte);
  test("«Gruppe: Wert» wird unter einem Titel zusammengefasst", () => {
    assert.deepEqual([...g.map(x => x.titel)], ["", "Kreditkarte", "Topf A"]);
    assert.deepEqual([...g[1].werte.map(w => w.label)], ["Schulden", "Auslastung"]);
  });
  test("Auslastung und Quote als Prozent, Tage als Anzahl, sonst CHF", () => {
    const art = l => g.flatMap(x => x.werte).find(w => w.label === l).art;
    assert.equal(art("Auslastung"), "prozent");
    assert.equal(art("Sparquote privat (vom Lohn)"), "prozent");
    assert.equal(art("Tage bis Monatsende"), "anzahl");
    assert.equal(art("Schulden"), "chf");
  });
});

// =====================================================================
describe("Weitere Auszüge: Konto wählen und keine Doppelten", () => {
  // Erfundene Konten «Bank ···1111» (Privat) und «Bank ···2222» (Gem. Konto)
  const export1 = (von, bis, buchungen) => ({ konto: "Bank ···1111", von, bis, buchungen });
  const b = (datum, text, betrag) => ({ datum, beschreibung: text, einnahme: betrag > 0 ? betrag : 0, ausgabe: betrag < 0 ? -betrag : 0 });

  test("Buchungen bekommen das gewählte Konto und merken sich das Bank-Konto", () => {
    const r = A.importErsetzen([], export1("2026-10-01", "2026-10-31", [b("2026-10-05", "Laden", -20)]), "Privat");
    assert.equal(r.buchungen[0].konto, "Privat");
    assert.equal(r.buchungen[0].kontoQuelle, "Bank ···1111");
  });

  test("ohne Wahl bleibt der Name aus der Datei", () => {
    const r = A.importErsetzen([], export1("2026-10-01", "2026-10-31", [b("2026-10-05", "Laden", -20)]), "");
    assert.equal(r.buchungen[0].konto, "Bank ···1111");
  });

  test("erneuter Import desselben Auszugs ersetzt statt verdoppelt", () => {
    const e = export1("2026-10-01", "2026-10-31", [b("2026-10-05", "Laden", -20), b("2026-10-25", "Lohn", 5000)]);
    let r = A.importErsetzen([], e, "Privat");
    r = A.importErsetzen(r.buchungen, e, "Privat");
    assert.equal(r.buchungen.length, 2);
    assert.equal(r.ersetzt, 2);
  });

  test("nur derselbe Zeitraum und dasselbe Konto wird ersetzt; Sheet-Buchungen bleiben", () => {
    const alt = [
      { ...b("2026-09-10", "September", -10), konto: "Privat", kontoQuelle: "Bank ···1111" },
      { ...b("2026-10-10", "anderes Konto", -10), konto: "Gem. Konto", kontoQuelle: "Bank ···2222" },
      { ...b("2026-10-10", "aus dem Sheet", -10), konto: "Privat", quelle: "sheet" },
      { ...b("2026-10-12", "älterer Import ohne kontoQuelle", -10), konto: "Bank ···1111" },
    ];
    const r = A.importErsetzen(alt, export1("2026-10-01", "2026-10-31", [b("2026-10-05", "neu", -5)]), "Privat");
    const texte = r.buchungen.map(x => x.beschreibung).sort();
    assert.deepEqual([...texte], ["September", "anderes Konto", "aus dem Sheet", "neu"]);
  });

  test("Übertrag zwischen den eigenen Konten ist eine Umbuchung", () => {
    const liste = [
      { ...b("2026-10-01", "Lohn Arbeitgeber", 5000), konto: "Privat", kontoQuelle: "Bank ···1111" },
      { ...b("2026-10-02", "Zahlung an ···2222 Haushalt", -1500), konto: "Privat", kontoQuelle: "Bank ···1111" },
      { ...b("2026-10-02", "Gutschrift von ···1111", 1500), konto: "Gem. Konto", kontoQuelle: "Bank ···2222" },
      { ...b("2026-10-03", "Supermarkt", -100), konto: "Gem. Konto", kontoQuelle: "Bank ···2222" },
      { ...b("2026-10-04", "Zahlung an ···9999 Vermieter", -1200), konto: "Gem. Konto", kontoQuelle: "Bank ···2222" },
    ];
    A.zuordnen(liste, "");
    assert.deepEqual(liste.map(x => x.eigenerUebertrag), [false, true, true, false, false]);
    const r = A.berechne(liste, ["Umbuchung"]);
    const m = r.proMonat["2026-10"];
    assert.equal(m.einnahmen, 5000, "nur der Lohn ist eine Einnahme");
    assert.equal(m.ausgaben, 1300, "Supermarkt + Vermieter, der Übertrag zählt nicht");
  });

  test("Standard-Regeln: Depot, Krypto, Kinderkonto, Aufladung und Kartenabrechnung sind Umbuchungen", () => {
    const liste = ["Einzahlung Depot", "Kauf Krypto App", "Kinderkonto Sparen", "Aufladung Prepaid", "Kartenabrechnung Oktober", "Dauerauftrag Rechnungskonto"]
      .map((t, i) => ({ ...b(`2026-10-0${i + 1}`, t, -100), konto: "Privat", kontoQuelle: "Bank ···1111" }));
    A.zuordnen(liste, A.STANDARD_REGELN);
    assert.deepEqual(liste.map(x => x.kategorie), Array(6).fill("Umbuchung"));
  });
});

// =====================================================================
describe("Raiffeisen-Import genauer (alle Texte und Beträge erfunden)", () => {
  const KOPF = ["IBAN", "Booked At", "Text", "Credit/Debit Amount", "Balance", "Valuta Date"];
  const IBAN = "CH00 0000 0000 0000 4444 4";
  const lies = zeilen => A.buchungenAusTabelle([KOPF, ...zeilen.map(z => [IBAN, ...z])]);

  test("1) Aufrundung: Ausgabe ohne Rundungsbetrag, Rundung ist Sparen", () => {
    const r = lies([["2026-11-10 00:00:00.0", "Laden Muster 08.11.2026, 12:15, Debitkarte inkl. Rundungsbetrag von CHF 0.35 zugunsten Sparkonto Muster", "-12.35", "987.65", "2026-11-10"]]);
    assert.equal(r.buchungen.length, 2);
    const [kauf, rund] = r.buchungen;
    assert.equal(kauf.ausgabe, 12);
    assert.equal(kauf.beschreibung, "Laden Muster 08.11.2026, 12:15, Debitkarte");
    assert.equal(kauf.datum, "2026-11-08", "Kaufdatum");
    assert.equal(rund.ausgabe, 0.35);
    assert.equal(rund.beschreibung, "Aufrundung zugunsten Sparkonto Muster");
    A.zuordnen(r.buchungen, A.STANDARD_REGELN);
    const m = A.berechne(r.buchungen, ["Umbuchung"]).proMonat["2026-11"];
    rappen(m.ausgaben, 12);
    rappen(m.sparen, 0.35);
  });

  test("1) ohne Rundungsbetrag bleibt die Buchung unverändert", () => {
    const r = lies([["2026-11-10 00:00:00.0", "Laden Muster", "-12.35", "987.65", "2026-11-10"]]);
    assert.equal(r.buchungen.length, 1);
    assert.equal(r.buchungen[0].ausgabe, 12.35);
  });

  test("2) Kaufdatum im Text gilt – auch über den Monatswechsel", () => {
    const r = lies([["2026-12-01 00:00:00.0", "Laden Muster 30.11.2026, 18:45, Debitkarte", "-40.00", "960.00", "2026-12-01"]]);
    assert.equal(r.buchungen[0].datum, "2026-11-30");
    assert.equal(r.buchungen[0].saldo, null, "Saldo gehört zum Buchungstag, nicht zum Kaufdatum");
  });

  test("2) ohne Kaufdatum (z.B. TWINT) gilt die Valuta", () => {
    const r = lies([["2026-12-02 00:00:00.0", "TWINT Zahlung an Muster", "-15.00", "945.00", "2026-11-30"]]);
    assert.equal(r.buchungen[0].datum, "2026-11-30");
  });

  test("2) ohne Kaufdatum und gleiche Valuta: Buchungsdatum und Saldo bleiben", () => {
    const r = lies([["2026-12-02 00:00:00.0", "Gutschrift Muster", "100.00", "1045.00", "2026-12-02"]]);
    assert.equal(r.buchungen[0].datum, "2026-12-02");
    assert.equal(r.buchungen[0].saldo, 1045);
  });

  test("4) Bancomat-Bezug: Standard ist Umbuchung «Bargeldreserve»", () => {
    const r = lies([["2026-11-05 00:00:00.0", "Bancomat Bargeldbezug Muster", "-200.00", "800.00", "2026-11-05"],
                    ["2026-11-06 00:00:00.0", "Laden Muster", "-50.00", "750.00", "2026-11-06"]]);
    A.zuordnen(r.buchungen, A.STANDARD_REGELN);
    assert.equal(r.buchungen[0].kategorie, "Bargeldreserve");
    rappen(A.berechne(r.buchungen, ["Umbuchung"]).proMonat["2026-11"].ausgaben, 50);
  });

  test("4) Einstellung «als Ausgabe»: Bancomat zählt als Ausgabe «Bargeld»", () => {
    const r = lies([["2026-11-05 00:00:00.0", "Bancomat Bargeldbezug Muster", "-200.00", "800.00", "2026-11-05"]]);
    A.zuordnen(r.buchungen, A.STANDARD_REGELN, { bargeldAlsAusgabe: true });
    assert.equal(r.buchungen[0].kategorie, "Bargeld");
    rappen(A.berechne(r.buchungen, ["Umbuchung"]).proMonat["2026-11"].ausgaben, 200);
  });

  test("5) Tab «Einnahmen»: Art Pikett, Andere und Rückerstattung werden erkannt", () => {
    const r = A.ausArbeitsmappe([
      { name: "Ausgaben", zeilen: [["Datum", "Was / Geschäft", "Kategorie", "Betrag CHF", "Konto"],
        ["03.11.2026", "Laden Muster", "Kleider", 200, "Privat"]] },
      { name: "Einnahmen", zeilen: [["Datum", "Was / Quelle", "Art", "Betrag CHF", "Konto"],
        ["25.11.2026", "Pikettdienst", "Pikett", 300, "Privat"],
        ["26.11.2026", "Verkauf Velo", "Andere", 50, "Privat"],
        ["27.11.2026", "Laden Muster Retoure", "Rückerstattung", 80, "Privat"]] },
    ]);
    assert.equal(r.anzahlEinnahmen, 3);
    const arten = r.buchungen.filter(b => b.einnahme).map(b => b.kategorieDatei);
    assert.deepEqual([...arten], ["Pikett", "Andere", "Rückerstattung"]);
    A.zuordnen(r.buchungen, "");
    const m = A.berechne(r.buchungen, ["Umbuchung"]).proMonat["2026-11"];
    rappen(m.einnahmen, 350, "Pikett + Andere sind Einnahmen");
    rappen(m.rueckerstattungen, 80);
    rappen(m.ausgaben, 120, "Rückerstattung verringert die Ausgaben");
  });
});

// =====================================================================
describe("Kreditkarten-CSV (Format mit TransactionId · CardId …, Werte erfunden)", () => {
  const KOPF = "TransactionId,CardId,Date,ValutaDate,Amount,Currency,OriginalAmount,OriginalCurrency,MerchantName,MerchantPlace,MerchantCountry,StateType,Details,Type,Exchange Rate";
  const ZEILEN = [
    "TRX2026010100000000001,000000ABCDEF0000,2026-01-03 12:15:00,2026-01-05 00:00:00,24.500,CHF,24.500,CHF,Beispiel Laden,Musterstadt,CHE,BOOKED,BEISPIEL LADEN MUSTERSTADT,merchant,1.000000",
    "TRX2026010100000000002,000000ABCDEF0000,2026-01-07 19:40:00,2026-01-08 00:00:00,9.450,CHF,9.990,EUR,example-shop.de,,,BOOKED,WWW.EXAMPLE-SHOP.DE,merchant,0.946000",
    "TRX2026010100000000003,,2026-01-10 08:00:00,2026-01-09 00:00:00,-300.000,CHF,-300.000,CHF,,,,BOOKED,Ihre Zahlung - Danke,merchant,1.000000",
    "TRX2026010100000000004,,2026-01-14 06:00:00,2026-01-13 00:00:00,12.300,CHF,12.300,CHF,,,,BOOKED,Sollzins,merchant,1.000000",
    "TRX2026010100000000005,000000ABCDEF0000,2026-01-02 10:00:00,2026-01-04 00:00:00,-5.000,CHF,-5.000,CHF,Beispiel Laden,Musterstadt,CHE,BOOKED,GUTSCHRIFT,merchant,1.000000",
  ];
  // wie der CSV-Leser der App: Komma getrennt, Leerzeile am Schluss
  const zeilen = [KOPF, ...ZEILEN, ""].map(z => z.split(","));
  const r = A.ausArbeitsmappe([{ name: "export", zeilen }], "karte.csv");

  test("wird erkannt, sortiert und ohne Leerzeile gelesen", () => {
    assert.equal(r.istKarte, true);
    assert.equal(r.konto, "Kreditkarte");
    assert.equal(r.buchungen.length, 5);
    assert.deepEqual([...r.buchungen.map(b => b.datum)], ["2026-01-02", "2026-01-03", "2026-01-07", "2026-01-10", "2026-01-14"]);
    assert.equal(r.von, "2026-01-02"); assert.equal(r.bis, "2026-01-14");
  });

  test("Betrag aus «Amount» (3 Nachkommastellen), Fremdwährung nur als Hinweis", () => {
    const eur = r.buchungen.find(b => b.datum === "2026-01-07");
    assert.equal(eur.ausgabe, 9.45);
    assert.equal(eur.beschreibung, "example-shop.de (EUR 9.99)");
    assert.equal(r.buchungen.find(b => b.datum === "2026-01-03").beschreibung, "Beispiel Laden, Musterstadt");
  });

  test("Zahlung an die Karte = Umbuchung, Sollzins = Gebühr, Gutschrift = Rückerstattung", () => {
    A.zuordnen(r.buchungen, A.STANDARD_REGELN);
    const nach = d => r.buchungen.find(b => b.datum === d);
    assert.equal(nach("2026-01-10").kategorie, "Umbuchung");
    assert.equal(nach("2026-01-14").kategorie, "Rechnungen & Gebühren");
    assert.equal(nach("2026-01-02").kategorie, "Rückerstattung");
    const m = A.berechne(r.buchungen, ["Umbuchung"]).proMonat["2026-01"];
    rappen(m.einnahmen, 0, "Zahlung an die Karte ist keine Einnahme");
    rappen(m.ausgaben, 24.5 + 9.45 + 12.3 - 5);
  });

  test("Karten- und Transaktionsnummer werden nie gespeichert", () => {
    const json = JSON.stringify(r);
    assert.ok(!json.includes("ABCDEF"), "keine CardId");
    assert.ok(!json.includes("TRX2026"), "keine TransactionId");
  });
});

describe("Blatt «Einnahmen» und «Ausgaben» mit den aktuellen Spalten", () => {
  test("Einnahmen (6 Spalten) und Ausgaben (7 Spalten) werden gezählt", () => {
    const r = A.ausArbeitsmappe([
      { name: "Ausgaben", zeilen: [["Datum", "Was / Geschäft", "Kategorie", "Betrag CHF", "Konto", "Zahlmittel", "Notiz"],
        ["03.11.2026", "Laden Muster", "Lebensmittel", 50, "Gem. Konto", "Andere", ""],
        ["04.11.2026", "Laden Beispiel", "Kleider", 30, "Privat", "", "ohne Zahlmittel"]] },
      { name: "Einnahmen", zeilen: [["Datum", "Was / Quelle", "Art", "Betrag CHF", "Konto", "Notiz"],
        ["25.11.2026", "Pikettdienst", "Pikett", 300, "Privat", ""],
        ["26.11.2026", "Muster", "Andere", 50, "Gem. Konto", "erfunden"]] },
    ]);
    assert.equal(r.anzahlAusgaben, 2);
    assert.equal(r.anzahlEinnahmen, 2);
    assert.equal(r.buchungen.find(b => b.beschreibung === "Muster").konto, "Gem. Konto");
  });
});

describe("Sammel-Dauerauftrag aufteilen (Text erfunden)", () => {
  const POS1 = "- Muster Immobilien AG, Beispielweg 1, 8000 Zürich, CH, Miete Januar";
  const POS2 = "- Max Muster, Testgasse 2, 8000 Zürich, CH, Für Rechnungen";
  const erwartet = [
    { empfaenger: "Muster Immobilien AG", mitteilung: "Miete Januar", betrag: 1200 },
    { empfaenger: "Max Muster", mitteilung: "Für Rechnungen", betrag: 300 },
  ];
  const gleichJSON = (ist, soll) => assert.deepEqual(JSON.parse(JSON.stringify(ist)), soll);

  test("Betrag auf der nächsten Zeile", () => {
    gleichJSON(A.dauerauftragAufteilen(`Dauerauftrag:\n${POS1}\n1'200.00\n${POS2}\n300.00`, -1500), erwartet);
  });
  test("Betrag direkt am Ende der Mitteilung (ohne Leerzeichen)", () => {
    gleichJSON(A.dauerauftragAufteilen(`Dauerauftrag: ${POS1}1'200.00 ${POS2}300.00`, 1500), erwartet);
  });
  test("keine Adresse im Ergebnis", () => {
    const json = JSON.stringify(A.dauerauftragAufteilen(`Dauerauftrag:\n${POS1}\n1'200.00\n${POS2}\n300.00`, 1500));
    assert.ok(!json.includes("Beispielweg") && !json.includes("8000"));
  });
  test("Summe passt nicht oder kein Sammel-Dauerauftrag -> nichts wird aufgeteilt", () => {
    assert.equal(A.dauerauftragAufteilen(`Dauerauftrag:\n${POS1}\n1'200.00\n${POS2}\n300.00`, 1600), null);
    assert.equal(A.dauerauftragAufteilen("Dauerauftrag: Muster AG Miete", 1200), null);
    assert.equal(A.dauerauftragAufteilen("Laden Muster", 20), null);
  });
});

// =====================================================================
describe("Schritt 3: Fixkosten in den Auszügen erkennen (erfunden)", () => {
  const fix = A.ausArbeitsmappe([{ name: "Fixkosten", zeilen: [
    ["Posten", "Gruppe", "Rhythmus", "Betrag CHF", "Konto", "Fällig"],
    ["Miete Wohnung", "Wohnen", "monatlich", 1500, "Gem. Konto", ""],
    ["Handy Abo", "Telefon", "monatlich", 30, "Privat", ""],
    ["Hausrat Versicherung", "Versicherungen", "jährlich", 240, "Gem. Konto", "Apr"],
    ["Zeitung", "Abos", "monatlich", 25, "Privat", ""],
  ] }]).fixkosten;
  const bank = (datum, text, betrag, konto = "Bank ···1111") =>
    ({ datum, beschreibung: text, einnahme: 0, ausgabe: betrag, konto: "Gem. Konto", kontoQuelle: konto, saldo: null });
  const auszug = () => [
    bank("2026-03-01", "Muster Immobilien Miete März", 1500),
    bank("2026-03-15", "Supermarkt", 100),
    bank("2026-04-01", "Muster Immobilien Miete April", 1550),
    bank("2026-04-10", "Hausrat Muster Versicherungs AG", 240),
    bank("2026-04-20", "Mietwagen Ferien", 90),          // «Miete»? nein: Betrag passt nicht
    bank("2026-05-28", "Supermarkt", 50),                 // Mai: Miete fehlt
  ];

  test("passende Buchungen werden erkannt, andere nicht", () => {
    const liste = auszug();
    const r = A.fixAbgleich(liste, fix);
    assert.deepEqual([...liste.map(b => b.fixPosten ? b.fixPosten.split("|")[0] : null)],
      ["Miete Wohnung", null, "Miete Wohnung", "Hausrat Versicherung", null, null]);
    assert.equal(r.treffer.length, 3);
  });

  test("abweichender Betrag gibt einen Hinweis alt vs. neu", () => {
    const r = A.fixAbgleich(auszug(), fix);
    assert.equal(r.aenderungen.length, 1);
    assert.equal(r.aenderungen[0].posten, "Miete Wohnung");
    assert.equal(r.aenderungen[0].erwartet, 1500);
    assert.equal(r.aenderungen[0].betrag, 1550);
    assert.equal(r.aenderungen[0].abweichung, 50);
  });

  test("fehlende Buchung im ganz abgedeckten Monat gibt einen Hinweis", () => {
    const r = A.fixAbgleich(auszug(), fix);
    assert.deepEqual([...r.fehlend.map(f => `${f.monat} ${f.posten}`)], ["2026-05 Miete Wohnung"]);
  });

  test("keine Hinweise für Posten, die nie über das Konto bezahlt wurden (z.B. Zeitung)", () => {
    const r = A.fixAbgleich(auszug(), fix);
    assert.ok(!r.fehlend.some(f => f.posten === "Zeitung" || f.posten === "Handy Abo"));
  });

  test("gekündigter Posten wird ab dem Kündigungsmonat nicht mehr erwartet", () => {
    const gek = fix.map(f => f.posten === "Miete Wohnung" ? { ...f, gekuendigtAb: "2026-05" } : f);
    assert.equal(A.fixAbgleich(auszug(), gek).fehlend.length, 0);
  });

  test("erkannte Fixkosten zählen nicht doppelt", () => {
    const liste = auszug().concat(A.fixBuchungen(fix, ["2026-03"], {}));
    A.zuordnen(liste, "");
    A.fixAbgleich(liste, fix);
    const m = A.berechne(liste, ["Umbuchung"]).proMonat["2026-03"];
    // Fixkosten März (pro Monat): 1500 + 30 + 20 + 25 = 1575; dazu nur der Supermarkt variabel
    rappen(m.ausgaben, 1575 + 100);
    rappen(m.fixGedeckt, 1500);
  });
});

// =====================================================================
describe("Schritt 4: eigene Händler-Regeln (alle Regeln erfunden)", () => {
  const LISTE = [
    "Stichwort;Art;Kategorie;Ausser wenn enthält;Betrag bis;Notiz",
    "Mustermarkt;Ausgabe;Lebensmittel;Mustermarkt Restaurant;;",
    "Tankstelle Beispiel;Ausgabe;Auswärts & Kaffee;;15.00;kleiner Betrag = Kaffee",
    "Tankstelle Beispiel;Ausgabe;Auto & Parkplatz;;;sonst Tanken",
    "Beispiel Streaming;Fixkosten;Streaming-Abo;;;",
    "Muster Sparplan;Umbuchung;;;;",
    "Musterfirma Shop;Nicht mitzählen;;;;geschäftlich",
  ].join("\n");
  const kontext = {
    kategorien: new Set(["lebensmittel", "auswärts & kaffee", "auto & parkplatz"]),
    fixPosten: new Set(["streaming-abo"]),
  };
  const v = A.haendlerRegelnLesen(LISTE, [], kontext);
  const regeln = A.haendlerRegelnUebernehmen([], v);
  const b = (text, betrag) => ({ datum: "2026-11-10", beschreibung: text, einnahme: 0, ausgabe: betrag, konto: "Privat", kontoQuelle: "Bank ···1111" });

  test("Vorschau: alle 6 Zeilen sind neu, Kopfzeile wird übersprungen", () => {
    assert.equal(v.neu.length, 6);
    assert.equal(v.ungueltig.length + v.doppelt.length + v.geaendert.length, 0);
  });

  test("Vorschau: geändert, doppelt und ungültig", () => {
    const neu = A.haendlerRegelnLesen([
      "Mustermarkt;Ausgabe;Lebensmittel;Mustermarkt Restaurant;;",      // doppelt (gibt es schon)
      "Muster Sparplan;Ausgabe;Lebensmittel;;;",                         // geändert (Art)
      "Laden X;Ausgabe;Gibt es nicht;;;",                                // unbekannte Kategorie
      "Laden Y;Irgendwas;;;;",                                           // unbekannte Art
      "Laden Z;Ausgabe;Lebensmittel;;abc;",                              // Betrag ungültig
      "Beispiel Abo;Fixkosten;Unbekannter Posten;;;",                    // Posten fehlt
      "Laden W;Ausgabe;Lebensmittel;;;", "Laden W;Ausgabe;Lebensmittel;;;", // doppelt in der Liste
    ].join("\n"), regeln, kontext);
    assert.equal(neu.doppelt.length, 2);
    assert.equal(neu.geaendert.length, 1);
    assert.equal(neu.geaendert[0].vorher.art, "Umbuchung");
    assert.equal(neu.ungueltig.length, 4);
    assert.equal(neu.neu.length, 1);
    const nach = A.haendlerRegelnUebernehmen(regeln, neu);
    assert.equal(nach.length, 7, "ungültige werden nicht übernommen");
    assert.equal(nach.find(r => r.stichwort === "Muster Sparplan").art, "Ausgabe");
  });

  test("Anwendung: Ausser-Text, Betragsgrenze (engere gewinnt), Umbuchung, Nicht mitzählen", () => {
    const liste = [
      b("MUSTERMARKT Zentrum", 80),
      b("Mustermarkt Restaurant Mittag", 25),
      b("Tankstelle Beispiel 12", 4.5),
      b("Tankstelle Beispiel 12", 70),
      b("Muster Sparplan Oktober", 200),
      b("Musterfirma Shop Lieferung", 300),
    ];
    A.zuordnen(liste, A.STANDARD_REGELN, { haendlerRegeln: regeln });
    assert.deepEqual([...liste.map(x => x.kategorie)],
      ["Lebensmittel", "Restaurant", "Auswärts & Kaffee", "Auto & Parkplatz", "Umbuchung", "Nicht mitzählen"]);
    const m = A.berechne(liste, ["Umbuchung"]).proMonat["2026-11"];
    rappen(m.ausgaben, 80 + 25 + 4.5 + 70, "Sparplan und Geschäftliches zählen nicht");
  });

  test("eigene Regeln gehen den Standard-Regeln vor", () => {
    const eigen = A.haendlerRegelnUebernehmen([], A.haendlerRegelnLesen("restaurant;Ausgabe;Lebensmittel;;;", [], kontext));
    const liste = [b("Restaurant Muster", 30)];
    A.zuordnen(liste, A.STANDARD_REGELN, { haendlerRegeln: eigen });
    assert.equal(liste[0].kategorie, "Lebensmittel");
  });

  test("Art «Fixkosten» erkennt den Posten ohne Umbenennen", () => {
    const fix = A.ausArbeitsmappe([{ name: "Fixkosten", zeilen: [
      ["Posten", "Gruppe", "Rhythmus", "Betrag CHF", "Konto"], ["Streaming-Abo", "Abos", "monatlich", 20, "Privat"]] }]).fixkosten;
    const liste = [b("BEISPIEL STREAMING 123", 22)];
    A.zuordnen(liste, A.STANDARD_REGELN, { haendlerRegeln: regeln });
    const ab = A.fixAbgleich(liste, fix);
    assert.equal(ab.treffer.length, 1);
    assert.equal(ab.aenderungen[0].betrag, 22);
  });

  test("Export im selben Format, wieder einlesbar", () => {
    const text = A.haendlerRegelnExport(regeln);
    assert.equal(text.split("\n")[0], A.HR_KOPF);
    assert.ok(text.includes("Tankstelle Beispiel;Ausgabe;Auswärts & Kaffee;;15.00;kleiner Betrag = Kaffee"));
    const wieder = A.haendlerRegelnLesen(text, regeln, kontext);
    assert.equal(wieder.doppelt.length, 6);
    assert.equal(wieder.neu.length + wieder.geaendert.length + wieder.ungueltig.length, 0);
  });

  test("Aufrundung «zugunsten Mitglieder Sparkonto» wird abgezogen", () => {
    const r = A.buchungenAusTabelle([
      ["IBAN", "Booked At", "Text", "Credit/Debit Amount", "Balance", "Valuta Date"],
      ["CH00 0000 0000 0000 4444 4", "2026-11-10 00:00:00.0", "Laden Muster inkl. Rundungsbetrag von CHF 0.40 zugunsten Mitglieder Sparkonto", "-7.40", "992.60", "2026-11-10"],
    ]);
    assert.equal(r.buchungen[0].ausgabe, 7);
    assert.equal(r.buchungen[1].ausgabe, 0.4);
    assert.equal(r.buchungen[1].beschreibung, "Aufrundung zugunsten Mitglieder Sparkonto");
  });
});

describe("Schritt 5: Monatssumme für Claude (Buchungen erfunden)", () => {
  const b = (datum, text, ein, aus, konto, extra = {}) => ({
    datum, beschreibung: text, einnahme: ein, ausgabe: aus, konto, kontoQuelle: `Testbank ···${konto === "Privat" ? "1111" : "2222"}`,
    zahlungsmittel: "Karte", ...extra,
  });
  function daten() {
    const liste = [
      b("2026-11-02", "Lohn Musterfirma AG", 6000, 0, "Privat", { kategorieDatei: "Lohn" }),
      b("2026-11-05", "Mustermarkt Filiale Testdorf", 0, 120.4, "Privat", { kategorieDatei: "Lebensmittel" }),
      b("2026-11-06", "Beispiel-Laden IBAN CH93 0076 2011 6238 5295 7", 0, 80, "Gem. Konto", { kategorieDatei: "Haushalt" }),
      b("2026-11-08", "Gutschrift Retoure Beispiel-Laden", 30, 0, "Gem. Konto", { kategorieDatei: "Rückerstattung" }),
      b("2026-11-10", "Übertrag auf Sparkonto", 0, 500, "Privat", { kategorieDatei: "Sparen", transfer: true, sparen: true }),
      b("2026-11-12", "Übertrag an Gem. Konto ···2222", 0, 1000, "Privat", { kategorieDatei: "Umbuchung", transfer: true }),
      b("2026-11-12", "Übertrag von Privat ···1111", 1000, 0, "Gem. Konto", { kategorieDatei: "Umbuchung", transfer: true }),
      b("2026-11-01", "Miete", 0, 1800, "Gem. Konto", { kategorieDatei: "Wohnen", fix: true }),
    ].map((x, i) => ({ nr: i, kategorie: x.kategorieDatei, quelle: "bank", ...x }));
    return A.berechne(liste, ["Umbuchung"]);
  }

  test("Summen: Überblick, je Topf, je Kategorie, Einnahmen", () => {
    const d = daten();
    const pm = d.proMonat["2026-11"];
    rappen(pm.einnahmen, 6000);
    rappen(pm.ausgaben, 120.4 + 80 + 1800 - 30);
    const md = A.monatssumme(d, "2026-11", { erstellt: "10.12.2026" });
    assert.match(md, /^# Monatssumme November 2026/);
    assert.match(md, /\| Einnahmen \| 6'000\.00 \|/);
    assert.match(md, /\| Ausgaben total \| 1'970\.40 \|/);
    assert.match(md, /\| davon Fixkosten \| 1'800\.00 \|/);
    assert.match(md, /\| davon variabel \| 170\.40 \|/);
    assert.match(md, /\| Rückerstattungen .*\| 30\.00 \|/);
    assert.match(md, /\| Sparen .*\| 500\.00 \|/);
    assert.match(md, /\| Umbuchungen raus \| 1'000\.00 \|/);
    assert.match(md, /\| Umbuchungen rein \| 1'000\.00 \|/);
    // Je Topf: Gem. Konto = Miete fix 1800, variabel 80 − 30 Rückerstattung
    assert.match(md, /\| Gem\. Konto \| 0\.00 \| 1'800\.00 \| 50\.00 \| 1'850\.00 \|/);
    assert.match(md, /\| Privat \| 6'000\.00 \| 0\.00 \| 120\.40 \| 120\.40 \|/);
    assert.match(md, /\| Wohnen \| 1'800\.00 \| 1'800\.00 \| 0\.00 \|/);
    assert.match(md, /## Einnahmen je Art[\s\S]*\| Lohn \| 6'000\.00 \|/);
  });

  test("Datenschutz: keine Buchungstexte, Händler, IBAN oder Kontonummern", () => {
    const d = daten();
    // Kontoname mit Endung wie beim Import «Name aus der Datei»
    for (const x of d.proMonat["2026-11"].buchungen) if (x.konto === "Privat") x.konto = "Testbank ···1111";
    const md = A.monatssumme(A.berechne(d.proMonat["2026-11"].buchungen, ["Umbuchung"]), "2026-11");
    assert.doesNotMatch(md, /Mustermarkt|Musterfirma|Beispiel-Laden|Testdorf|Retoure|Übertrag/);
    assert.doesNotMatch(md, /CH\d{2}|\d{4} \d{4}|···|1111|2222/);
    assert.match(md, /\| Testbank \|/);
  });

  test("«Nicht mitzählen» und unbekannter Monat", () => {
    const d = daten();
    const liste = [...d.proMonat["2026-11"].buchungen,
      { nr: 99, datum: "2026-11-20", beschreibung: "Geschäft", einnahme: 0, ausgabe: 999, konto: "Privat", kategorie: "Nicht mitzählen", regelArt: "Nicht mitzählen", zahlungsmittel: "Karte" }];
    const md = A.monatssumme(A.berechne(liste, ["Umbuchung"]), "2026-11");
    assert.match(md, /\| Ausgaben total \| 1'970\.40 \|/);
    assert.doesNotMatch(md, /999/);
    assert.equal(A.monatssumme(d, "2030-01"), "");
  });
});

describe("Schritt 10a: tägliche Ausgaben von Hand (alles erfunden)", () => {
  const e = (id, datum, betrag, zahlungsmittel = "Karte", kategorie = "Lebensmittel") =>
    ({ id, datum, betrag, kategorie, zahlungsmittel, konto: "Privat", notiz: "" });
  const bank = (datum, ausgabe, text = "Kartenzahlung Mustermarkt") =>
    ({ datum, beschreibung: text, einnahme: 0, ausgabe, konto: "Privat", kategorieDatei: "", saldo: null });

  test("Einträge werden zu Buchungen (Quelle «hand»)", () => {
    const b = A.handBuchungen([e("a", "2026-12-03", 12.5), { id: "x", datum: "kaputt", betrag: 3 }, e("n", "2026-12-04", 0)]);
    assert.equal(b.length, 1);
    assert.equal(b[0].quelle, "hand");
    assert.equal(b[0].ausgabe, 12.5);
    assert.equal(b[0].kategorieDatei, "Lebensmittel");
    assert.equal(b[0].zahlungsmittelDatei, "Karte");
  });

  test("Kartenzahlung im Auszug (±3 Tage, gleicher Betrag) zählt nur einmal", () => {
    const hand = [e("a", "2026-12-03", 12.5), e("b", "2026-12-03", 40), e("c", "2026-12-10", 12.5)];
    const auszug = [bank("2026-12-05", 12.5), bank("2026-12-20", 40)];
    const d = A.handDoppelt(hand, auszug);
    gleichMenge([...d.keys()], ["a"]);          // b: Datum zu weit weg, c: Buchung schon benutzt
    assert.equal(d.get("a").datum, "2026-12-05");
  });

  test("Barzahlung: nur mit Sheet/Haushaltsbuch vergleichen, nie mit Bank", () => {
    const hand = [e("a", "2026-12-03", 20, "Bar")];
    assert.equal(A.handDoppelt(hand, [bank("2026-12-03", 20)]).size, 0);
    const sheet = { ...bank("2026-12-04", 20), quelle: "sheet" };
    assert.equal(A.handDoppelt(hand, [sheet]).size, 1);
  });

  test("ganzer Ablauf: Doppelte fallen weg, der Rest zählt als variable Ausgabe", () => {
    const hand = [e("a", "2026-12-03", 12.5), e("b", "2026-12-04", 8, "Bar", "Auswärts & Kaffee")];
    const auszug = [bank("2026-12-05", 12.5)];
    const d = A.handDoppelt(hand, auszug);
    const alle = auszug.concat(A.handBuchungen(hand, new Set(d.keys()))).map((x, i) => ({ nr: i, ...x }));
    A.zuordnen(alle, A.STANDARD_REGELN, {});
    const pm = A.berechne(alle, ["Umbuchung"]).proMonat["2026-12"];
    rappen(pm.ausgaben, 20.5);
    rappen(pm.variabelNachKategorie["Auswärts & Kaffee"], 8);
  });

  test("Leere Kategorie: Regeln ordnen anhand der Notiz zu", () => {
    const b = A.handBuchungen([{ ...e("a", "2026-12-03", 30, "Karte", ""), notiz: "Apotheke" }]);
    A.zuordnen(b, A.STANDARD_REGELN, {});
    assert.equal(b[0].kategorie, "Gesundheit");
  });
});

describe("Schritt 10a: Rangliste und Jahresvergleich (erfunden)", () => {
  // Jan–Apr: Lebensmittel 400 pro Monat, Freizeit 100; im April Freizeit 300
  function daten() {
    const liste = [];
    let nr = 0;
    for (const [m, freizeit] of [["01", 100], ["02", 100], ["03", 100], ["04", 300]]) {
      liste.push({ nr: nr++, datum: `2026-${m}-05`, beschreibung: "x", einnahme: 0, ausgabe: 400, konto: "Privat", kategorieDatei: "Lebensmittel", quelle: "hand" });
      liste.push({ nr: nr++, datum: `2026-${m}-06`, beschreibung: "x", einnahme: 0, ausgabe: freizeit, konto: "Privat", kategorieDatei: "Freizeit", quelle: "hand" });
      liste.push({ nr: nr++, datum: `2026-${m}-01`, beschreibung: "Miete", einnahme: 0, ausgabe: 1500, konto: "Privat", kategorieDatei: "Wohnen", fix: true });
    }
    A.zuordnen(liste, "", {});
    return A.berechne(liste, ["Umbuchung"]);
  }

  test("Rangliste: grösste Kategorie zuerst, Vergleich mit Vormonat und Schnitt", () => {
    const r = A.kategorieRangliste(daten(), "2026-04");
    assert.equal(r[0].kategorie, "Lebensmittel");
    assert.equal(r.length, 2, "Fixkosten (Miete) gehören nicht in die Rangliste");
    const f = r.find(x => x.kategorie === "Freizeit");
    rappen(f.schnitt, 100);
    rappen(f.vormonat, 100);
    rappen(f.ueber, 200);
    assert.equal(f.auffaellig, true);
    assert.equal(r[0].auffaellig, false);
  });

  test("Rangliste: ohne Vergleichsmonate kein Sparpotenzial", () => {
    const r = A.kategorieRangliste(daten(), "2026-01");
    assert.ok(r.every(x => x.schnitt === null && !x.auffaellig));
  });

  test("Jahresvergleich: Kategorie × Monat, leere Monate sind null", () => {
    const v = A.jahresVergleich(daten(), 2026);
    assert.equal(v.monate.length, 12);
    assert.equal(v.monateMitDaten, 4);
    const lm = v.zeilen.find(z => z.kategorie === "Lebensmittel");
    gleichListe(lm.werte.slice(0, 5), [400, 400, 400, 400, null]);
    rappen(lm.total, 1600);
    rappen(lm.schnitt, 400);
    rappen(v.total, 2200);
    assert.ok(!v.zeilen.some(z => z.kategorie === "Wohnen"));
    const alle = A.jahresVergleich(daten(), 2026, "alle");
    rappen(alle.zeilen.find(z => z.kategorie === "Wohnen").total, 6000);
  });
});

describe("Schritt 10b: Quittung und Screenshot auslesen (alle Texte erfunden)", () => {
  test("Geldsendung: Betrag, Datum, Twint – Name und IBAN-Rest werden nicht übernommen", () => {
    const r = A.belegLesen("14:14 il 56 GC?\n\nDetails\n\nCHF 37.50\n\ngesendet\n\n02.11.2026, 19:40\n\nGeldsendung an\nErika Beispiel\nKONTO\nKonto\nCHXXXXXXXXXXXXXXX1234");
    assert.equal(r.betrag, 37.5);
    assert.equal(r.datum, "2026-11-02");
    assert.equal(r.zeit, "19:40");
    assert.equal(r.zahlungsmittel, "Twint");
    assert.equal(r.geschaeft, "Twint-Geldsendung");
    assert.equal(r.einnahme, false);
    assert.doesNotMatch(JSON.stringify(r), /Erika|1234/);
  });

  test("Zahlung im Geschäft: «Total: –…», Datum mit 2-stelligem Jahr, Geschäftsname", () => {
    const r = A.belegLesen("14:23 „56€\n< Details\nBeispiel Schifffahrt AG\nDetails\n14.09.26, 16:25\nTransaktions-Nr.: a1b2c3d4-0000-4aaa\nOrder ID: 0f0f0f0f-1111-4bbb\nTotal: —87.40\nKonto\nCHXXXXXXXXXXXXXXX1234\n(cHF) Diesen Betrag aufteilen");
    assert.equal(r.betrag, 87.4);
    assert.equal(r.datum, "2026-09-14");
    assert.equal(r.geschaeft, "Beispiel Schifffahrt AG");
    assert.equal(r.zahlungsmittel, "Twint");
  });

  test("Geld erhalten wird als Einnahme markiert", () => {
    const r = A.belegLesen("CHF 50.00\nerhalten\n01.12.2026, 08:00");
    assert.equal(r.betrag, 50);
    assert.equal(r.einnahme, true);
  });

  test("Kassenzettel: Total statt Zwischensumme, Rückgeld oder MWST", () => {
    const r = A.belegLesen([
      "Bäckerei Muster", "Dorfstrasse 1, 9999 Testdorf", "MWST-Nr. CHE-123.456.789", "12.11.2026 08:14 Kasse 2",
      "Gipfeli 2x 3.60", "Ruchbrot 4.90", "Kaffee 4.50", "Zwischensumme 13.00", "TOTAL CHF 13.00",
      "Bar 20.00", "Rückgeld 7.00", "MWST 2.6% inkl. 0.33", "Vielen Dank!"].join("\n"));
    assert.equal(r.betrag, 13);
    assert.equal(r.datum, "2026-11-12");
    assert.equal(r.geschaeft, "Bäckerei Muster");
    assert.equal(r.zahlungsmittel, "Bar");
  });

  test("Tausender mit Apostroph, Komma als Dezimalzeichen, Karte", () => {
    assert.equal(A.belegLesen("Möbel Beispiel\nZu bezahlen CHF 1'249,00\nDebitkarte kontaktlos").betrag, 1249);
    assert.equal(A.belegLesen("Möbel Beispiel\nZu bezahlen CHF 1'249,00\nDebitkarte kontaktlos").zahlungsmittel, "Karte");
  });

  test("Ohne Total-Zeile: grösster CHF-Betrag", () => {
    const r = A.belegLesen("Kiosk Beispiel\nZeitung 4.20\nSchokolade 2.10\nCHF 6.30");
    assert.equal(r.betrag, 6.3);
  });

  test("Ungültige Daten (31.02.) werden übersprungen, Kartennummern nie übernommen", () => {
    const r = A.belegLesen("Laden Beispiel\nKarte 5555 4444 3333 2222\n31.02.2026\n05.03.2026\nTotal 9.00");
    assert.equal(r.datum, "2026-03-05");
    assert.doesNotMatch(JSON.stringify(r), /5555|2222/);
  });

  test("Kein Betrag im Text", () => {
    const r = A.belegLesen("Nur ein Foto ohne Zahlen");
    assert.equal(r.betrag, null);
    assert.equal(r.gefunden.betrag, false);
  });
});
