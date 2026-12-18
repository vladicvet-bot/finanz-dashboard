/*
 * Tests für js/sicherung.js (Sichern & Wiederherstellen)
 * Start: node --test   ·   Alle Daten sind ERFUNDEN.
 */
"use strict";
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "sicherung.js"), "utf8"), { window });
const S = window.Sicherung;
const gleich = (ist, soll, text) => assert.deepEqual(JSON.parse(JSON.stringify(ist)), soll, text);

// Erfundener Gerätespeicher
function speicher() {
  return {
    "finanzDashboard.einstellungen.v1": { minSparquote: 15, regeln: "beispiel-app => Umbuchung", umbuchungen: "Umbuchung, Nebenjob" },
    "finanzDashboard.fixZuordnung.v1": { "Handy|Telefon": { name: "Neuer Anbieter", betrag: 25, faellig: [3, 9], gekuendigtAb: "2027-01" } },
    "finanzDashboard.fixMarken.v1": { "Abo|Freizeit|Privat": "pruefen" },
    "finanzDashboard.vmArt.v1": { "Depot X": "Investment" },
    "finanzDashboard.vmVerlauf.v1": { zr: "ytd", ab: "2025-11" },
    "finanzDashboard.vermoegenLokal.v1": {
      eintraege: [{ datum: "2026-11-27", konto: "Bank A", art: "Konto", stand: 1000, eingezahlt: null, notiz: "", kopiert: true }],
      pikett: [{ datum: "2026-11-27", anzahl: 2, betrag: 150, aufKK: false }],
      konten: [{ konto: "Bank A", art: "Konto" }],
    },
    "finanzDashboard.kontoWahl.v1": { "Bank ···1111": "Privat" },
    "finanzDashboard.haendlerRegeln.v1": [{ stichwort: "Mustermarkt", art: "Ausgabe", kategorie: "Lebensmittel", ausser: "", betragBis: null, notiz: "" }],
    "finanzDashboard.ausgabenLokal.v1": [{ id: "h1", datum: "2026-12-03", betrag: 12.5, kategorie: "Lebensmittel", zahlungsmittel: "Bar", konto: "Privat", notiz: "erfunden" }],
    "finanzDashboard.daten.v1": { buchungen: [{ betrag: 1 }] },   // Excel-Daten: gehören NICHT in die Sicherung
  };
}
const lies = sp => k => (k in sp ? sp[k] : null);

describe("Sicherung erstellen", () => {
  test("enthält alle Anpassungen, aber keine Excel-Daten", () => {
    const sp = speicher();
    const s = S.erstellen(lies(sp), new Date("2026-12-07T10:00:00Z"));
    assert.equal(s.app, "finanz-dashboard");
    assert.equal(s.typ, "sicherung");
    assert.equal(s.version, 1);
    assert.equal(s.erstellt, "2026-12-07T10:00:00.000Z");
    gleich(Object.keys(s.inhalt).sort(), ["ausgabenLokal", "einstellungen", "fixMarken", "fixZuordnung", "haendlerRegeln", "kontoWahl", "vermoegenLokal", "vmArt", "vmVerlauf"]);
    assert.ok(!JSON.stringify(s).includes("\"buchungen\":"), "keine Buchungen aus dem Excel");
  });

  test("Dateiname mit Datum", () => {
    assert.equal(S.dateiname(new Date(2026, 11, 7)), "finanz-sicherung-2026-12-07.json");
  });

  test("Hin und zurück: Erstellen → Lesen ergibt dieselben Werte", () => {
    const sp = speicher();
    const s = S.lesen(JSON.stringify(S.erstellen(lies(sp))));
    gleich(s.inhalt.fixZuordnung, sp["finanzDashboard.fixZuordnung.v1"]);
    gleich(s.inhalt.vmVerlauf, sp["finanzDashboard.vmVerlauf.v1"]);
    assert.equal(s.inhalt.einstellungen.regeln, "beispiel-app => Umbuchung");
    assert.equal(s.inhalt.vermoegenLokal.eintraege[0].stand, 1000);
  });
});

