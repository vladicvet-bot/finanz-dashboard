/*
 * Rechenlogik des Dashboards.
 * Nimmt die Zeilen aus der Tabelle, erkennt die Spalten und
 * berechnet Monatswerte, Kategorien, Sparquote, Kontostand und Warnungen.
 * Alles läuft lokal im Browser.
 */
(function () {
  "use strict";

  // ---------- Spalten erkennen ----------

  // Mögliche Spaltennamen (klein, ohne Leer- und Sonderzeichen, ohne "(CHF)").
  // Funktioniert für das eigene Haushaltsbuch UND für Bank-Exporte.
  const SPALTEN = {
    datum: ["datum", "date", "buchungsdatum", "bookedat", "booked", "buchungstag"],
    kategorie: ["kategorie", "category", "rubrik"],
    beschreibung: ["beschreibung", "text", "buchungstext", "bezeichnung", "notiz", "description", "mitteilung"],
    einnahmen: ["einnahmen", "einnahme", "eingang", "gutschrift", "gutschriften"],
    ausgaben: ["ausgaben", "ausgabe", "ausgang", "belastung", "belastungen"],
    betrag: ["betrag", "creditdebitamount", "amount", "betragin"], // ein Betrag mit Vorzeichen (Bank)
    zahlungsmittel: ["zahlungsmittel", "zahlungsart"],
    saldo: ["saldo", "kontostand", "balance"],
    konto: ["iban", "kontonummer", "konto"],
    valuta: ["valutadate", "valuta", "valutadatum", "wertstellung", "valuedate"],
  };

  function normName(x) {
    return String(x ?? "").toLowerCase()
      .replace(/\(.*?\)/g, "").replace(/chf/g, "").replace(/[^a-zäöü]/g, "");
  }

  function findeKopfzeile(zeilen) {
    for (let i = 0; i < Math.min(zeilen.length, 15); i++) {
      const namen = (zeilen[i] || []).map(normName);
      const spalten = {};
      for (const [key, varianten] of Object.entries(SPALTEN)) {
        const idx = namen.findIndex(n => varianten.includes(n));
        if (idx >= 0) spalten[key] = idx;
      }
      const hatBetrag = ["ausgaben", "einnahmen", "betrag"].some(k => spalten[k] !== undefined);
      if (spalten.datum !== undefined && hatBetrag) return { zeile: i, spalten, namen };
    }
    return null;
  }

  // Welche Bank? (nur für einen verständlichen Kontonamen)
  function erkenneBank(namen) {
    if (namen.includes("bookedat") && namen.includes("creditdebitamount")) return "Raiffeisen";
    return "Konto";
  }

  // ---------- Werte umwandeln ----------

  function zuDatum(wert) {
    if (wert == null || wert === "") return null;
    if (typeof wert === "object" && wert.datum) return wert.datum;
    if (typeof wert === "number") {
      // Unformatierte Excel-Datumszahl (z.B. 46000)
      if (wert > 20000 && wert < 80000) {
        return new Date(Math.round((wert - 25569) * 86400000)).toISOString().slice(0, 10);
      }
      return null;
    }
    const s = String(wert).trim();
    let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/); // 24.11.26 oder 24.11.2026
    if (m) {
      let j = +m[3];
      if (j < 100) j += 2000;
      return pruefe(j, +m[2], +m[1]);
    }
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); // 2026-11-24 (auch "2026-11-24 00:00:00.0")
    if (m) return pruefe(+m[1], +m[2], +m[3]);
    return null;
  }

  function pruefe(j, mo, t) {
    if (mo < 1 || mo > 12 || t < 1 || t > 31) return null;
    return `${j}-${String(mo).padStart(2, "0")}-${String(t).padStart(2, "0")}`;
  }

  function zuBetrag(wert) {
    if (wert == null || wert === "") return null;
    if (typeof wert === "number") return isFinite(wert) ? wert : null;
    let s = String(wert).replace(/chf|fr\.?|\s|'|’|`/gi, "").replace(/−/g, "-");
    if (s === "" || s === "-") return null;
    // "1234,50" -> "1234.50"; "1.234,50" -> "1234.50"
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
    const n = Number(s);
    return isFinite(n) ? n : null;
  }

  function text(wert) {
    if (wert == null) return "";
    if (typeof wert === "object" && wert.datum) return wert.datum;
    return schwaerzen(String(wert).trim().replace(/\s+/g, " "));
  }

  // Datenschutz: IBANs und Kartennummern in Texten aus Auszügen nie vollständig
  // speichern – nur die letzten 4 Ziffern bleiben («···1234»).
  const MUSTER_IBAN = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?\d{1,4})?\b/g;
  const MUSTER_KARTE = /\b\d(?:[ -]?\d){12,18}\b/g;
  function schwaerzen(t) {
    const letzte4 = m => "···" + m.replace(/[^0-9A-Z]/g, "").slice(-4);
    return String(t ?? "")
      .replace(MUSTER_IBAN, m => (m.replace(/\D/g, "").length >= 10 ? letzte4(m) : m))
      .replace(MUSTER_KARTE, letzte4);
  }

  // IBAN nie vollständig speichern: nur die letzten 4 Ziffern
  function kontoName(bank, iban) {
    const ziffern = String(iban || "").replace(/\s/g, "");
    return ziffern.length >= 4 ? `${bank} ···${ziffern.slice(-4)}` : bank;
  }

  // ---------- Buchungen aus Tabelle ----------

  function buchungenAusTabelle(zeilen, dateiname = "") {
    const kopf = findeKopfzeile(zeilen);
    if (!kopf) throw new Error("KEINE_SPALTEN");
    const s = kopf.spalten;
    const istBank = s.betrag !== undefined && s.einnahmen === undefined && s.ausgaben === undefined;
    const bank = istBank ? erkenneBank(kopf.namen) : null;
    let buchungen = [];
    let uebersprungen = 0;
    let iban = "";

    for (let i = kopf.zeile + 1; i < zeilen.length; i++) {
      const z = zeilen[i] || [];
      if (z.every(v => v == null || v === "")) continue; // leere Zeile
      const datum = zuDatum(z[s.datum]);
      let ein, aus;
      if (istBank) {
        const b = zuBetrag(z[s.betrag]);
        ein = b > 0 ? b : 0;
        aus = b < 0 ? -b : 0;
      } else {
        ein = Math.abs((s.einnahmen !== undefined ? zuBetrag(z[s.einnahmen]) : 0) || 0);
        aus = Math.abs((s.ausgaben !== undefined ? zuBetrag(z[s.ausgaben]) : 0) || 0);
      }
      if (!datum || (!ein && !aus)) { uebersprungen++; continue; }
      if (s.konto !== undefined && !iban) iban = text(z[s.konto]);
      buchungen.push({
        datum,
        kategorieDatei: s.kategorie !== undefined ? text(z[s.kategorie]) : "",
        zahlungsmittelDatei: s.zahlungsmittel !== undefined ? text(z[s.zahlungsmittel]) : "",
        beschreibung: text(z[s.beschreibung]),
        einnahme: ein,
        ausgabe: aus,
        saldo: s.saldo !== undefined ? zuBetrag(z[s.saldo]) : null,
        valuta: istBank && s.valuta !== undefined ? zuDatum(z[s.valuta]) : null,
      });
    }
    if (!buchungen.length) throw new Error("KEINE_BUCHUNGEN");

    // Banken liefern oft die neueste Buchung zuerst -> umdrehen,
    // damit der Saldo der letzten Buchung eines Tages stimmt.
    if (buchungen[0].datum > buchungen[buchungen.length - 1].datum) buchungen.reverse();
    if (istBank) buchungen = buchungen.flatMap(bankDetails);
    else buchungen.forEach(b => { delete b.valuta; });

    const konto = istBank ? kontoName(bank, iban) : "Haushaltsbuch";
    buchungen.forEach((b, i) => { b.konto = konto; b.nr = i; });
    const daten = buchungen.map(b => b.datum).sort();

    const wichtig = istBank ? ["saldo"] : ["kategorie", "zahlungsmittel", "saldo"];
    const fehlend = wichtig.filter(k => s[k] === undefined);
    return {
      buchungen, uebersprungen, fehlendeSpalten: fehlend,
      konto, istBank, von: daten[0], bis: daten[daten.length - 1],
    };
  }

  // ---------- Kreditkarten-CSV ----------
  /*
   * Erkannt an den Spalten TransactionId · CardId · Date · Amount · MerchantName · Details.
   * - Amount (CHF, belastet) ist massgebend; positiv = Belastung.
   * - CardId leer + negativer Betrag = Zahlung an die Karte -> Umbuchung.
   * - CardId leer + «Sollzins» = Ausgabe «Rechnungen & Gebühren».
   * - Negativer Betrag mit Karte = Gutschrift des Händlers -> Rückerstattung.
   * - Datum = Kaufdatum («Date»). Kein Saldo. CardId und TransactionId werden NIE gespeichert.
   */
  const KK_KONTO = "Kreditkarte";
  function kreditkarteAusTabelle(zeilen) {
    let kopfZeile = -1, sp = null;
    for (let i = 0; i < Math.min(zeilen.length, 10); i++) {
      const n = (zeilen[i] || []).map(normName);
      if (n.includes("transactionid") && n.includes("merchantname") && n.includes("amount") && n.includes("cardid")) {
        sp = {};
        for (const k of ["cardid", "date", "valutadate", "amount", "currency", "originalamount", "originalcurrency",
          "merchantname", "merchantplace", "details"]) sp[k] = n.indexOf(k);
        kopfZeile = i; break;
      }
    }
    if (!sp) return null;
    const feld = (z, k) => (sp[k] >= 0 ? z[sp[k]] : null);
    const buchungen = [];
    let uebersprungen = 0;
    for (let i = kopfZeile + 1; i < zeilen.length; i++) {
      const z = zeilen[i] || [];
      if (z.every(v => v == null || String(v).trim() === "")) continue;   // Leerzeile am Dateiende
      const datum = zuDatum(feld(z, "date")) || zuDatum(feld(z, "valutadate"));
      const betrag = zuBetrag(feld(z, "amount"));
      if (!datum || !betrag) { uebersprungen++; continue; }
      const ohneKarte = !String(feld(z, "cardid") ?? "").trim();
      const haendler = text(feld(z, "merchantname"));
      const ort = text(feld(z, "merchantplace"));
      const details = text(feld(z, "details"));
      let beschreibung = haendler ? (ort ? `${haendler}, ${ort}` : haendler) : details;
      const waehrung = text(feld(z, "originalcurrency")).toUpperCase();
      const original = zuBetrag(feld(z, "originalamount"));
      if (waehrung && waehrung !== "CHF" && original != null) beschreibung += ` (${waehrung} ${Math.abs(original).toFixed(2)})`;
      const b = {
        datum, kategorieDatei: "", zahlungsmittelDatei: "Kreditkarte", beschreibung,
        einnahme: betrag < 0 ? -betrag : 0, ausgabe: betrag > 0 ? betrag : 0, saldo: null,
      };
      if (ohneKarte && betrag < 0) { b.kategorieDatei = "Umbuchung"; b.transfer = true; b.beschreibung = details || "Zahlung an die Kreditkarte"; }
      else if (ohneKarte && /sollzins/i.test(details)) b.kategorieDatei = "Rechnungen & Gebühren";
      else if (betrag < 0) b.kategorieDatei = "Rückerstattung";
      buchungen.push(b);
    }
    if (!buchungen.length) throw new Error("KEINE_BUCHUNGEN");
    // Die Datei ist nicht sortiert (Zahlungen stehen am Schluss)
    buchungen.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
    buchungen.forEach((b, i) => { b.konto = KK_KONTO; b.nr = i; });
    return {
      buchungen, uebersprungen, fehlendeSpalten: [], konto: KK_KONTO, istBank: true, istKarte: true,
      von: buchungen[0].datum, bis: buchungen[buchungen.length - 1].datum,
    };
  }

  // ---------- Sammel-Dauerauftrag ----------
  /*
   * Text «Dauerauftrag:» mit Unterpositionen, je beginnend mit «- »:
   *   - Name, Adresse, PLZ Ort, Land, Mitteilung <Betrag>
   * Der Betrag steht auf der nächsten Zeile oder direkt am Ende der Mitteilung
   * (auch ohne Leerzeichen, z.B. «Für Rechnungen300.00»).
   * Ergebnis nur, wenn die Summe der Unterpositionen genau der Belastung entspricht;
   * sonst null (dann bleibt die Buchung unverändert – nichts wird geraten).
   * Gespeichert werden nur Name und Mitteilung, keine Adresse.
   * Hinweis: Noch nicht mit dem CSV-Import verbunden – das Format im CSV folgt.
   */
  function dauerauftragAufteilen(text, belastung) {
    const t = String(text || "");
    if (!/dauerauftrag\s*:/i.test(t)) return null;
    const teile = t.slice(t.search(/dauerauftrag\s*:/i)).split(/(?:^|\n|\s)-\s+(?=\S)/).slice(1);
    if (teile.length < 2) return null;
    const positionen = [];
    for (const roh of teile) {
      const zeile = roh.replace(/\s+/g, " ").trim();
      const m = zeile.match(/(\d{1,3}(?:['’]\d{3})+|\d+)\.(\d{2})$/);
      if (!m) return null;
      const betrag = zuBetrag(`${m[1]}.${m[2]}`);
      const ohneBetrag = zeile.slice(0, m.index).trim().replace(/,$/, "");
      const felder = ohneBetrag.split(",").map(x => x.trim()).filter(Boolean);
      positionen.push({ empfaenger: felder[0] || "", mitteilung: felder.length > 1 ? felder[felder.length - 1] : "", betrag });
    }
    const summe = Math.round(positionen.reduce((a, p) => a + p.betrag, 0) * 100);
    if (belastung != null && summe !== Math.round(Math.abs(belastung) * 100)) return null;
    return positionen;
  }

  // ---------- Details aus dem Text von Bank-Buchungen (Raiffeisen-Format) ----------

  // «… 30.11.2026, 18:45, Debitkarte …» -> Kaufdatum
  const MUSTER_KAUFDATUM = /\b(\d{2})\.(\d{2})\.(\d{4}),\s*\d{1,2}:\d{2},/;
  // «inkl. Rundungsbetrag von CHF 0.35 zugunsten Sparkonto»
  const MUSTER_RUNDUNG = /inkl\.?\s*Rundungsbetrag\s+von\s+CHF\s*([\d'’.,]+)\s+zugunsten\s+([^,;]+?)\s*(?:[,;]|$)/i;

  /*
   * Eine Bank-Buchung genauer auswerten:
   * - Datum: Kaufdatum aus dem Text, sonst Valuta, sonst Buchungsdatum.
   *   Wird das Datum verschoben, gilt der Saldo der Zeile nicht für dieses Datum (-> null).
   * - Aufrundung: Ausgabe = Betrag minus Rundungsbetrag; der Rundungsbetrag wird
   *   eine eigene Buchung «Sparen» (Umbuchung, keine Ausgabe).
   * Liefert eine Liste (1 oder 2 Buchungen).
   */
  function bankDetails(b) {
    const gebucht = b.datum;
    const kauf = String(b.beschreibung || "").match(MUSTER_KAUFDATUM);
    const kaufDatum = kauf ? `${kauf[3]}-${kauf[2]}-${kauf[1]}` : null;
    const tageVorher = kaufDatum ? (Date.parse(gebucht) - Date.parse(kaufDatum)) / 86400000 : -1;
    if (tageVorher >= 0 && tageVorher <= 60) {   // plausibel: Kauf vor der Buchung
      b.datum = kaufDatum; b.datumArt = "kauf";
    } else if (b.valuta) {
      b.datum = b.valuta; b.datumArt = "valuta";
    }
    if (b.datum !== gebucht) { b.gebucht = gebucht; b.saldo = null; }
    delete b.valuta;

    const r = b.ausgabe ? String(b.beschreibung || "").match(MUSTER_RUNDUNG) : null;
    const rundung = r ? zuBetrag(r[1]) : null;
    if (!rundung || rundung <= 0 || rundung >= b.ausgabe) return [b];
    b.ausgabe = Math.round((b.ausgabe - rundung) * 100) / 100;
    // Rundungs-Hinweis aus dem Text nehmen, sonst greift z.B. die Regel «sparkonto» beim Einkauf
    b.beschreibung = String(b.beschreibung).replace(MUSTER_RUNDUNG, " ").replace(/\s+/g, " ").trim();
    b.aufgerundet = rundung;
    return [b, {
      datum: b.datum, kategorieDatei: "Sparen", zahlungsmittelDatei: "Aufrundung",
      beschreibung: `Aufrundung zugunsten ${r[2].trim()}`, einnahme: 0, ausgabe: rundung, saldo: null,
      transfer: true, sparen: true, aufrundung: true,
    }];
  }

  // ---------- Kategorien und Zahlungsmittel zuordnen ----------

  // Standard-Regeln: "Stichwort, Stichwort => Kategorie". Die erste passende Zeile gewinnt.
  const STANDARD_REGELN = [
    "# Umbuchungen zuerst (zählen nicht als Einnahme/Ausgabe)",
    "übertrag, kontoübertrag, sparkonto, säule 3a, vorsorgekonto, kreditkarte, kartenabrechnung, gem. konto, gemeinsames konto, rechnungskonto, depot, krypto, kinderkonto, aufladung, top-up => Umbuchung",
    "lohn, gehalt, salär, salaire => Lohn",
    "miete, mietzins, nebenkosten => Wohnen",
    "css, helsana, swica, sanitas, concordia, visana, assura, groupe mutuel, kpt, atupri, sympany, krankenkasse => Krankenkasse",
    "mobiliar, axa, allianz, generali, helvetia, baloise, smile.direct => Versicherungen",
    "swisscom, sunrise, salt mobile, yallo, wingo, init7 => Telefon & Internet",
    "netflix, spotify, apple.com, disney, youtube => Abos",
    "steueramt, steuerverwaltung, gemeindesteuer, staatssteuer => Steuern",
    "supermarkt, coop, denner, aldi, lidl, volg, landi, bäckerei => Lebensmittel",
    "restaurant, mcdonald, burger king, starbucks, pizzeria, take away => Restaurant",
    "sbb, zvv, bls, postauto, mobility, tankstelle, shell, avia, socar, migrol, parking, parkhaus => Mobilität",
    "apotheke, amavita, sun store, zahnarzt, arzt, physio, spital => Gesundheit",
    "kino, pathé, fitness, ticketcorner, eventim => Freizeit",
    "zalando, h&m, zara, c&a, ochsner => Kleider",
    "ikea, jumbo, hornbach, bauhaus, digitec, galaxus, interdiscount, mediamarkt, amazon => Einkäufe",
    "bancomat, bargeldbezug, geldautomat => Bargeld",
  ].join("\n");

  function leseRegeln(textRegeln) {
    const regeln = [];
    for (const zeile of String(textRegeln || "").split(/\r?\n/)) {
      if (!zeile.trim() || zeile.trim().startsWith("#")) continue;
      const teile = zeile.split(/=>|->/);
      if (teile.length !== 2) continue;
      const kategorie = teile[1].trim();
      const woerter = teile[0].split(",").map(w => w.trim().toLowerCase()).filter(Boolean);
      if (kategorie && woerter.length) regeln.push({ woerter, kategorie });
    }
    return regeln;
  }

  // Kategorien, die in einem Regel-Text vorkommen (für die Prüfung beim Import)
  const regelZiele = text => leseRegeln(text).map(r => r.kategorie);

  function regelKategorie(beschreibung, regeln) {
    const t = beschreibung.toLowerCase();
    for (const r of regeln) if (r.woerter.some(w => t.includes(w))) return r.kategorie;
    return "";
  }

  // ---------- Eigene Händler-Regeln (Import per Einfügen) ----------
  /*
   * Format (Semikolon, eine Zeile pro Stichwort):
   *   Stichwort;Art;Kategorie;Ausser wenn enthält;Betrag bis;Notiz
   * Art: Ausgabe, Einnahme, Umbuchung, Fixkosten, Nicht mitzählen.
   * Die Regeln bleiben nur auf dem Gerät und gehen den Standard-Regeln vor.
   */
  const HR_KOPF = "Stichwort;Art;Kategorie;Ausser wenn enthält;Betrag bis;Notiz";
  const HR_ARTEN = { ausgabe: "Ausgabe", einnahme: "Einnahme", umbuchung: "Umbuchung", fixkosten: "Fixkosten",
    nichtmitzaehlen: "Nicht mitzählen", nichtmitzählen: "Nicht mitzählen" };
  const hrNorm = t => String(t ?? "").trim().toLowerCase();
  const hrSchluessel = r => `${hrNorm(r.stichwort)}|${hrNorm(r.ausser)}|${r.betragBis ?? ""}`;

  /*
   * Liest eingefügten Text und vergleicht mit den bestehenden Regeln.
   * kontext.kategorien: bekannte Kategorien der App (Set, klein geschrieben)
   * kontext.fixPosten: Namen der Fixkosten-Posten (Set, klein) – leer = nicht prüfbar
   * Ergebnis: { neu, geaendert, doppelt, ungueltig } (je Liste mit { zeile, regel, grund })
   */
  function haendlerRegelnLesen(text, bestehend = [], kontext = {}) {
    const kat = kontext.kategorien || new Set();
    const fix = kontext.fixPosten || new Set();
    const alt = new Map(bestehend.map(r => [hrSchluessel(r), r]));
    const gesehen = new Set();
    const r = { neu: [], geaendert: [], doppelt: [], ungueltig: [] };
    String(text || "").split(/\r?\n/).forEach((roh, i) => {
      const zeile = roh.trim();
      if (!zeile || zeile.startsWith("#")) return;
      const f = zeile.split(zeile.includes(";") ? ";" : "\t").map(x => x.trim());
      if (i === 0 && hrNorm(f[0]) === "stichwort") return;   // Kopfzeile
      const nr = i + 1;
      const kaputt = grund => r.ungueltig.push({ zeile: nr, text: zeile.slice(0, 120), grund });
      const stichwort = f[0] || "";
      const art = HR_ARTEN[hrNorm(f[1]).replace(/\s+/g, "")];
      const kategorie = f[2] || "";
      const ausser = f[3] || "";
      const bisText = f[4] || "";
      const betragBis = bisText ? zuBetrag(bisText) : null;
      if (stichwort.length < 2) return kaputt("Stichwort fehlt oder ist zu kurz");
      if (!art) return kaputt(`Unbekannte Art «${f[1] || ""}» (erlaubt: Ausgabe, Einnahme, Umbuchung, Fixkosten, Nicht mitzählen)`);
      if (bisText && !(betragBis > 0)) return kaputt(`«Betrag bis» ist keine gültige Zahl: «${bisText}»`);
      if (art === "Ausgabe" && !kategorie) return kaputt("Bei «Ausgabe» fehlt die Kategorie");
      if (art === "Ausgabe" && !kat.has(hrNorm(kategorie))) return kaputt(`Unbekannte Kategorie «${kategorie}»`);
      if (art === "Fixkosten" && !kategorie) return kaputt("Bei «Fixkosten» fehlt der Name des Postens");
      if (art === "Fixkosten" && fix.size && !fix.has(hrNorm(kategorie))) return kaputt(`Fixkosten-Posten «${kategorie}» nicht gefunden`);
      const regel = { stichwort, art, kategorie: ["Umbuchung", "Nicht mitzählen"].includes(art) ? "" : kategorie,
        ausser, betragBis, notiz: f[5] || "" };
      const k = hrSchluessel(regel);
      if (gesehen.has(k)) return r.doppelt.push({ zeile: nr, regel, grund: "kommt in der Liste mehrfach vor" });
      gesehen.add(k);
      const vorher = alt.get(k);
      if (!vorher) r.neu.push({ zeile: nr, regel });
      else if (vorher.art === regel.art && hrNorm(vorher.kategorie) === hrNorm(regel.kategorie) && vorher.notiz === regel.notiz) {
        r.doppelt.push({ zeile: nr, regel, grund: "gibt es schon" });
      } else r.geaendert.push({ zeile: nr, regel, vorher });
    });
    return r;
  }

  // Neue und geänderte Regeln übernehmen; die übrigen bleiben unverändert
  function haendlerRegelnUebernehmen(bestehend, vorschau) {
    const map = new Map(bestehend.map(r => [hrSchluessel(r), r]));
    for (const x of [...vorschau.neu, ...vorschau.geaendert]) map.set(hrSchluessel(x.regel), x.regel);
    return [...map.values()];
  }

  function haendlerRegelnExport(regeln) {
    const feld = t => String(t ?? "").replace(/[;\r\n]+/g, " ").trim();
    return [HR_KOPF, ...regeln.map(r => [r.stichwort, r.art, r.kategorie, r.ausser,
      r.betragBis != null ? Number(r.betragBis).toFixed(2) : "", r.notiz].map(feld).join(";"))].join("\n") + "\n";
  }

  // Reihenfolge: Liste wie eingegeben; beim gleichen Stichwort zuerst die mit Grenze (kleinste zuerst)
  function haendlerRegelnSortiert(regeln) {
    const erste = new Map();
    regeln.forEach((r, i) => { const k = hrNorm(r.stichwort); if (!erste.has(k)) erste.set(k, i); });
    return regeln.map((r, i) => ({ r, i })).sort((a, b) => {
      const ga = erste.get(hrNorm(a.r.stichwort)), gb = erste.get(hrNorm(b.r.stichwort));
      if (ga !== gb) return ga - gb;
      const la = a.r.betragBis ?? Infinity, lb = b.r.betragBis ?? Infinity;
      return la !== lb ? la - lb : a.i - b.i;
    }).map(x => x.r);
  }

  // Erste passende Regel für eine Buchung (oder null)
  function haendlerRegelFinden(b, regeln) {
    const t = hrNorm(b.beschreibung);
    const betrag = b.ausgabe || b.einnahme || 0;
    for (const r of regeln) {
      if (!t.includes(hrNorm(r.stichwort))) continue;
      if (r.ausser && t.includes(hrNorm(r.ausser))) continue;
      if (r.betragBis != null && betrag > r.betragBis) continue;
      return r;
    }
    return null;
  }

  const ZAHLUNGSMITTEL_REGELN = [
    [/twint/i, "TWINT"],
    [/bargeld|bancomat|geldautomat|\batm\b/i, "Bargeldbezug"],
    [/ebill|e-rechnung/i, "eBill"],
    [/\blsv\b|lastschrift|direct debit/i, "LSV"],
    [/dauerauftrag|standing order/i, "Dauerauftrag"],
    [/debit|maestro|v pay|karte|card|einkauf|kauf\/dienstleistung/i, "Debitkarte"],
    [/e-banking|überweisung|zahlung|auftrag|gutschrift|transfer/i, "Überweisung"],
  ];

  function erkenneZahlungsmittel(beschreibung) {
    for (const [muster, name] of ZAHLUNGSMITTEL_REGELN) if (muster.test(beschreibung)) return name;
    return "";
  }

  // Ältere gespeicherte Daten (vor dem Bank-Import) umwandeln
  function migriere(b) {
    if (b.kategorieDatei === undefined) {
      b.kategorieDatei = b.kategorie === "Ohne Kategorie" ? "" : (b.kategorie || "");
      b.zahlungsmittelDatei = b.zahlungsmittel === "Unbekannt" ? "" : (b.zahlungsmittel || "");
    }
    if (!b.konto) b.konto = "Haushaltsbuch";
  }

  // ---------- Import: Konto wählen, keine Doppelten ----------

  /*
   * Fügt die Buchungen eines Bank-Exports hinzu.
   * - kontoName: gewähltes Konto («Privat», «Gem. Konto») oder leer = Name aus der Datei
   * - Buchungen desselben Bank-Kontos im gleichen Zeitraum werden ersetzt (keine Doppelten).
   *   Das Bank-Konto merkt sich jede Buchung in «kontoQuelle» (z.B. «Raiffeisen ···1234»).
   */
  function importErsetzen(alle, e, kontoName) {
    const quelle = e.konto;
    const neu = e.buchungen.map(b => ({ ...b, kontoQuelle: quelle, konto: kontoName || quelle }));
    const rest = alle.filter(b => !(b.quelle !== "sheet" && (b.kontoQuelle || b.konto) === quelle
      && b.datum >= e.von && b.datum <= e.bis));
    return { buchungen: rest.concat(neu), ersetzt: alle.length - rest.length };
  }

  // Geld zwischen den eigenen geladenen Bank-Konten (im Text steht «···1234» eines
  // anderen eigenen Kontos) ist eine Umbuchung, keine Ausgabe oder Einnahme.
  function eigeneUebertraege(buchungen) {
    const endungen = new Map();   // «1234» -> Bank-Konto
    for (const b of buchungen) {
      const id = b.kontoQuelle || b.konto || "";
      const m = id.match(/···(\w{4})$/);
      if (m) endungen.set(m[1], id);
    }
    let anzahl = 0;
    for (const b of buchungen) {
      b.eigenerUebertrag = false;
      if (b.quelle === "sheet" || !endungen.size) continue;
      const eigen = b.kontoQuelle || b.konto;
      for (const m of String(b.beschreibung || "").matchAll(/···(\w{4})\b/g)) {
        const ziel = endungen.get(m[1]);
        if (ziel && ziel !== eigen) { b.eigenerUebertrag = true; anzahl++; break; }
      }
    }
    return anzahl;
  }

  // Bargeldbezug am Automaten (Bank-Export)
  const MUSTER_BARGELD = /bancomat|geldautomat|bargeldbezug|\batm\b/i;

  /*
   * Setzt b.kategorie und b.zahlungsmittel (aus Datei, sonst aus Regeln).
   * opt.bargeldAlsAusgabe: Bargeldbezüge zählen als Ausgabe «Bargeld».
   * Standard: Umbuchung «Bargeldreserve» (das Geld ist noch da, nur in bar).
   */
  function zuordnen(buchungen, regelText, opt = {}) {
    const regeln = leseRegeln(regelText);
    const eigene = haendlerRegelnSortiert(opt.haendlerRegeln || []);
    eigeneUebertraege(buchungen);
    for (const b of buchungen) {
      migriere(b);
      // Eigene Händler-Regeln (nur für Auszüge, gehen den Standard-Regeln vor)
      const hr = !b.kategorieDatei && !b.fix && b.quelle !== "sheet" ? haendlerRegelFinden(b, eigene) : null;
      b.regelArt = hr ? hr.art : "";
      b.fixRegel = hr && hr.art === "Fixkosten" ? hr.kategorie : "";
      if (hr) {
        b.bargeldUmbuchung = false;
        b.kategorie = hr.art === "Ausgabe" ? hr.kategorie
          : hr.art === "Einnahme" ? (hr.kategorie || "Sonstige Einnahmen")
          : hr.art === "Umbuchung" ? "Umbuchung"
          : hr.art === "Nicht mitzählen" ? "Nicht mitzählen"
          : "Fixkosten";   // der Posten selbst steht in b.fixRegel
        b.zahlungsmittel = b.zahlungsmittelDatei || erkenneZahlungsmittel(b.beschreibung) || (b.konto === "Haushaltsbuch" ? "Unbekannt" : b.konto);
        continue;
      }
      const bargeld = b.quelle !== "sheet" && !b.kategorieDatei && b.ausgabe > 0 && MUSTER_BARGELD.test(b.beschreibung || "");
      b.bargeldUmbuchung = bargeld && !opt.bargeldAlsAusgabe;
      b.kategorie = b.kategorieDatei || (bargeld ? (opt.bargeldAlsAusgabe ? "Bargeld" : "Bargeldreserve") : "")
        || regelKategorie(b.beschreibung, regeln)
        || (b.einnahme ? "Sonstige Einnahmen" : "Nicht zugeordnet");
      b.zahlungsmittel = b.zahlungsmittelDatei
        || (b.quelle === "sheet" ? "Karte unbekannt" : erkenneZahlungsmittel(b.beschreibung))
        || (b.konto === "Haushaltsbuch" ? "Unbekannt" : b.konto);
    }
  }

  // ---------- Monatswerte ----------

  const monatVon = d => d.slice(0, 7); // "2026-10"

  function naechsterMonat(m) {
    let [j, mo] = m.split("-").map(Number);
    mo++; if (mo > 12) { mo = 1; j++; }
    return `${j}-${String(mo).padStart(2, "0")}`;
  }

  function summiere(map, key, wert) {
    map[key] = (map[key] || 0) + wert;
  }

  // umbuchungen: Liste von Kategorienamen, die nur Geld verschieben
  // (z.B. aufs Sparkonto). Sie zählen nicht als Einnahme oder Ausgabe.
  function berechne(buchungen, umbuchungen = []) {
    const istUmbuchung = new Set(umbuchungen.map(k => k.trim().toLowerCase()).filter(Boolean));
    const sortiert = [...buchungen].sort((a, b) => a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : a.nr - b.nr);
    const erster = monatVon(sortiert[0].datum);
    const letzter = monatVon(sortiert[sortiert.length - 1].datum);

    // Lückenlose Monatsliste
    const monate = [];
    const proMonat = {};
    for (let m = erster; ; m = naechsterMonat(m)) {
      monate.push(m);
      proMonat[m] = {
        monat: m, einnahmen: 0, ausgaben: 0, nachKategorie: {}, einnahmenNachKategorie: {},
        nachZahlungsmittel: {}, buchungen: [], saldoEnde: null, umbuchungRaus: 0, umbuchungRein: 0,
        sparen: 0, fixAusgaben: 0, fixGedeckt: 0, nachKonto: {}, variabelNachKategorie: {}, variabelNachKonto: {}, rueckerstattungen: 0,
      };
      if (m === letzter || monate.length > 600) break;
    }

    for (const b of sortiert) {
      const pm = proMonat[monatVon(b.datum)];
      b.umbuchung = !!b.transfer || !!b.eigenerUebertrag || !!b.bargeldUmbuchung || b.regelArt === "Umbuchung"
        || istUmbuchung.has(b.kategorie.toLowerCase());
      if (b.regelArt === "Nicht mitzählen") { pm.buchungen.push(b); continue; }   // z.B. Geschäftliches: zählt gar nicht
      pm.buchungen.push(b);
      // In einem Auszug erkannte Fixkosten: zählen schon als Fixkosten, nicht nochmals variabel
      if (b.fixPosten && !b.umbuchung && b.ausgabe) { pm.fixGedeckt += b.ausgabe; continue; }
      if (b.umbuchung) {
        if (b.sparen) { pm.sparen += b.ausgabe; continue; }
        if (b.fix) continue; // feste Daueraufträge zwischen eigenen Konten: nicht extra melden
        pm.umbuchungRaus += b.ausgabe;
        pm.umbuchungRein += b.einnahme;
        continue;
      }
      // Rückerstattungen sind kein Einkommen: sie verringern die Ausgaben
      if (b.einnahme && /rückerstatt|rueckerstatt|erstattung|retoure/i.test(b.kategorie)) {
        pm.rueckerstattungen += b.einnahme;
        pm.ausgaben -= b.einnahme;
        (pm.nachKonto[b.konto] ||= { einnahmen: 0, fix: 0, variabel: 0 }).variabel -= b.einnahme;
        continue;
      }
      pm.einnahmen += b.einnahme;
      pm.ausgaben += b.ausgabe;
      const k = pm.nachKonto[b.konto] ||= { einnahmen: 0, fix: 0, variabel: 0 };
      k.einnahmen += b.einnahme;
      if (b.fix) k.fix += b.ausgabe; else k.variabel += b.ausgabe;
      if (b.ausgabe) {
        summiere(pm.nachKategorie, b.kategorie, b.ausgabe);
        if (b.fix) pm.fixAusgaben += b.ausgabe;
        else {
          summiere(pm.nachZahlungsmittel, b.zahlungsmittel, b.ausgabe);
          summiere(pm.variabelNachKategorie, b.kategorie, b.ausgabe);
          summiere(pm.variabelNachKonto, b.konto, b.ausgabe);
        }
      }
      if (b.einnahme) summiere(pm.einnahmenNachKategorie, b.kategorie, b.einnahme);
    }

    // Kontostand: pro Konto der letzte Saldo des Monats, dann alle Konten zusammenzählen.
    // Konten ohne Saldo-Spalte werden ab 0 selbst aufsummiert.
    // (Sheet-Buchungen und Fixkosten haben keinen Kontostand und werden hier übersprungen.)
    const konten = [...new Set(sortiert.map(b => b.konto))];
    const mitSaldo = new Set(konten.filter(k => sortiert.some(b => b.konto === k && b.saldo != null)));
    const stand = {};
    for (const m of monate) {
      const pm = proMonat[m];
      for (const b of pm.buchungen) {
        if (b.fix || b.quelle === "sheet") continue;
        if (mitSaldo.has(b.konto)) { if (b.saldo != null) stand[b.konto] = b.saldo; }
        else stand[b.konto] = (stand[b.konto] || 0) + b.einnahme - b.ausgabe;
      }
      const werte = Object.values(stand);
      pm.saldoEnde = werte.length ? werte.reduce((a, b) => a + b, 0) : null;
      pm.saldoProKonto = { ...stand };
      pm.gespart = pm.einnahmen - pm.ausgaben;
      pm.sparquote = pm.einnahmen > 0 ? pm.gespart / pm.einnahmen : null;
    }

    // Gleitender Durchschnitt der Sparquote über 3 Monate
    monate.forEach((m, i) => {
      const fenster = monate.slice(Math.max(0, i - 2), i + 1).map(x => proMonat[x]);
      const ein = fenster.reduce((s, x) => s + x.einnahmen, 0);
      const aus = fenster.reduce((s, x) => s + x.ausgaben, 0);
      proMonat[m].sparquote3M = ein > 0 ? (ein - aus) / ein : null;
    });

    return {
      monate, proMonat, konten,
      hatSaldo: konten.every(k => mitSaldo.has(k)),
      hatKontostand: Object.keys(stand).length > 0,
      hatFix: sortiert.some(b => b.fix),
    };
  }

  // Summen über mehrere Monate
  function zeitraum(daten, monate) {
    const r = { einnahmen: 0, ausgaben: 0, nachKategorie: {}, nachZahlungsmittel: {}, anzahlMonate: monate.length };
    for (const m of monate) {
      const pm = daten.proMonat[m];
      r.einnahmen += pm.einnahmen;
      r.ausgaben += pm.ausgaben;
      for (const [k, v] of Object.entries(pm.nachKategorie)) summiere(r.nachKategorie, k, v);
      for (const [k, v] of Object.entries(pm.nachZahlungsmittel)) summiere(r.nachZahlungsmittel, k, v);
    }
    return r;
  }

  // Durchschnitt einer Kategorie in den 3 Monaten vor "monat"
  function vormonate(daten, monat, anzahl = 3) {
    const i = daten.monate.indexOf(monat);
    return daten.monate.slice(Math.max(0, i - anzahl), i);
  }

  function durchschnittVorher(daten, monat, kategorie) {
    const vm = vormonate(daten, monat);
    if (!vm.length) return null;
    return vm.reduce((s, m) => s + (daten.proMonat[m].nachKategorie[kategorie] || 0), 0) / vm.length;
  }

  // ---------- Warnungen ----------

  function warnungen(daten, monat, einst, heute = new Date()) {
    const liste = [];
    const pm = daten.proMonat[monat];
    const fmt = window.Format;
    const vm = vormonate(daten, monat);

    const aktuellerMonat = heute.toISOString().slice(0, 7);
    if (monat === aktuellerMonat) {
      liste.push({ stufe: "info", titel: "Monat läuft noch",
        text: "Dieser Monat ist noch nicht vorbei. Vergleiche sind darum vorläufig." });
    }

    if (pm.einnahmen === 0 && pm.ausgaben > 0) {
      liste.push({ stufe: "kritisch", titel: "Keine Einnahmen",
        text: `In diesem Monat sind keine Einnahmen erfasst, aber ${fmt.chf(pm.ausgaben)} Ausgaben.` });
    } else if (pm.ausgaben > pm.einnahmen) {
      liste.push({ stufe: "kritisch", titel: "Mehr ausgegeben als eingenommen",
        text: `Die Ausgaben liegen ${fmt.chf(pm.ausgaben - pm.einnahmen)} über den Einnahmen.` });
    } else if (!einst.topfSicht && pm.sparquote != null && pm.sparquote * 100 < einst.minSparquote) {
      liste.push({ stufe: "warnung", titel: "Tiefe Sparquote",
        text: `Sparquote ${fmt.prozent(pm.sparquote)} – unter deinem Ziel von ${einst.minSparquote} %.` });
    }

    // Kategorien deutlich über dem Durchschnitt
    if (vm.length) {
      const ueber = [];
      for (const [kat, betrag] of Object.entries(pm.nachKategorie)) {
        const schnitt = durchschnittVorher(daten, monat, kat);
        const differenz = betrag - schnitt;
        if (differenz < 50) continue; // kleine Beträge ignorieren
        if (schnitt === 0) {
          ueber.push({ kat, betrag, differenz, text: `${fmt.chf(betrag)} – in den Vormonaten nichts` });
        } else if (betrag > schnitt * (1 + einst.kategorieProzent / 100)) {
          ueber.push({ kat, betrag, differenz,
            text: `${fmt.chf(betrag)} statt Ø ${fmt.chf(schnitt)} (+${Math.round((betrag / schnitt - 1) * 100)} %)` });
        }
      }
      ueber.sort((a, b) => b.differenz - a.differenz);
      for (const u of ueber) {
        liste.push({ stufe: "warnung", titel: `${u.kat} höher als üblich`, text: u.text });
      }
    }

    // Ungewöhnlich grosse Einzelausgaben (wiederkehrende wie Miete ausgenommen)
    const frueher = vm.flatMap(m => daten.proMonat[m].buchungen);
    for (const b of pm.buchungen) {
      if (b.umbuchung || b.fix || b.ausgabe < einst.grosseAusgabe) continue;
      const wiederkehrend = frueher.some(f => f.kategorie === b.kategorie && f.ausgabe >= b.ausgabe * 0.8);
      if (wiederkehrend) continue;
      liste.push({ stufe: "warnung", titel: "Grosse Einzelausgabe",
        text: `${fmt.chf(b.ausgabe)} · ${b.beschreibung || b.kategorie} (${fmt.datum(b.datum)})` });
    }

    // Budget pro Topf (Konto) überschritten (nur variable Ausgaben)
    const budgets = einst.budgetsKonto || {};
    for (const [topf, budget] of Object.entries(budgets)) {
      if (einst.topfSicht && einst.topf !== topf) continue;
      const ist = pm.variabelNachKonto[topf] || 0;
      if (ist > budget) {
        liste.push({ stufe: "warnung", titel: `Budget ${topf} überschritten`,
          text: `${fmt.chf(ist)} von ${fmt.chf(budget)} – ${fmt.chf(ist - budget)} zu viel.` });
      }
    }

    if (pm.umbuchungRaus || pm.umbuchungRein) {
      const teile = [];
      if (pm.umbuchungRaus) teile.push(`${fmt.chf(pm.umbuchungRaus)} raus`);
      if (pm.umbuchungRein) teile.push(`${fmt.chf(pm.umbuchungRein)} rein`);
      liste.push({ stufe: "info", titel: "Nicht mitgezählt",
        text: `Umbuchungen u.ä.: ${teile.join(", ")} – zählen nicht als Einnahmen oder Ausgaben.` });
    }

    if (!liste.some(w => w.stufe !== "info")) {
      liste.push({ stufe: "gut", titel: "Alles im grünen Bereich",
        text: "Keine auffälligen Veränderungen in diesem Monat." });
    }
    return liste;
  }

  // =====================================================================
  //  SHEET-FORMAT: Arbeitsmappe mit den Blättern «Ausgaben», «Einnahmen»
  //  und «Fixkosten» (z.B. aus Google Sheets als .xlsx heruntergeladen)
  // =====================================================================

  const SHEET_SPALTEN = {
    datum: ["datum", "date", "stichtag"],
    was: ["wasgeschäft", "wasquelle", "was", "geschäft", "quelle", "beschreibung", "text"],
    kategorie: ["kategorie", "art", "category"],
    betrag: ["betrag", "betragin", "amount"],
    konto: ["konto", "kontoanlage", "anlage"],
    zahlmittel: ["zahlmittel", "zahlungsmittel"],
    stand: ["stand", "kontostand", "wert"],
    eingezahlt: ["eingezahlt", "einbezahlt", "einzahlungen"],
    notiz: ["notiz", "bemerkung"],
    posten: ["posten", "bezeichnung", "name", "position"],
    gruppe: ["gruppe"],
    rhythmus: ["rhythmus", "intervall", "turnus", "häufigkeit", "zahlungsrhythmus"],
    promonat: ["promonat"],
    uebertopf: ["übertopf", "uebertopf", "überrechnungstopf"],   // und jede andere Spalte, die mit «Über» beginnt (siehe findeKopf)
    faellig: ["fällig", "faellig", "fälligkeit"],
    topf: ["topf"],
    budget: ["budget"],
  };

  function findeKopf(zeilen, pflicht, maxZeilen = 15) {
    for (let i = 0; i < Math.min(zeilen.length, maxZeilen); i++) {
      const namen = (zeilen[i] || []).map(normName);
      const s = {};
      for (const [key, varianten] of Object.entries(SHEET_SPALTEN)) {
        const idx = namen.findIndex(n => varianten.includes(n));
        if (idx >= 0) s[key] = idx;
      }
      // «Über …»-Spalte mit eigenem Kontonamen (z.B. «Über Sparkonto») = Rechnungs-Topf
      if (s.uebertopf === undefined) {
        const idx = namen.findIndex(n => /^(über|ueber)./.test(n));
        if (idx >= 0) s.uebertopf = idx;
      }
      if (pflicht.every(k => s[k] !== undefined)) return { zeile: i, s };
    }
    return null;
  }

  // Blatt nach Namen suchen: zuerst exakt, sonst enthält (z.B. «Fixkosten 2026»)
  const blattSuchen = (blaetter, name) => blaetter.find(b => normName(b.name) === name)
    || blaetter.find(b => normName(b.name).includes(name));

  // Buchungen aus «Ausgaben» oder «Einnahmen»
  function leseSheetBuchungen(blatt, richtung) {
    const kopf = blatt && findeKopf(blatt.zeilen, ["datum", "betrag"]);
    if (!kopf) return { buchungen: [], uebersprungen: 0 };
    const s = kopf.s;
    const buchungen = [];
    let uebersprungen = 0;
    for (let i = kopf.zeile + 1; i < blatt.zeilen.length; i++) {
      const z = blatt.zeilen[i] || [];
      if (z.every(v => v == null || v === "")) continue;
      const datum = zuDatum(z[s.datum]);
      const betrag = Math.abs(zuBetrag(z[s.betrag]) || 0);
      if (!datum || !betrag) { uebersprungen++; continue; }
      buchungen.push({
        datum,
        beschreibung: text(z[s.was]),
        notiz: s.notiz !== undefined ? text(z[s.notiz]) : "",
        kategorieDatei: s.kategorie !== undefined ? text(z[s.kategorie]) : "",
        zahlungsmittelDatei: s.zahlmittel !== undefined ? text(z[s.zahlmittel]) : "",
        konto: (s.konto !== undefined && text(z[s.konto])) || "Ohne Konto",
        einnahme: richtung === "ein" ? betrag : 0,
        ausgabe: richtung === "aus" ? betrag : 0,
        saldo: null,
        quelle: "sheet",
      });
    }
    return { buchungen, uebersprungen };
  }

  // Rhythmus -> Anzahl Zahlungen pro Jahr
  function proJahr(rhythmus) {
    const r = String(rhythmus || "").toLowerCase();
    if (/alle\s*3\s*jahr/.test(r)) return 1 / 3;
    if (/alle\s*2\s*jahr/.test(r)) return 1 / 2;
    if (/viertel|quartal|3\s*monat/.test(r)) return 4;
    if (/halb/.test(r)) return 2;
    if (/monat/.test(r)) return 12;
    if (/jähr|jaehr|jahr/.test(r)) return 1;
    if (/woche/.test(r)) return 52;
    return 12;
  }

  const MONATE_KURZ = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
  function leseFaellig(wert, haeufigkeit) {
    const t = String(wert ?? "").toLowerCase().replace(/mar(?!k)/g, "mär").replace(/märz/g, "mär");
    const monate = new Set();
    for (const teil of t.split(/[^a-zäöü0-9]+/)) {
      const i = MONATE_KURZ.findIndex(m => teil.startsWith(m));
      if (i >= 0) monate.add(i + 1);
      else if (/^\d{1,2}$/.test(teil) && +teil >= 1 && +teil <= 12) monate.add(+teil);
    }
    if (!monate.size && haeufigkeit >= 12) for (let m = 1; m <= 12; m++) monate.add(m);
    return [...monate].sort((a, b) => a - b);
  }

  function istJa(wert) {
    if (wert === true) return true;
    return /^(ja|j|x|yes|y|true|wahr|1|✓|✔)$/i.test(String(wert ?? "").trim());
  }

  // Art eines Fixkosten-Postens anhand der Gruppe
  function fixArt(gruppe) {
    const g = String(gruppe || "").toLowerCase();
    if (/^einnahme/.test(g)) return "einnahme";
    if (/sparen|invest/.test(g)) return "sparen";
    if (/überweisung|ueberweisung|umbuchung|übertrag/.test(g)) return "transfer";
    return "ausgabe";
  }

  function leseFixkosten(blatt) {
    const kopf = blatt && findeKopf(blatt.zeilen, ["posten", "betrag"]);
    if (!kopf) return [];
    const s = kopf.s;
    const liste = [];
    for (let i = kopf.zeile + 1; i < blatt.zeilen.length; i++) {
      const z = blatt.zeilen[i] || [];
      const posten = text(z[s.posten]);
      const betrag = Math.abs(zuBetrag(z[s.betrag]) || 0);
      if (!posten || !betrag) continue;
      const rhythmus = s.rhythmus !== undefined ? text(z[s.rhythmus]) : "monatlich";
      const haeufigkeit = proJahr(rhythmus);
      liste.push({
        posten,
        gruppe: (s.gruppe !== undefined && text(z[s.gruppe])) || "Fixkosten",
        rhythmus,
        haeufigkeit,
        betrag,
        // «Pro Monat» wird immer neu berechnet (Betrag ÷ Teiler), weil ein
        // Export statt Werten auch Formeln enthalten kann.
        proMonat: Math.round(betrag * haeufigkeit / 12 * 100) / 100,
        konto: (s.konto !== undefined && text(z[s.konto])) || "Ohne Konto",
        ueberTopf: s.uebertopf !== undefined ? istJa(z[s.uebertopf]) : false,
        faellig: leseFaellig(s.faellig !== undefined ? z[s.faellig] : "", haeufigkeit),
      });
    }
    markiereInterneEinzahlungen(liste);
    return liste;
  }

  /*
   * Eine Überweisung von Konto A (z.B. Privat) erscheint bei Konto B
   * (z.B. Gem. Konto) nochmals als «Einnahme». Gleicher Betrag + Rhythmus
   * -> diese Einnahme ist eine interne Einzahlung. Jede Überweisung wird
   * höchstens einer Einnahme zugeordnet.
   */
  function markiereInterneEinzahlungen(liste) {
    const frei = liste.filter(f => fixArt(f.gruppe) === "einnahme");
    for (const u of liste.filter(f => fixArt(f.gruppe) === "transfer")) {
      const i = frei.findIndex(e => e.konto !== u.konto && Math.abs(e.betrag - u.betrag) < 0.01 && e.haeufigkeit === u.haeufigkeit);
      if (i >= 0) { frei[i].interneEinzahlung = true; frei[i].vonKonto = u.konto; frei.splice(i, 1); }
    }
  }

  const enthaeltWort = (text, liste) => {
    const t = String(text || "").toLowerCase();
    return liste.some(w => w && t.includes(w));
  };
  const wortListe = text => String(text || "").split(",").map(w => w.trim().toLowerCase()).filter(Boolean);

  /*
   * Art eines Fixkosten-Postens unter Berücksichtigung der Einstellungen:
   * "einnahme" | "intern" | "ausgabe" | "sparen" | "ruecklage" | "transfer" | "ignorieren"
   */
  function fixArtGenau(f, opt = {}) {
    if (enthaeltWort(f.posten, wortListe(opt.ignorieren))) return "ignorieren";
    const art = fixArt(f.gruppe);
    if (art === "einnahme" && f.interneEinzahlung) return "intern";
    if (art === "sparen" && enthaeltWort(f.posten, wortListe(opt.ruecklagen))) return "ruecklage";
    return art;
  }

  // Budget pro Topf (= Konto) aus der Tabelle «Budget variabel» im Blatt Übersicht
  function leseBudgetsAusUebersicht(blatt) {
    const kopf = blatt && findeKopf(blatt.zeilen, ["topf", "budget"], 80);
    if (!kopf) return {};
    const budgets = {};
    for (let i = kopf.zeile + 1; i < blatt.zeilen.length; i++) {
      const z = blatt.zeilen[i] || [];
      const topf = text(z[kopf.s.topf]);
      if (!topf) break; // Ende der Tabelle
      if (/^(total|summe|gesamt)/i.test(topf)) continue;
      const b = zuBetrag(z[kopf.s.budget]);
      if (b) budgets[topf] = Math.abs(b);
    }
    return budgets;
  }

  // ---------- Hauptgruppen (Ebene 1) für Kategorien (Ebene 2) ----------

  const HAUPTGRUPPEN = [
    ["Kinder", /kind/],
    ["Wohnen", /wohn|miete|haushalt|nebenkosten|strom|energie|möbel/],
    ["Alltag", /lebensmittel|auswärts|restaurant|kaffee|kleid|coiffeur|alltag|drogerie|körperpflege/],
    ["Mobilität", /auto|mobil|parkplatz|öv|verkehr|velo|benzin|tank/],
    ["Gesundheit", /gesund|kranken|apotheke|arzt|zahn/],
    ["Freizeit", /freizeit|geschenk|ferien|verein|hobby|sport|reise|ausgang/],
    ["Abos & Telefon", /telefon|abo|internet|handy|streaming/],
    ["Steuern & Versicherungen", /steuer|versicher|gebühr|rechnung|bank/],
  ];
  const HAUPTGRUPPEN_NAMEN = HAUPTGRUPPEN.map(h => h[0]).concat("Andere");

  function hauptgruppe(kategorie) {
    const k = String(kategorie || "").toLowerCase();
    const treffer = HAUPTGRUPPEN.find(([, re]) => re.test(k));
    return treffer ? treffer[0] : "Andere";
  }

  // Bereich einer Buchung: eigene Zuordnung (falls gesetzt), sonst aus der Kategorie
  const bereichVon = b => b.bereich || hauptgruppe(b.kategorie);

  // Ausgaben eines Monats nach Bereich (Ebene 1), mit den Einzelkategorien darunter
  function nachHauptgruppe(pm) {
    const gruppen = {};
    for (const b of pm.buchungen) {
      if (!b.ausgabe || b.umbuchung) continue;
      const name = bereichVon(b);
      const g = gruppen[name] ||= { name, summe: 0, kat: {} };
      g.summe += b.ausgabe;
      const k = g.kat[b.kategorie] ||= { name: b.kategorie, betrag: 0, fix: true };
      k.betrag += b.ausgabe;
      if (!b.fix) k.fix = false;
    }
    return Object.values(gruppen).map(g => ({ name: g.name, summe: g.summe,
      kategorien: Object.values(g.kat).sort((a, b) => b.betrag - a.betrag) }))
      .sort((a, b) => b.summe - a.summe);
  }

  // ---------- Blatt «Vermögen»: Stände pro Konto/Anlage und Stichtag ----------

  const ARTEN = ["Konto", "Rücklage", "Vorsorge", "Investment", "Schulden", "Kinder", "Andere"];
  function normArt(a) {
    const t = String(a || "").toLowerCase();
    if (/kind/.test(t)) return "Kinder";
    if (/schuld|kredit|hypo/.test(t)) return "Schulden";
    if (/vorsorge|3a|säule|pensions/.test(t)) return "Vorsorge";
    if (/invest|depot|aktie|fonds|etf|krypto|crypto/.test(t)) return "Investment";
    if (/rücklage|ruecklage|reserve/.test(t)) return "Rücklage";
    if (/konto|bank|spar/.test(t)) return "Konto";
    return "Andere";
  }

  function leseVermoegen(blatt) {
    const kopf = blatt && findeKopf(blatt.zeilen, ["datum", "konto", "stand"]);
    if (!kopf) return [];
    const s = kopf.s;
    const liste = [];
    for (let i = kopf.zeile + 1; i < blatt.zeilen.length; i++) {
      const z = blatt.zeilen[i] || [];
      const datum = zuDatum(z[s.datum]);
      const konto = text(z[s.konto]);
      const stand = zuBetrag(z[s.stand]);
      if (!datum || !konto || stand == null) continue;
      const art = normArt(s.kategorie !== undefined ? z[s.kategorie] : "");
      const e = s.eingezahlt !== undefined ? zuBetrag(z[s.eingezahlt]) : null;
      liste.push({
        datum, konto, art,
        stand: art === "Schulden" ? -Math.abs(stand) : stand,
        eingezahlt: e != null && (art === "Vorsorge" || art === "Investment") ? Math.abs(e) : null,
        notiz: s.notiz !== undefined ? text(z[s.notiz]) : "",
      });
    }
    return liste;
  }

  /*
   * Pro Monat der letzte bekannte Stand jedes Kontos.
   * Fehlt ein Konto in einem Monat, wird für das TOTAL der letzte bekannte Stand
   * verwendet – gespeichert wird nichts, und die Anzeige markiert diese Konten
   * als «übernommen».
   * total = Summe aller Stände (Schulden negativ, inkl. Kinder)
   */
  function vermoegenBerechnen(eintraege) {
    eintraege = (eintraege || []).filter(e => e && e.datum && e.konto && e.stand != null && isFinite(e.stand));
    if (!eintraege.length) return { monate: [], proMonat: {} };
    const sortiert = [...eintraege].sort((a, b) => a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0);
    const erster = monatVon(sortiert[0].datum);
    const letzter = monatVon(sortiert[sortiert.length - 1].datum);
    const monate = [];
    for (let m = erster; monate.length < 600; m = naechsterMonat(m)) { monate.push(m); if (m === letzter) break; }
    const stand = new Map();
    const proMonat = {};
    let i = 0, vorher = null;
    for (const m of monate) {
      let datum = null;
      while (i < sortiert.length && monatVon(sortiert[i].datum) === m) {
        stand.set(sortiert[i].konto, sortiert[i]);
        datum = sortiert[i].datum;
        i++;
      }
      const konten = [...stand.values()].map(k => {
        const v = vorher && vorher.konten.find(x => x.konto === k.konto);
        return {
          ...k,
          uebernommen: monatVon(k.datum) !== m,
          veraenderung: v ? k.stand - v.stand : null,
          gewinn: (k.art === "Vorsorge" || k.art === "Investment") && k.eingezahlt ? k.stand - k.eingezahlt : null,
        };
      });
      const nachArt = {};
      for (const k of konten) nachArt[k.art] = (nachArt[k.art] || 0) + k.stand;
      const total = konten.reduce((s, k) => s + k.stand, 0);
      // Veränderung nur über Konten, die es auch im Vormonat gab (neue Konten verfälschen sonst)
      const vergleichbar = konten.filter(k => k.veraenderung != null);
      const neueKonten = vorher ? konten.filter(k => k.veraenderung == null) : [];
      proMonat[m] = vorher = {
        veraenderung: vergleichbar.length ? vergleichbar.reduce((s, k) => s + k.veraenderung, 0) : null,
        neueKonten: neueKonten.length,
        neuSumme: neueKonten.reduce((s, k) => s + k.stand, 0),
        monat: m, stichtag: datum, konten,
        total,
        netto: total,                         // (früherer Name, = total)
        kinder: nachArt.Kinder || 0,
        ohneKinder: total - (nachArt.Kinder || 0),
        nachArt,
        uebernommen: konten.filter(k => k.uebernommen).length,
      };
    }
    return { monate, proMonat };
  }

  // Schlüssel für «gleiche Erfassung»: Stichtag + Konto
  const vmSchluessel = e => `${e.datum}|${String(e.konto).trim().toLowerCase()}`;

  // Sheet- und lokale Erfassungen zusammenführen, ohne Doppelte (das Sheet hat Vorrang)
  function vermoegenZusammenfuehren(ausSheet, lokal) {
    const gesehen = new Set((ausSheet || []).map(vmSchluessel));
    return (ausSheet || []).concat((lokal || []).filter(e => !gesehen.has(vmSchluessel(e))));
  }

  // Eine Erfassung normalisieren (Regeln: Schulden negativ, «Eingezahlt» nur Vorsorge/Investment)
  function vermoegenEintrag(roh) {
    const art = normArt(roh.art);
    let stand = typeof roh.stand === "number" ? roh.stand : zuBetrag(roh.stand);
    if (stand == null || !isFinite(stand)) return null;
    if (art === "Schulden") stand = -Math.abs(stand);
    let eingezahlt = roh.eingezahlt === "" || roh.eingezahlt == null ? null
      : typeof roh.eingezahlt === "number" ? roh.eingezahlt : zuBetrag(roh.eingezahlt);
    if (!(art === "Vorsorge" || art === "Investment")) eingezahlt = null;
    return {
      datum: zuDatum(roh.datum) || roh.datum, konto: String(roh.konto || "").trim(), art,
      stand: Math.round(stand * 100) / 100,
      eingezahlt: eingezahlt != null && isFinite(eingezahlt) ? Math.abs(eingezahlt) : null,
      notiz: String(roh.notiz || "").trim(),
    };
  }

  // Eingefügte Tabelle (Tab, Semikolon) -> Einträge
  function vermoegenAusText(text) {
    const ergebnis = { eintraege: [], fehler: [] };
    String(text || "").split(/\r?\n/).forEach((zeile, n) => {
      if (!zeile.trim()) return;
      const t = zeile.includes("\t") ? zeile.split("\t") : zeile.split(";");
      const datum = zuDatum(t[0]);
      if (!datum) { if (n > 0 || !/stichtag|datum/i.test(zeile)) ergebnis.fehler.push(n + 1); return; }
      const e = vermoegenEintrag({ datum, konto: t[1], art: t[2], stand: t[3], eingezahlt: t[4], notiz: t.slice(5).join(" ").trim() });
      if (e && e.konto) ergebnis.eintraege.push(e); else ergebnis.fehler.push(n + 1);
    });
    return ergebnis;
  }

  /*
   * Liest eine Datei (alle Blätter). Erkennt das Sheet-Format; sonst wird
   * das erste Blatt mit erkennbaren Spalten als Haushaltsbuch/Bank-Export gelesen.
   */
  function ausArbeitsmappe(blaetter, dateiname = "") {
    // Blätter am Namen ODER an den Spalten erkennen
    const nachKopf = pflicht => blaetter.find(b => findeKopf(b.zeilen, pflicht));
    const ausgabenBlatt = blattSuchen(blaetter, "ausgaben");
    const vermoegenBlatt = blattSuchen(blaetter, "vermögen") || blattSuchen(blaetter, "vermoegen")
      || nachKopf(["datum", "konto", "stand"]);
    const fixkostenBlatt = blattSuchen(blaetter, "fixkosten") || nachKopf(["posten", "betrag", "rhythmus"]);
    if (ausgabenBlatt || vermoegenBlatt || fixkostenBlatt) {
      const vermoegen = leseVermoegen(vermoegenBlatt);
      const aus = leseSheetBuchungen(ausgabenBlatt, "aus");
      const ein = leseSheetBuchungen(blattSuchen(blaetter, "einnahmen"), "ein");
      const fixkosten = leseFixkosten(fixkostenBlatt);
      const uebersicht = blattSuchen(blaetter, "übersicht") || blattSuchen(blaetter, "uebersicht");
      const budgets = leseBudgetsAusUebersicht(uebersicht);
      const kennzahlen = leseKennzahlen(uebersicht);
      const buchungen = aus.buchungen.concat(ein.buchungen)
        .sort((a, b) => a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0);
      if (!buchungen.length && !fixkosten.length && !vermoegen.length) throw new Error("KEINE_BUCHUNGEN");
      buchungen.forEach((b, i) => { b.nr = i; });
      return {
        typ: "sheet", buchungen, fixkosten, budgets, kennzahlen, vermoegen,
        anzahlAusgaben: aus.buchungen.length, anzahlEinnahmen: ein.buchungen.length,
        uebersprungen: aus.uebersprungen + ein.uebersprungen,
        von: buchungen.length ? buchungen[0].datum : null,
        bis: buchungen.length ? buchungen[buchungen.length - 1].datum : null,
      };
    }
    for (const blatt of blaetter) {
      const karte = kreditkarteAusTabelle(blatt.zeilen);
      if (karte) return { typ: "tabelle", fixkosten: [], ...karte };
    }
    let letzterFehler = new Error("KEINE_SPALTEN");
    for (const blatt of blaetter) {
      try {
        return { typ: "tabelle", fixkosten: [], ...buchungenAusTabelle(blatt.zeilen, dateiname) };
      } catch (e) { letzterFehler = e; }
    }
    // Hilfe für die Fehlersuche: Blattnamen und Spaltenüberschriften (nur Texte, keine Werte)
    letzterFehler.details = blaetter.map(b => {
      const kopf = (b.zeilen.find(z => z && z.some(v => typeof v === "string" && v.trim())) || [])
        .filter(v => typeof v === "string" && v.trim()).slice(0, 9).map(v => v.trim().slice(0, 25));
      return `«${b.name}»: ${kopf.length ? kopf.join(" · ") : "(leer)"}`;
    }).join(" | ");
    throw letzterFehler;
  }

  /*
   * Fixkosten als (geglättete) Monatsbuchungen, damit sie in Monatssummen,
   * Sparquote und Kategorien mitzählen.
   *
   * Haushalts-Sicht (alle Konten): Überweisungen und interne Einzahlungen
   *   heben sich auf und zählen nicht; Sparen zählt als gespart;
   *   Rücklagen zählen weder als Ausgabe noch als gespart.
   * Topf-Sicht (ein Konto): wie im Sheet – alles, was das Konto verlässt,
   *   zählt unter «Fix & Sparen», auch Überweisungen und Rücklagen.
   */
  function fixBuchungen(fixkosten, monate, opt = {}) {
    const liste = [];
    for (const f of fixkosten) {
      const art = fixArtGenau(f, opt);
      if (art === "ignorieren") continue;
      if (!opt.topfSicht && (art === "intern" || art === "transfer" || art === "ruecklage")) continue;
      const istEinnahme = art === "einnahme" || art === "intern";
      for (const m of monate) {
        if (f.gekuendigtAb && m >= f.gekuendigtAb) continue;   // gekündigt: ab diesem Monat nicht mehr
        liste.push({
          datum: `${m}-01`,
          beschreibung: f.posten,
          kategorieDatei: istEinnahme ? "Feste Einnahmen" : f.gruppe,
          zahlungsmittelDatei: "Fixkosten",
          konto: f.konto,
          einnahme: istEinnahme ? f.proMonat : 0,
          ausgabe: istEinnahme ? 0 : f.proMonat,
          saldo: null,
          fix: true,
          bereich: f.bereich || "",
          transfer: !opt.topfSicht && art === "sparen",
          sparen: !opt.topfSicht && art === "sparen",
          nr: -1,
        });
      }
    }
    return liste;
  }

  // ---------- Fixkosten in den Auszügen erkennen ----------

  // Allgemeine Wörter, die allein keinen Posten erkennen lassen
  const FIX_STOPPWOERTER = new Set(["gebühr", "gebühren", "konto", "versicherung", "versicherungen", "monat", "monatlich",
    "jährlich", "rechnung", "rechnungen", "beitrag", "beiträge", "privat", "gemeinsam", "kosten", "zahlung", "dauerauftrag"]);
  function fixStichwoerter(f) {
    const namen = [f.posten, f.postenExcel].filter(Boolean).join(" ").toLowerCase();
    return [...new Set(namen.split(/[^a-z0-9äöüéèàç]+/).filter(w => w.length >= 4 && !FIX_STOPPWOERTER.has(w)))];
  }
  const wortStart = (text, w) => new RegExp(`(^|[^a-z0-9äöüéèàç])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(text);
  const monatsZahl = m => +m.slice(5, 7);
  const vormonat = m => { let [j, mo] = m.split("-").map(Number); mo--; if (mo < 1) { mo = 12; j--; } return `${j}-${String(mo).padStart(2, "0")}`; };

  /*
   * Gleicht Buchungen aus Auszügen mit den Fixkosten ab.
   * - Treffer: ein Stichwort aus dem Posten-Namen steht im Text, und der Betrag liegt
   *   zwischen der Hälfte und dem Doppelten des erwarteten Betrags (bei mehreren
   *   passenden Posten gewinnt der nächste Betrag). Die Buchung bekommt b.fixPosten
   *   und zählt nicht zusätzlich als variable Ausgabe – die Fixkosten zählen ja schon.
   * - aenderungen: Treffer mit anderem Betrag (alt vs. neu).
   * - fehlend: Monat, den der Auszug ganz abdeckt, in dem ein fälliger Posten fehlt –
   *   nur für Posten, die schon einmal über dieses Konto bezahlt wurden.
   * Gekündigte Posten werden ab dem Kündigungsmonat nicht mehr erwartet.
   */
  function fixAbgleich(buchungen, fixkosten, opt = {}) {
    const posten = (fixkosten || []).filter(f => fixArtGenau(f, opt) === "ausgabe" && f.betrag > 0)
      .map(f => ({ f, woerter: fixStichwoerter(f), schluessel: f.schluessel || `${f.posten}|${f.gruppe}` }))
      .filter(p => p.woerter.length);
    const aktiv = (f, m) => !(f.gekuendigtAb && m >= f.gekuendigtAb);
    const treffer = [];
    const auszug = {};   // Bank-Konto -> { von, bis }
    for (const b of buchungen) {
      b.fixPosten = null;
      if (b.quelle === "sheet" || b.fix) continue;
      const konto = b.kontoQuelle || b.konto;
      const z = auszug[konto] ||= { von: b.datum, bis: b.datum };
      if (b.datum < z.von) z.von = b.datum;
      if (b.datum > z.bis) z.bis = b.datum;
      if (!b.ausgabe || b.transfer || b.eigenerUebertrag || b.bargeldUmbuchung || ["Umbuchung", "Nicht mitzählen", "Einnahme", "Ausgabe"].includes(b.regelArt)) continue;
      const m = monatVon(b.datum);
      const text = String(b.beschreibung || "").toLowerCase();
      const perRegel = b.fixRegel ? posten.filter(p => aktiv(p.f, m)
        && [p.f.posten, p.f.postenExcel].some(n => n && n.toLowerCase() === b.fixRegel.toLowerCase())) : [];
      const passend = perRegel.length ? perRegel : posten.filter(p => aktiv(p.f, m) && p.woerter.some(w => wortStart(text, w))
        && b.ausgabe >= p.f.betrag / 2 && b.ausgabe <= p.f.betrag * 2);
      if (!passend.length) continue;
      const p = passend.sort((x, y) => Math.abs(x.f.betrag - b.ausgabe) - Math.abs(y.f.betrag - b.ausgabe))[0];
      b.fixPosten = p.schluessel;
      treffer.push({ datum: b.datum, monat: m, posten: p.f.posten, schluessel: p.schluessel, konto,
        betrag: b.ausgabe, erwartet: p.f.betrag, abweichung: Math.round((b.ausgabe - p.f.betrag) * 100) / 100 });
    }
    const aenderungen = treffer.filter(t => Math.abs(t.abweichung) >= 0.05);

    const fehlend = [];
    for (const p of posten) {
      const eigene = treffer.filter(t => t.schluessel === p.schluessel);
      const monateMitTreffer = new Set(eigene.map(t => t.monat));
      for (const konto of new Set(eigene.map(t => t.konto))) {
        const z = auszug[konto];
        for (let m = monatVon(z.von); m <= monatVon(z.bis); m = naechsterMonat(m)) {
          const ganz = z.von <= `${m}-03` && z.bis >= `${m}-27`;
          if (!ganz || !aktiv(p.f, m)) continue;
          const monatlich = (p.f.haeufigkeit || 12) >= 12;
          if (!monatlich && !(p.f.faellig || []).includes(monatsZahl(m))) continue;
          // jährliche/quartalsweise Rechnungen kommen manchmal einen Monat früher oder später
          const da = monatlich ? monateMitTreffer.has(m)
            : [vormonat(m), m, naechsterMonat(m)].some(x => monateMitTreffer.has(x));
          if (!da) fehlend.push({ monat: m, posten: p.f.posten, schluessel: p.schluessel, konto, erwartet: p.f.betrag });
        }
      }
    }
    return { treffer, aenderungen, fehlend };
  }

  // ---------- Tägliche Ausgaben von Hand (Schritt 10a) ----------
  /*
   * Ein Eintrag: { id, datum: "JJJJ-MM-TT", betrag (> 0), kategorie, zahlungsmittel, konto, notiz }
   * Gespeichert nur auf dem Gerät. Hier werden daraus normale Buchungen.
   */
  const ZAHLUNGSMITTEL_HAND = ["Bar", "Karte", "Twint", "Andere"];

  function handBuchungen(eintraege, doppelt = new Set()) {
    return (eintraege || [])
      .filter(e => e && e.betrag > 0 && /^\d{4}-\d{2}-\d{2}$/.test(e.datum) && !doppelt.has(e.id))
      .map((e, i) => ({
        datum: e.datum, beschreibung: e.notiz || e.kategorie || "Ausgabe", kategorieDatei: e.kategorie || "",   // leer = Regeln entscheiden
        zahlungsmittelDatei: e.zahlungsmittel || "", konto: e.konto || "Privat", einnahme: 0, ausgabe: e.betrag,
        saldo: null, quelle: "hand", handId: e.id, nr: 2e6 + i,
      }));
  }

  /*
   * Welche Einträge stehen schon in einem Auszug oder im Sheet? Gleicher Betrag, Datum ±3 Tage.
   * Bar-Einträge werden nur mit dem Sheet/Haushaltsbuch verglichen (die Bank sieht nur den Bancomat-Bezug).
   * Jede Buchung deckt höchstens einen Eintrag. Ergebnis: Map id → gefundene Buchung.
   */
  function handDoppelt(eintraege, buchungen) {
    const tag = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
    const kandidaten = (buchungen || []).filter(b => b.ausgabe > 0 && !b.fix && b.quelle !== "hand" && b.quelle !== "pikett");
    const benutzt = new Set();
    const treffer = new Map();
    const sortiert = [...(eintraege || [])].filter(e => e && e.betrag > 0).sort((a, b) => a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0);
    for (const e of sortiert) {
      const bar = e.zahlungsmittel === "Bar";
      let best = null, abstand = Infinity;
      for (const b of kandidaten) {
        if (benutzt.has(b)) continue;
        if (bar && !(b.quelle === "sheet" || b.konto === "Haushaltsbuch")) continue;
        if (Math.abs(b.ausgabe - e.betrag) >= 0.005) continue;
        const d = Math.abs(tag(b.datum) - tag(e.datum));
        if (d <= 3 && d < abstand) { best = b; abstand = d; }
      }
      if (best) { benutzt.add(best); treffer.set(e.id, best); }
    }
    return treffer;
  }

  /*
   * Rangliste der variablen Ausgaben im Monat: Wo geht das meiste Geld hin?
   * Vergleich mit dem Vormonat und dem Schnitt der bis zu 12 Monate davor (nur Monate mit Ausgaben).
   * «auffaellig» = mindestens 2 Vergleichsmonate und deutlich über dem eigenen Schnitt.
   */
  function kategorieRangliste(daten, monat) {
    const pm = daten && daten.proMonat[monat];
    if (!pm) return [];
    const i = daten.monate.indexOf(monat);
    const vorher = daten.monate.slice(Math.max(0, i - 12), i)
      .map(m => daten.proMonat[m]).filter(p => Object.keys(p.variabelNachKategorie).length);
    const vor = i > 0 ? daten.proMonat[daten.monate[i - 1]] : null;
    const total = Object.values(pm.variabelNachKategorie).reduce((a, v) => a + v, 0);
    return Object.entries(pm.variabelNachKategorie)
      .filter(([, v]) => v > 0)
      .map(([kategorie, betrag]) => {
        const schnitt = vorher.length ? vorher.reduce((a, p) => a + (p.variabelNachKategorie[kategorie] || 0), 0) / vorher.length : null;
        const ueber = schnitt == null ? 0 : betrag - schnitt;
        return {
          kategorie, betrag, anteil: total ? betrag / total : 0,
          vormonat: vor ? vor.variabelNachKategorie[kategorie] || 0 : null,
          schnitt, ueber, vergleichsMonate: vorher.length,
          auffaellig: vorher.length >= 2 && schnitt > 0 && ueber >= Math.max(30, schnitt * 0.2),
        };
      })
      .sort((a, b) => b.betrag - a.betrag);
  }

  /*
   * Jahresvergleich: Kategorie × Monat (Januar–Dezember) für ein Jahr.
   * art "variabel" (Standard) oder "alle" (inkl. Fixkosten). Monate ohne Daten sind null.
   */
  function jahresVergleich(daten, jahr, art = "variabel") {
    const monate = Array.from({ length: 12 }, (_, k) => `${jahr}-${String(k + 1).padStart(2, "0")}`);
    const quelle = m => {
      const p = daten && daten.proMonat[m];
      return p ? (art === "alle" ? p.nachKategorie : p.variabelNachKategorie) : null;
    };
    const mitDaten = monate.filter(m => { const q = quelle(m); return q && Object.keys(q).length; });
    const kategorien = new Set(mitDaten.flatMap(m => Object.keys(quelle(m))));
    const zeilen = [...kategorien].map(kategorie => {
      const werte = monate.map(m => (mitDaten.includes(m) ? quelle(m)[kategorie] || 0 : null));
      const total = werte.reduce((a, v) => a + (v || 0), 0);
      return { kategorie, werte, total, schnitt: mitDaten.length ? total / mitDaten.length : 0 };
    }).filter(z => z.total > 0).sort((a, b) => b.total - a.total);
    const totalProMonat = monate.map((m, k) => (mitDaten.includes(m) ? zeilen.reduce((a, z) => a + z.werte[k], 0) : null));
    const total = zeilen.reduce((a, z) => a + z.total, 0);
    return { jahr: String(jahr), monate, zeilen, totalProMonat, total, monateMitDaten: mitDaten.length,
      schnitt: mitDaten.length ? total / mitDaten.length : 0 };
  }

  // ---------- Quittung / Screenshot auslesen (Schritt 10b) ----------
  /*
   * Bekommt den erkannten Text (Tesseract oder kopiert per Live Text) und schlägt vor:
   * { betrag, datum, zeit, geschaeft, zahlungsmittel, einnahme, gefunden: {betrag, datum, geschaeft} }
   * Es wird nichts gespeichert. IBAN, Kartennummern, Transaktions- und Order-Nummern werden nie übernommen.
   */
  const MUSTER_BETRAG = /(?:^|[^\d.,'’])(-?)\s?(\d{1,3}(?:['’ ]\d{3})+|\d+)[.,](\d{2})(?!\d)/g;
  const BELEG_NICHT_GESCHAEFT = /\b(details?|chf|total|summe|betrag|konto|transaktion|order|datum|zeit|mwst|mwst-nr|uid|quittung|beleg|kasse|kassier|bon|rechnung|gesendet|bezahlt|erhalten|geldsendung|aufteilen|vielen dank|danke|willkommen|tel|www|http)\b|@/i;

  function belegBetraege(zeile) {
    const r = [];
    for (const m of zeile.matchAll(MUSTER_BETRAG)) {
      const wert = Number(`${m[2].replace(/['’ ]/g, "")}.${m[3]}`);
      if (wert > 0 && wert < 1e6) r.push({ wert, minus: m[1] === "-" });
    }
    return r;
  }

  function belegDatum(text) {
    const heute = new Date();
    for (const m of text.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b(?:,?\s*(\d{1,2}):(\d{2}))?/g)) {
      const t = +m[1], mo = +m[2];
      let j = +m[3];
      if (m[3].length === 2) j += 2000;
      if (t < 1 || t > 31 || mo < 1 || mo > 12 || j < 2000 || j > heute.getFullYear() + 1) continue;
      const d = new Date(Date.UTC(j, mo - 1, t));
      if (d.getUTCDate() !== t) continue;   // z.B. 31.02.
      return { datum: `${j}-${String(mo).padStart(2, "0")}-${String(t).padStart(2, "0")}`,
        zeit: m[4] ? `${m[4].padStart(2, "0")}:${m[5]}` : "" };
    }
    return null;
  }

  function belegLesen(roh) {
    const text = String(roh || "")
      .replace(/[—–−‒]/g, "-")                  // verschiedene Minus-/Gedankenstriche
      .replace(/\r/g, "");
    const zeilen = text.split("\n").map(z => z.trim()).filter(Boolean);
    const r = { betrag: null, datum: "", zeit: "", geschaeft: "", zahlungsmittel: "", einnahme: false,
      gefunden: { betrag: false, datum: false, geschaeft: false } };

    // 1) Betrag: Twint-Art «CHF 12.30 gesendet/bezahlt/erhalten»
    const tw = text.match(/CHF\s*(-?\s?\d{1,3}(?:['’ ]\d{3})*[.,]\d{2})\s*\n?\s*(gesendet|bezahlt|erhalten|empfangen)/i);
    if (tw) {
      r.betrag = belegBetraege(` ${tw[1]}`)[0]?.wert ?? null;
      r.einnahme = /erhalten|empfangen/i.test(tw[2]);
    }
    // 2) Zeile mit Total / Summe / zu bezahlen (Zwischensumme, Subtotal und MWST zählen nicht) – grösster Betrag
    if (r.betrag == null) {
      const kandidaten = zeilen
        .filter(z => /(?<![a-zäöü])(total|summe|zu bezahlen|zu zahlen|gesamtbetrag|endbetrag|betrag)(?![a-zäöü])/i.test(z)
          && !/zwischen|sub-?total|mwst|mehrwertsteuer|netto|rückgeld|retour|gegeben|%/i.test(z))
        .flatMap(belegBetraege);
      if (kandidaten.length) {
        const best = kandidaten.reduce((a, b) => (b.wert > a.wert ? b : a));
        r.betrag = best.wert;
      }
    }
    // 3) Sonst: grösster CHF-Betrag, dann grösster Betrag überhaupt (ohne Prozent-, Rückgeld- und MWST-Zeilen)
    if (r.betrag == null) {
      const brauchbar = zeilen.filter(z => !/%|mwst|rückgeld|retour|gegeben|uid|tel/i.test(z));
      const mitChf = brauchbar.filter(z => /chf|fr\./i.test(z)).flatMap(belegBetraege);
      const alle = (mitChf.length ? mitChf : brauchbar.flatMap(belegBetraege));
      if (alle.length) r.betrag = Math.max(...alle.map(x => x.wert));
    }
    r.gefunden.betrag = r.betrag != null;

    // Datum (TT.MM.JJJJ oder TT.MM.JJ, optional mit Uhrzeit)
    const d = belegDatum(text);
    if (d) { r.datum = d.datum; r.zeit = d.zeit; r.gefunden.datum = true; }

    // Geschäft: erste Zeile mit einem richtigen Wort, die keine Überschrift, Nummer oder Statuszeile ist
    if (!/geldsendung|gesendet/i.test(text) || /bezahlt/i.test(text)) {
      for (const z of zeilen) {
        const sauber = schwaerzen(z).replace(/^[<>|•·*#\s-]+/, "").replace(/\s{2,}/g, " ").trim();
        if (!/[A-Za-zÄÖÜäöüéèàç]{3,}/.test(sauber) || BELEG_NICHT_GESCHAEFT.test(sauber)) continue;
        if (/\d{2}[.:]\d{2}/.test(sauber) || /\d{4,}/.test(sauber) || /\bCH[\dX]{4,}/i.test(sauber)) continue;
        r.geschaeft = sauber.slice(0, 60);
        r.gefunden.geschaeft = true;
        break;
      }
    } else {
      r.geschaeft = "Twint-Geldsendung";     // Name der Person wird bewusst nicht übernommen
    }

    // Zahlungsmittel
    if (/twint|geldsendung|transaktions-?nr|order id/i.test(text)) r.zahlungsmittel = "Twint";
    else if (/\b(bar|bargeld|rückgeld|gegeben)\b/i.test(text)) r.zahlungsmittel = "Bar";
    else if (/karte|debit|kredit|kontaktlos|contactless|card|terminal/i.test(text)) r.zahlungsmittel = "Karte";
    return r;
  }

  // ---------- Export «Monatssumme für Claude» (Schritt 5) ----------
  /*
   * Markdown mit den Summen eines Monats: Überblick, je Topf (Konto), Ausgaben je
   * Kategorie (fix/variabel), Einnahmen je Art. Bewusst OHNE Einzelbuchungen,
   * Händlernamen, IBAN oder Kontonummern (Endungen «···1234» werden entfernt).
   */
  function monatssumme(daten, monat, opt = {}) {
    const pm = daten && daten.proMonat[monat];
    if (!pm) return "";
    const chf = v => {
      const n = Math.round((v || 0) * 100) / 100;
      const [g, d] = Math.abs(n).toFixed(2).split(".");
      return `${n < 0 ? "−" : ""}${g.replace(/\B(?=(\d{3})+(?!\d))/g, "'")}.${d}`;
    };
    const proz = v => (v == null || !isFinite(v) ? "–" : `${(v * 100).toFixed(1)} %`);
    const ohneNummer = k => String(k).replace(/\s*···\w{4}/g, "").trim() || "Konto";
    const zelle = t => String(t).replace(/\|/g, "/");
    const [j, mo] = monat.split("-");
    const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
    const z = [];
    z.push(`# Monatssumme ${MONATE[+mo - 1]} ${j}`, "");
    z.push(`Erstellt${opt.erstellt ? ` am ${opt.erstellt}` : ""} mit dem Finanz-Dashboard${opt.ansicht ? ` · Ansicht: ${zelle(opt.ansicht)}` : ""}. `
      + "Nur Summen in CHF – ohne Einzelbuchungen, Händlernamen oder Kontonummern.", "");

    const variabel = pm.ausgaben - pm.fixAusgaben;   // nach Abzug der Rückerstattungen
    z.push("## Überblick", "", "| Posten | CHF |", "|---|---:|");
    z.push(`| Einnahmen | ${chf(pm.einnahmen)} |`);
    z.push(`| Ausgaben total | ${chf(pm.ausgaben)} |`);
    z.push(`| davon Fixkosten | ${chf(pm.fixAusgaben)} |`);
    z.push(`| davon variabel | ${chf(variabel)} |`);
    if (pm.rueckerstattungen) z.push(`| Rückerstattungen (bei variabel schon abgezogen) | ${chf(pm.rueckerstattungen)} |`);
    z.push(`| Übrig (Einnahmen − Ausgaben) | ${chf(pm.einnahmen - pm.ausgaben)} |`);
    z.push(`| Sparquote | ${proz(pm.einnahmen > 0 ? (pm.einnahmen - pm.ausgaben) / pm.einnahmen : null)} |`);
    z.push(`| Sparen (Sparkonto, Säule 3a, Aufrundung …) | ${chf(pm.sparen)} |`);
    z.push(`| Umbuchungen raus | ${chf(pm.umbuchungRaus)} |`);
    z.push(`| Umbuchungen rein | ${chf(pm.umbuchungRein)} |`);
    if (pm.fixGedeckt) z.push(`| In Auszügen erkannte Fixkosten (nicht doppelt gezählt) | ${chf(pm.fixGedeckt)} |`);
    z.push("");

    const konten = Object.entries(pm.nachKonto || {}).filter(([, k]) => k.einnahmen || k.fix || k.variabel);
    if (konten.length) {
      const zusammen = {};
      for (const [name, k] of konten) {
        const t = zusammen[ohneNummer(name)] ||= { einnahmen: 0, fix: 0, variabel: 0 };
        t.einnahmen += k.einnahmen; t.fix += k.fix; t.variabel += k.variabel;
      }
      z.push("## Je Topf", "", "| Topf | Einnahmen | Fixkosten | Variabel | Ausgaben total |", "|---|---:|---:|---:|---:|");
      for (const [name, k] of Object.entries(zusammen).sort((a, b) => a[0].localeCompare(b[0], "de"))) {
        z.push(`| ${zelle(name)} | ${chf(k.einnahmen)} | ${chf(k.fix)} | ${chf(k.variabel)} | ${chf(k.fix + k.variabel)} |`);
      }
      z.push("");
    }

    const kat = Object.entries(pm.nachKategorie).sort((a, b) => b[1] - a[1]);
    if (kat.length) {
      const total = kat.reduce((a, [, v]) => a + v, 0);
      z.push("## Ausgaben je Kategorie", "", "| Kategorie | CHF | davon fix | davon variabel | Anteil |", "|---|---:|---:|---:|---:|");
      for (const [name, v] of kat) {
        const va = pm.variabelNachKategorie[name] || 0;
        z.push(`| ${zelle(name)} | ${chf(v)} | ${chf(v - va)} | ${chf(va)} | ${proz(total ? v / total : null)} |`);
      }
      z.push("");
    }

    const ein = Object.entries(pm.einnahmenNachKategorie).sort((a, b) => b[1] - a[1]);
    if (ein.length) {
      z.push("## Einnahmen je Art", "", "| Art | CHF |", "|---|---:|");
      for (const [name, v] of ein) z.push(`| ${zelle(name)} | ${chf(v)} |`);
      z.push("");
    }
    return z.join("\n");
  }

  // Zusammenfassung der Fixkosten pro Monat (für die Fixkosten-Karte)
  function fixUebersicht(fixkosten, opt = {}) {
    const r = { nachGruppe: {}, einnahmen: 0, intern: 0, sparen: 0, ruecklagen: 0, transfer: 0, ignoriert: 0, ohneFaellig: 0 };
    const nicht = wortListe(opt.nichtMitzaehlen);
    for (const f of fixkosten) {
      const art = fixArtGenau(f, opt);
      if (art === "ignorieren") { r.ignoriert += f.proMonat; continue; }
      if (art === "einnahme") { r.einnahmen += f.proMonat; continue; }
      if (art === "intern") { r.intern += f.proMonat; continue; }
      if (art === "sparen") { r.sparen += f.proMonat; continue; }
      if (art === "ruecklage") { r.ruecklagen += f.proMonat; continue; }
      if (art === "transfer") { r.transfer += f.proMonat; continue; }
      if (!opt.topfSicht && nicht.includes(String(f.gruppe).toLowerCase())) continue;
      r.nachGruppe[f.gruppe] = (r.nachGruppe[f.gruppe] || 0) + f.proMonat;
      if (f.haeufigkeit < 12 && !f.faellig.length) r.ohneFaellig++;
    }
    return r;
  }

  // Kennzahlen (Bezeichnung in Spalte B, Wert in Spalte F) und Monat aus der Übersicht
  function leseKennzahlen(blatt) {
    const r = { monat: null, werte: [] };
    if (!blatt) return r;
    const zeilen = blatt.zeilen;
    const namen = i => (zeilen[i] || []).map(normName);
    let start = -1, ende = zeilen.length;
    for (let i = 0; i < Math.min(zeilen.length, 120); i++) {
      const z = zeilen[i] || [];
      const n = namen(i);
      if (n.includes("monat") && r.monat == null) {
        const j = n.indexOf("monat");
        r.monat = zuDatum(z[j + 1]);
      }
      if (n.includes("topf") && n.includes("fixsparen")) start = i + 1;
      if (start >= 0 && i > start && n.includes("kategorie") && n.includes("anteil")) { ende = i; break; }
    }
    if (start < 0) return r;
    const kontoNamen = new Set();
    for (let i = start; i < ende; i++) {
      const z = zeilen[i] || [];
      const label = typeof z[1] === "string" ? z[1].trim() : "";
      const wert = typeof z[5] === "number" ? z[5] : zuBetrag(z[5]);
      if (!label || wert == null) continue;
      // die zwei Zeilen direkt unter der Töpfe-Kopfzeile sind die Töpfe selbst
      if (i <= start + 1 && typeof z[2] === "number") { kontoNamen.add(label); continue; }
      if (kontoNamen.has(label)) continue;
      r.werte.push({ label, wert });
    }
    return r;
  }

  // Kennzahlen fürs Anzeigen ordnen: «Kreditkarte: Limite» und «Kreditkarte: Schulden»
  // kommen unter den Titel «Kreditkarte». Ohne Doppelpunkt → Gruppe ohne Titel.
  // art: "prozent" (Quote, Anteil, Auslastung als 0–1.5), "anzahl" (Tage …) oder "chf".
  function kennzahlenGruppieren(werte) {
    const gruppen = [];
    for (const w of werte || []) {
      const m = String(w.label).match(/^(.+?)\s*:\s*(.+)$/);
      const titel = m ? m[1] : "";
      const label = m ? m[2].charAt(0).toUpperCase() + m[2].slice(1) : w.label;
      const prozent = /quote|%|anteil|auslastung/i.test(w.label) && Math.abs(w.wert) <= 1.5;
      const anzahl = !prozent && /tage|anzahl|monate|stück/i.test(w.label);
      const eintrag = { label, wert: w.wert, art: prozent ? "prozent" : anzahl ? "anzahl" : "chf" };
      let g = gruppen.find(x => x.titel === titel);
      if (!g) { g = { titel, werte: [] }; gruppen.push(g); }
      g.werte.push(eintrag);
    }
    return gruppen;
  }

  // Welche Fixkosten werden in den nächsten Monaten fällig?
  function faelligkeiten(fixkosten, abMonat, anzahl = 3, opt = {}) {
    fixkosten = fixkosten.filter(f => fixArtGenau(f, opt) === "ausgabe");
    const r = [];
    let m = abMonat;
    for (let i = 0; i < anzahl; i++) {
      const mo = +m.slice(5, 7);
      const posten = fixkosten.filter(f => fixArt(f.gruppe) === "ausgabe" && f.haeufigkeit < 12 && f.faellig.includes(mo));
      const monatlich = fixkosten.filter(f => fixArt(f.gruppe) === "ausgabe" && f.haeufigkeit >= 12);
      r.push({
        monat: m,
        posten: posten.sort((a, b) => b.betrag - a.betrag),
        summe: posten.reduce((s, f) => s + f.betrag, 0),
        summeTopf: posten.filter(f => f.ueberTopf).reduce((s, f) => s + f.betrag, 0),
        monatlichSumme: monatlich.reduce((s, f) => s + f.betrag, 0),
      });
      m = naechsterMonat(m);
    }
    return r;
  }

  // Monatliche Einzahlung, die der Rechnungs-Topf braucht (alle Posten «Über Topf», geglättet)
  function topfBedarfProMonat(fixkosten) {
    return fixkosten.filter(f => f.ueberTopf && fixArt(f.gruppe) === "ausgabe")
      .reduce((s, f) => s + f.proMonat, 0);
  }

  // Simulation: reicht der Rechnungs-Topf die nächsten 12 Monate?
  function topfPrognose(fixkosten, startSaldo, einzahlung, abMonat, anzahl = 12) {
    let saldo = startSaldo;
    let m = abMonat;
    const verlauf = [];
    for (let i = 0; i < anzahl; i++) {
      const mo = +m.slice(5, 7);
      const raus = fixkosten
        .filter(f => f.ueberTopf && fixArt(f.gruppe) === "ausgabe" && f.faellig.includes(mo))
        .reduce((s, f) => s + f.betrag, 0);
      saldo = saldo + einzahlung - raus;
      verlauf.push({ monat: m, raus, saldo });
      m = naechsterMonat(m);
    }
    return verlauf;
  }



  window.Analyse = {
    buchungenAusTabelle, kreditkarteAusTabelle, fixAbgleich, monatssumme, ZAHLUNGSMITTEL_HAND, belegLesen, handBuchungen, handDoppelt, kategorieRangliste, jahresVergleich, haendlerRegelnLesen, haendlerRegelnUebernehmen, haendlerRegelnExport, haendlerRegelnSortiert, haendlerRegelFinden, regelZiele, HR_KOPF, dauerauftragAufteilen, ausArbeitsmappe, schwaerzen, importErsetzen, eigeneUebertraege, kennzahlenGruppieren, zuordnen, berechne, zeitraum, durchschnittVorher, warnungen,
    fixBuchungen, fixUebersicht, fixArtGenau, faelligkeiten, vermoegenBerechnen, ARTEN,
    vermoegenZusammenfuehren, vermoegenEintrag, vermoegenAusText, vmSchluessel,
    nachHauptgruppe, HAUPTGRUPPEN_NAMEN, hauptgruppe, bereichVon, topfBedarfProMonat, topfPrognose, monatVon, naechsterMonat,
    STANDARD_REGELN,
    _test: { zuDatum, zuBetrag, normName },
    zuDatum, zuBetrag,
  };
})();