describe("Sicherung prüfen", () => {
  const fehler = (text, muster) => assert.throws(() => S.lesen(text), e => e instanceof S.SicherungsFehler && muster.test(e.message));

  test("lehnt fremde oder kaputte Dateien ab", () => {
    fehler("kein json", /kein lesbares Format/);
    fehler(JSON.stringify({ hallo: 1 }), /keine Sicherung des Finanz-Dashboards/);
    fehler(JSON.stringify([1, 2]), /keine Sicherung/);
    fehler(JSON.stringify({ app: "finanz-dashboard", typ: "sicherung", version: 99, inhalt: {} }), /neueren Version/);
    fehler(JSON.stringify({ app: "finanz-dashboard", typ: "sicherung", version: 1, inhalt: {} }), /leer/);
  });

  test("übernimmt nur bekannte Teile und gültige Werte", () => {
    const s = S.pruefen({
      app: "finanz-dashboard", typ: "sicherung", version: 1, inhalt: {
        fremd: { boese: true },
        einstellungen: { minSparquote: "viel", grosseAusgabe: 800, unbekannt: "x" },
        fixZuordnung: { "A|B": { betrag: -5, faellig: [0, 3, 3, 13, 1.5, 12], gekuendigtAb: "bald", konto: "Privat", extra: 1 } },
        fixMarken: { a: "pruefen", b: "loeschen" },
        vmVerlauf: { zr: "99", ab: "irgendwann" },
        vermoegenLokal: {
          eintraege: [{ datum: "27.11.2026", konto: "X", stand: 1 }, { datum: "2026-11-27", konto: " Y ", stand: "1" },
                      { datum: "2026-11-27", konto: "Z", art: "Schulden", stand: -50 }],
          pikett: [{ datum: "2026-11-27", betrag: -80 }, { datum: "x", betrag: 1 }],
        },
      },
    });
    assert.equal(s.inhalt.fremd, undefined);
    gleich(s.inhalt.einstellungen, { grosseAusgabe: 800 });
    gleich(s.inhalt.fixZuordnung, { "A|B": { konto: "Privat", faellig: [3, 12] } });
    gleich(s.inhalt.fixMarken, { a: "pruefen" });
    gleich(s.inhalt.vmVerlauf, { zr: "alle", ab: "auto" });
    gleich(s.inhalt.vermoegenLokal.eintraege.map(e => e.konto), ["Z"]);
    gleich(s.inhalt.vermoegenLokal.pikett.map(p => p.betrag), [80]);
  });
});

describe("Wiederherstellen (zusammenführen)", () => {
  const sicherung = () => S.lesen(JSON.stringify(S.erstellen(lies(speicher()))));

  test("auf einem leeren Gerät wird alles übernommen", () => {
    const { werte, zusammenfassung } = S.zusammenfuehren({}, sicherung());
    assert.equal(werte.einstellungen.minSparquote, 15);
    assert.equal(werte.fixZuordnung["Handy|Telefon"].gekuendigtAb, "2027-01");
    assert.equal(werte.vermoegenLokal.eintraege.length, 1);
    assert.equal(zusammenfassung.vermoegen, 1);
    assert.equal(zusammenfassung.pikett, 1);
    assert.equal(zusammenfassung.fixkosten, 1);
  });

  test("Einstellungen und Posten: die Sicherung gewinnt, andere bleiben", () => {
    const alt = {
      einstellungen: { minSparquote: 5, grosseAusgabe: 300 },
      fixZuordnung: { "Handy|Telefon": { konto: "Gem. Konto" }, "Miete|Wohnen": { bereich: "Wohnen" } },
    };
    const { werte } = S.zusammenfuehren(alt, sicherung());
    assert.equal(werte.einstellungen.minSparquote, 15);
    assert.equal(werte.einstellungen.grosseAusgabe, 300, "nicht gesicherte Einstellung bleibt");
    assert.equal(werte.fixZuordnung["Handy|Telefon"].name, "Neuer Anbieter");
    assert.ok(werte.fixZuordnung["Miete|Wohnen"], "anderer Posten bleibt");
  });

  test("Vermögensstände werden ergänzt, nie überschrieben", () => {
    const alt = {
      vermoegenLokal: {
        eintraege: [{ datum: "2026-11-27", konto: "bank a", art: "Konto", stand: 999 },
                    { datum: "2026-12-27", konto: "Bank A", art: "Konto", stand: 1200 }],
        pikett: [{ datum: "2026-11-30", anzahl: 1, betrag: 75 }],
        konten: [],
      },
    };
    const { werte, zusammenfassung } = S.zusammenfuehren(alt, sicherung());
    gleich(werte.vermoegenLokal.eintraege.map(e => e.stand), [999, 1200], "gleicher Stichtag + Konto: Gerät behält seinen Wert");
    assert.equal(werte.vermoegenLokal.pikett.length, 1, "Pikett nur einmal pro Monat");
    assert.equal(zusammenfassung.uebersprungen, 2);
    assert.equal(werte.vermoegenLokal.konten.length, 1);
  });
});

describe("Einstellungen aus älteren Versionen", () => {
  test("alter Name für Kontostand und Einzahlung des Rechnungs-Topfs wird übernommen", () => {
    gleich(S.einstellungenAktualisieren({ minSparquote: 12, altSaldo: "2400", altEinzahlung: "300" }),
      { minSparquote: 12, topfSaldo: "2400", topfEinzahlung: "300" });
  });
  test("neuer Name gewinnt, wenn beide vorhanden sind", () => {
    gleich(S.einstellungenAktualisieren({ topfSaldo: "100", altSaldo: "2400" }), { topfSaldo: "100" });
  });
  test("ältere Sicherung wird mit neuem Namen wiederhergestellt", () => {
    const s = S.lesen(JSON.stringify({ app: "finanz-dashboard", typ: "sicherung", version: 1, inhalt: { einstellungen: { altSaldo: "500" } } }));
    gleich(s.inhalt.einstellungen, { topfSaldo: "500" });
  });
});

describe("Inhalt der Sicherung zählen", () => {
  test("zählt alle Anpassungen", () => {
    const s = S.pruefen(S.erstellen(lies(speicher())));
    const z = S.inhaltZaehlen(s.inhalt);
    gleich(z, { einstellungen: 3, fixkosten: 1, markierungen: 1, artKonten: 1, vermoegen: 1, pikett: 1, bankKonten: 1, haendlerRegeln: 1, ausgaben: 1, leer: false });
  });
  test("Sicherung nur mit Verlauf-Filter gilt als leer", () => {
    const s = S.lesen(JSON.stringify({ app: "finanz-dashboard", typ: "sicherung", version: 1, inhalt: { vmVerlauf: { zr: "alle", ab: "auto" }, vermoegenLokal: { eintraege: [], pikett: [] } } }));
    assert.equal(S.inhaltZaehlen(s.inhalt).leer, true);
  });
});

describe("Händler-Regeln in der Sicherung", () => {
  test("ungültige Regeln werden beim Wiederherstellen verworfen", () => {
    const s = S.lesen(JSON.stringify({ app: "finanz-dashboard", typ: "sicherung", version: 1, inhalt: { haendlerRegeln: [
      { stichwort: "Laden Muster", art: "Ausgabe", kategorie: "Lebensmittel", betragBis: 20 },
      { stichwort: "x", art: "Ausgabe" }, { stichwort: "Laden Y", art: "Unbekannt" }, "kaputt"] } }));
    gleich(s.inhalt.haendlerRegeln, [{ stichwort: "Laden Muster", art: "Ausgabe", kategorie: "Lebensmittel", ausser: "", betragBis: 20, notiz: "" }]);
  });
  test("gleiche Regel aus der Sicherung ersetzt die auf dem Gerät, andere bleiben", () => {
    const alt = { haendlerRegeln: [{ stichwort: "Laden A", art: "Ausgabe", kategorie: "Kleider", ausser: "", betragBis: null },
      { stichwort: "Laden B", art: "Umbuchung", kategorie: "", ausser: "", betragBis: null }] };
    const neu = S.pruefen({ app: "finanz-dashboard", typ: "sicherung", version: 1, inhalt: { haendlerRegeln: [
      { stichwort: "laden a", art: "Ausgabe", kategorie: "Lebensmittel", ausser: "", betragBis: null }] } });
    const { werte } = S.zusammenfuehren(alt, neu);
    gleich(werte.haendlerRegeln.map(r => r.kategorie), ["Lebensmittel", ""]);
  });
});

describe("Von Hand erfasste Ausgaben in der Sicherung (Schritt 10a, erfunden)", () => {
  test("ungültige Einträge werden aussortiert, Felder bereinigt", () => {
    const s = S.lesen(JSON.stringify({ app: "finanz-dashboard", typ: "sicherung", version: 1, inhalt: { ausgabenLokal: [
      { id: "a", datum: "2026-12-01", betrag: 9.999, kategorie: "Freizeit", zahlungsmittel: "Twint", konto: "Gem. Konto", notiz: "Kino" },
      { id: "b", datum: "01.12.2026", betrag: 5 },                       // Datum falsch
      { id: "c", datum: "2026-12-02", betrag: -3 },                      // Betrag negativ
      { id: "a", datum: "2026-12-02", betrag: 4 },                       // doppelte ID
      { id: "d", datum: "2026-12-02", betrag: 4, zahlungsmittel: "Krypto", konto: "Irgendwo" },
    ] } }));
    const l = s.inhalt.ausgabenLokal;
    gleich(l.map(e => e.id), ["a", "d"]);
    assert.equal(l[0].betrag, 10);
    assert.equal(l[1].zahlungsmittel, "Andere");
    assert.equal(l[1].konto, "Privat");
  });
  test("zusammenführen: neue kommen dazu, vorhandene bleiben", () => {
    const sich = S.lesen(JSON.stringify(S.erstellen(lies(speicher()))));
    const alt = { ausgabenLokal: [{ id: "h1", datum: "2026-12-03", betrag: 99 }, { id: "x", datum: "2026-12-04", betrag: 7 }] };
    const { werte, zusammenfassung } = S.zusammenfuehren(alt, sich);
    gleich(werte.ausgabenLokal.map(e => e.betrag), [99, 7]);
    assert.equal(zusammenfassung.uebersprungen, 1);
    const leer = S.zusammenfuehren({}, sich);
    assert.equal(leer.zusammenfassung.ausgaben, 1);
  });
});
