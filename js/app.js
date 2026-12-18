/*
 * Finanz-Dashboard – Bedienung und Anzeige.
 * Alles läuft im Browser. Gespeichert wird (falls gewünscht) nur im
 * Speicher dieses Browsers auf diesem Gerät ("localStorage").
 */
(function () {
  "use strict";

  // Fehlt ein Teil der App (z.B. von einem Werbe-/Tracking-Blocker blockiert), klar melden statt still abbrechen
  if (!window.Analyse || !window.TabellenLeser) {
    const el = document.getElementById("meldung");
    if (el) {
      el.classList.add("fehler");
      el.hidden = false;
      el.textContent = "Ein Teil der App konnte nicht geladen werden. Häufigste Ursache: ein Werbe- oder Tracking-Blocker " +
        "(z.B. uBlock, AdBlock). Bitte für diese Seite ausschalten und neu laden – oder die Seite in einem anderen Browser öffnen. " +
        "Hilft das nicht: Seite mit Ctrl + Shift + R neu laden.";
    }
    return;
  }

  // ---------- Zahlen- und Datumsformat (Schweiz) ----------

  const chfFormat = new Intl.NumberFormat("de-CH", { style: "currency", currency: "CHF" });
  const zahlFormat = new Intl.NumberFormat("de-CH", { maximumFractionDigits: 0 });
  const betragFormat = new Intl.NumberFormat("de-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const monatLang = new Intl.DateTimeFormat("de-CH", { month: "long", year: "numeric", timeZone: "UTC" });
  const monatKurz = new Intl.DateTimeFormat("de-CH", { month: "short", timeZone: "UTC" });

  const Format = {
    chf: v => (v < 0 ? "−" : "") + chfFormat.format(Math.abs(v)),
    zahl: v => zahlFormat.format(v),
    betrag: v => (v < 0 ? "−" : "") + betragFormat.format(Math.abs(v)), // ohne "CHF", für die Tabelle
    prozent: v => `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(1).replace(".0", "")} %`,
    datum: iso => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`,
    monat: m => monatLang.format(new Date(`${m}-01T00:00:00Z`)),
    monatKurz: m => `${monatKurz.format(new Date(`${m}-01T00:00:00Z`)).replace(".", "")} ${m.slice(2, 4)}`,
  };
  window.Format = Format;

  // ---------- Speicher ----------

  const SPEICHER_DATEN = "finanzDashboard.daten.v1";
  // Von Hand erfasste tägliche Ausgaben (Schritt 10a), nur auf diesem Gerät
  const SPEICHER_HAND = "finanzDashboard.ausgabenLokal.v1";
  // Vermögen und Pikett werden am 27. erfasst (nach Lohn und Daueraufträgen).
  // Gilt seit 25.11.2026; ältere Erfassungen (z.B. vom 30. oder Monatsende) bleiben unverändert.
  const STICHTAG_TAG = 27;
  const SPEICHER_EINST = "finanzDashboard.einstellungen.v1";
  const STANDARD_EINST = {
    kategorieProzent: 30, minSparquote: 10, grosseAusgabe: 500, umbuchungen: "Umbuchung",
    regeln: window.Analyse.STANDARD_REGELN,
    topfSaldo: "", topfEinzahlung: "",
    bargeldAlsAusgabe: false,                // Bancomat-Bezüge: Standard = Umbuchung «Bargeldreserve»
    ignorierePosten: "Pikett",               // Planwerte, die anderswo tatsächlich erfasst werden
    ruecklagen: "Ferien, Weiterbildung",     // «Sparen & Investieren», das später ausgegeben wird
  };
  const umbuchungsListe = () => String(zustand.einst.umbuchungen || "").split(",");

  function speicherLesen(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function speicherSchreiben(key, wert) {
    try { localStorage.setItem(key, JSON.stringify(wert)); return true; } catch { return false; }
  }
  function speicherLoeschen(key) {
    try { localStorage.removeItem(key); } catch { /* nichts */ }
  }

  // ---------- Zustand ----------

  const zustand = {
    quelle: null,          // { geladenAm, beispiel }
    daten: null,           // Ergebnis von Analyse.berechne
    buchungen: [],         // echte Buchungen (ohne Fixkosten)
    fixkosten: [],         // Posten aus dem Blatt «Fixkosten»
    budgetsKonto: {},      // Budget pro Topf (Konto) aus dem Blatt «Übersicht»
    kennzahlen: null,      // Kennzahlen aus dem Blatt «Übersicht»
    vermoegen: [],         // Stände aus dem Blatt «Vermögen»
    vmLokal: { eintraege: [], pikett: [], konten: [], ...(speicherLesen("finanzDashboard.vermoegenLokal.v1") || {}) },
    ansicht: "uebersicht",
    kontoFilter: "alle",   // "alle" oder ein Kontoname
    monat: null,           // ausgewählter Monat "JJJJ-MM"
    zeitraum: "12",        // "12" oder "alle"
    katModus: "monat",     // "monat" oder "zeitraum"
    einst: { ...STANDARD_EINST, ...(window.Sicherung.einstellungenAktualisieren(speicherLesen(SPEICHER_EINST)) || {}) },
  };
  const diagramme = {};

  const $ = id => document.getElementById(id);

  // ---------- Datei laden ----------

  const FEHLERTEXTE = {
    KEIN_ZIP: "Die Datei ist keine gültige Excel-Datei (.xlsx).",
    KEIN_EXCEL: "Die Datei ist keine gültige Excel-Datei (.xlsx).",
    ZIP_DEFEKT: "Die Excel-Datei scheint beschädigt zu sein.",
    ZIP_METHODE: "Diese Excel-Datei ist in einem unbekannten Format gespeichert.",
    XML_DEFEKT: "Die Excel-Datei konnte nicht gelesen werden.",
    KEIN_BLATT: "In der Excel-Datei wurde kein Tabellenblatt gefunden.",
    ALTES_XLS: "Das alte Format .xls wird nicht unterstützt. Bitte in Excel mit «Speichern unter» als .xlsx speichern.",
    NUMBERS: "Numbers-Dateien bitte zuerst exportieren: In Numbers «Ablage → Exportieren → Excel».",
    KEINE_SPALTEN: "Die Spalten wurden nicht erkannt. Nötig sind mindestens ein Datum und ein Betrag (oder «Einnahmen»/«Ausgaben»).",
    KEINE_BUCHUNGEN: "Es wurden keine Buchungen mit Datum und Betrag gefunden.",
  };

  // Eigene Händler-Regeln (nur auf diesem Gerät)
  const SPEICHER_HR = "finanzDashboard.haendlerRegeln.v1";
  const haendlerRegeln = () => { const r = speicherLesen(SPEICHER_HR); return Array.isArray(r) ? r : []; };

  // Bank-Konto -> «Privat» / «Gem. Konto» (nur auf diesem Gerät)
  const SPEICHER_KONTOWAHL = "finanzDashboard.kontoWahl.v1";
  const KONTO_WAHLEN = ["Privat", "Gem. Konto"];
  function kontoWaehlen(e, dateiname) {
    const wahl = speicherLesen(SPEICHER_KONTOWAHL) || {};
    if (e.konto in wahl) return Promise.resolve(wahl[e.konto]);
    const dlg = $("dlg-konto");
    $("kw-info").textContent = `${dateiname}: ${e.istKarte ? "Kreditkarten-Auszug" : `Bank-Konto «${e.konto}»`}, ${Format.datum(e.von)} – ${Format.datum(e.bis)}.`;
    return new Promise(fertig => {
      dlg.addEventListener("close", () => {
        const w = KONTO_WAHLEN.includes(dlg.returnValue) ? dlg.returnValue : "";
        speicherSchreiben(SPEICHER_KONTOWAHL, { ...(speicherLesen(SPEICHER_KONTOWAHL) || {}), [e.konto]: w });
        fertig(w);
      }, { once: true });
      dlg.returnValue = "";
      dlg.showModal();
    });
  }

  /*
   * Lädt eine oder mehrere Dateien und fügt sie zu den vorhandenen Daten hinzu.
   * Gleiches Konto + gleicher Zeitraum -> die neue Datei ersetzt die alten
   * Buchungen dieses Zeitraums (so gibt es keine Doppelten).
   */
  async function ladeDateien(dateien, beispiel = false) {
    const NAMEN = { kategorie: "Kategorie", zahlungsmittel: "Zahlungsmittel", saldo: "Saldo" };
    let alle = beispiel || zustand.quelle?.beispiel ? [] : [...zustand.buchungen];
    const zeilenText = [];
    let geladen = 0, fehler = false;
    let neueFixkosten = beispiel || zustand.quelle?.beispiel ? [] : zustand.fixkosten;
    let neueBudgets = beispiel || zustand.quelle?.beispiel ? {} : zustand.budgetsKonto;
    let neueKennzahlen = beispiel || zustand.quelle?.beispiel ? null : zustand.kennzahlen;
    let neuesVermoegen = beispiel || zustand.quelle?.beispiel ? [] : zustand.vermoegen;

    for (const { name, buffer } of dateien) {
      try {
        const blaetter = await window.TabellenLeser.leseDatei(name, buffer);
        const e = window.Analyse.ausArbeitsmappe(blaetter, name);
        let t;
        if (e.typ === "sheet") {
          // Finanz-Sheet: ersetzt die Sheet-Buchungen im selben Zeitraum
          if (e.von) alle = alle.filter(b => !(b.quelle === "sheet" && b.datum >= e.von && b.datum <= e.bis));
          alle = alle.concat(e.buchungen);
          if (e.fixkosten.length) neueFixkosten = e.fixkosten;
          if (Object.keys(e.budgets).length) neueBudgets = e.budgets;
          if (e.kennzahlen && e.kennzahlen.werte.length) neueKennzahlen = e.kennzahlen;
          if (e.vermoegen.length) neuesVermoegen = window.Analyse.vermoegenZusammenfuehren(e.vermoegen, neuesVermoegen);
          t = `✓ ${name}: ${e.anzahlAusgaben} Ausgaben, ${e.anzahlEinnahmen} Einnahmen, ${e.fixkosten.length} Fixkosten-Posten`;
          if (e.vermoegen.length) t += `, ${new Set(e.vermoegen.map(v => v.konto)).size} Konten/Anlagen im Vermögen`;
          if (e.von) t += ` · ${Format.datum(e.von)} – ${Format.datum(e.bis)}`;
          if (e.uebersprungen) t += ` · ${e.uebersprungen} Zeilen ohne Datum/Betrag übersprungen`;
          zeilenText.push(t);
          geladen++;
          continue;
        }
        const kontoName = e.istBank ? await kontoWaehlen(e, name) : "";
        const imp = window.Analyse.importErsetzen(alle, e, kontoName);
        alle = imp.buchungen;
        t = `✓ ${name}: ${e.buchungen.length} Buchungen · ${kontoName ? `${kontoName} (${e.konto})` : e.konto} · ${Format.datum(e.von)} – ${Format.datum(e.bis)}`;
        if (imp.ersetzt) t += ` · ${imp.ersetzt} bisherige Buchungen aus diesem Zeitraum ersetzt`;
        const n = e.uebersprungen;
        if (n) t += ` · ${n} ${n === 1 ? "Zeile" : "Zeilen"} ohne Datum/Betrag übersprungen`;
        const fehlend = e.fehlendeSpalten.map(s => NAMEN[s]).filter(Boolean);
        if (fehlend.length) t += ` · Spalte nicht gefunden: ${fehlend.join(", ")}`;
        zeilenText.push(t);
        geladen++;
      } catch (err) {
        console.error(err);
        fehler = true;
        zeilenText.push(`✗ ${name}: ${FEHLERTEXTE[err.message] || "Die Datei konnte nicht gelesen werden."}` +
          (err.details ? `\nGefundene Blätter und Spalten: ${err.details}\nErwartet z.B. ein Blatt «Fixkosten» mit Posten · Gruppe · Rhythmus · Betrag CHF, oder «Ausgaben» / «Vermögen».` : ""));
      }
    }
    if (!geladen) { melde(zeilenText.join("\n"), true); return; }

    alle.forEach((b, i) => { b.nr = i; });
    zustand.quelle = { geladenAm: new Date().toISOString(), beispiel };
    zustand.fixkosten = neueFixkosten;
    zustand.budgetsKonto = neueBudgets;
    zustand.kennzahlen = neueKennzahlen;
    zustand.vermoegen = neuesVermoegen;
    zustand.kontoFilter = "alle";
    setzeBuchungen(alle, true);

    if (beispiel) zeilenText.push("Das sind erfundene Beispieldaten.");
    else if (!speichern()) zeilenText.push("Die Daten konnten auf diesem Gerät nicht gespeichert werden (privates Surfen?). Das Dashboard funktioniert trotzdem.");
    const konten = zustand.daten.konten;
    const quellen = new Set(zustand.buchungen.map(b => b.quelle === "sheet" ? "sheet" : b.konto === "Haushaltsbuch" ? "hb" : "bank"));
    if (quellen.size > 1) {
      zeilenText.push("Achtung: Verschiedene Quellen (Finanz-Sheet, Haushaltsbuch, Bank-Export) sind gleichzeitig geladen. Dieselben Ausgaben könnten doppelt zählen. Nicht benötigte Konten kannst du unter «Einstellungen und Daten» entfernen.");
    }
    const offen = zustand.buchungen.filter(b => b.kategorie === "Nicht zugeordnet").length;
    if (offen) zeilenText.push(`${offen} ${offen === 1 ? "Buchung" : "Buchungen"} ohne Kategorie – Regeln dafür kannst du unter «Einstellungen und Daten» ergänzen.`);
    melde(zeilenText.join("\n"), fehler);
  }

  function speichern() {
    const daten = zustand.buchungen.map(({ umbuchung, ...rest }) => rest);
    return speicherSchreiben(SPEICHER_DATEN, {
      version: 3, geladenAm: zustand.quelle.geladenAm, buchungen: daten, fixkosten: zustand.fixkosten,
      budgetsKonto: zustand.budgetsKonto, kennzahlen: zustand.kennzahlen, vermoegen: zustand.vermoegen,
    });
  }

  // Eigene Zuordnung pro Fixkosten-Posten (Konto, Bereich) – nur auf diesem Gerät
  const SPEICHER_ZUORDNUNG = "finanzDashboard.fixZuordnung.v1";
  const fixZuordnung = speicherLesen(SPEICHER_ZUORDNUNG) || {};
  const zuordnungSchluessel = f => f.schluessel || `${f.posten}|${f.gruppe}`;
  // Fixkosten mit eigenen Anpassungen: Konto, Bereich, Name (Anbieter), Betrag, Kündigung
  function fixEff() {
    return (zustand.fixkosten || []).map(f => {
      const schluessel = `${f.posten}|${f.gruppe}`;
      const g = { ...f, schluessel, kontoExcel: f.konto, postenExcel: f.posten, betragExcel: f.betrag, faelligExcel: f.faellig };
      const z = fixZuordnung[schluessel];
      if (!z) return g;
      if (z.konto) g.konto = z.konto;
      if (z.bereich) g.bereich = z.bereich;
      if (z.name) g.posten = z.name;
      if (z.betrag != null) { g.betrag = z.betrag; g.proMonat = Math.round(z.betrag * g.haeufigkeit / 12 * 100) / 100; }
      if (z.gekuendigtAb) g.gekuendigtAb = z.gekuendigtAb;
      if (Array.isArray(z.faellig)) g.faellig = z.faellig;
      return g;
    });
  }
  // Nur Posten, die heute noch laufen (für Kalender, Rechnungs-Topf, Vorschau)
  const fixAktiv = () => { const h = new Date().toISOString().slice(0, 7); return fixEff().filter(f => !f.gekuendigtAb || f.gekuendigtAb > h); };
  function speichereZuordnung(k, z) {
    if (!Object.values(z).some(v => v !== "" && v != null)) delete fixZuordnung[k]; else fixZuordnung[k] = z;
    speicherSchreiben(SPEICHER_ZUORDNUNG, fixZuordnung);
    setzeBuchungen(zustand.buchungen, false);
  }

  function fixOptionen() {
    return {
      ignorieren: zustand.einst.ignorierePosten,
      ruecklagen: zustand.einst.ruecklagen,
      nichtMitzaehlen: zustand.einst.umbuchungen,
    };
  }

  function setzeBuchungen(buchungen, neuerMonat) {
    const A = window.Analyse;
    zustand.buchungen = buchungen;
    zustand.einst.budgetsKonto = zustand.budgetsKonto;

    // Monate: von der ersten Buchung bis heute (bzw. letzte Buchung)
    // Von Hand erfasste Ausgaben: was schon in einem Auszug/Sheet steht, zählt nicht doppelt
    const hand = zustand.quelle?.beispiel ? [] : handEintraege();
    zustand.handDoppelt = A.handDoppelt(hand, buchungen);
    const handB = A.handBuchungen(hand, new Set(zustand.handDoppelt.keys()));
    const daten = buchungen.map(b => b.datum).concat(zustand.vmLokal.pikett.map(p => p.datum), handB.map(b => b.datum)).sort();
    const heute = new Date().toISOString().slice(0, 7);
    let von = daten.length ? A.monatVon(daten[0]) : heute;
    let bis = daten.length ? A.monatVon(daten[daten.length - 1]) : heute;
    if (zustand.fixkosten.length && bis < heute && buchungen.every(b => b.quelle === "sheet")) bis = heute;
    const monate = [];
    for (let m = von; monate.length < 600; m = A.naechsterMonat(m)) { monate.push(m); if (m === bis) break; }

    // Konto-Filter: «alle» = Haushalts-Sicht, ein Konto = Topf-Sicht wie im Sheet
    zustand.alleKonten = [...new Set(buchungen.map(b => b.konto).concat(fixEff().map(f => f.konto)))].sort();
    if (zustand.kontoFilter !== "alle" && !zustand.alleKonten.includes(zustand.kontoFilter)) zustand.kontoFilter = "alle";
    const topfSicht = zustand.kontoFilter !== "alle";

    const fix = A.fixBuchungen(fixEff(), monate, { ...fixOptionen(), topfSicht });
    let alle = buchungen.concat(pikettBuchungen(buchungen), handB, fix);
    A.zuordnen(alle, zustand.einst.regeln, { bargeldAlsAusgabe: !!zustand.einst.bargeldAlsAusgabe, haendlerRegeln: haendlerRegeln() });
    // Schritt 3: Fixkosten in den Auszügen erkennen (zählen nicht doppelt)
    zustand.fixAbgleich = A.fixAbgleich(alle, fixEff(), fixOptionen());
    if (topfSicht) alle = alle.filter(b => b.konto === zustand.kontoFilter);
    if (!alle.length) alle = buchungen.concat(handB, fix);
    if (!alle.length) {
      // Nur Vermögen geladen: einen leeren Monat anlegen, damit die Seite funktioniert
      alle = [{ datum: `${heute}-01`, beschreibung: "", kategorie: "Nicht zugeordnet", kategorieDatei: "", zahlungsmittelDatei: "",
        konto: "Ohne Konto", einnahme: 0, ausgabe: 0, saldo: null, fix: true, nr: -1 }];
    }

    // In der Topf-Sicht zählt (wie im Sheet) auch «nicht mitzählen» als Abgang
    zustand.daten = A.berechne(alle, topfSicht ? ["Umbuchung"] : umbuchungsListe());
    if (neuerMonat || !zustand.daten.proMonat[zustand.monat]) {
      zustand.monat = letzterVollerMonat(zustand.daten.monate);
    }
    $("start").hidden = true;
    $("dashboard").hidden = false;
    alles();
  }

  // Standard: der neueste Monat (oder der vorherige, wenn der neueste erst begonnen hat)
  function letzterVollerMonat(monate) {
    const letzter = monate[monate.length - 1];
    const heute = new Date();
    const jetzt = heute.toISOString().slice(0, 7);
    if (letzter === jetzt && heute.getDate() < 10 && monate.length > 1) return monate[monate.length - 2];
    return letzter;
  }

  // ---------- Meldungen ----------

  let meldungTimer;
  function melde(text, fehler = false) {
    const el = $("meldung");
    el.textContent = text;
    el.classList.toggle("fehler", fehler);
    el.hidden = false;
    clearTimeout(meldungTimer);
    if (!fehler) meldungTimer = setTimeout(() => { el.hidden = true; }, 6000 + text.length * 40);
  }

  // ---------- Alles neu zeichnen ----------

  function bereichMonate() {
    const m = zustand.daten.monate;
    if (zustand.zeitraum === "alle") return m;
    const sel = m.indexOf(zustand.monat);
    const ende = sel >= m.length - 12 ? m.length : sel + 1;
    return m.slice(Math.max(0, ende - 12), ende);
  }

  function alles() {
    statusZeile();
    monatsauswahl();
    kontoFilterAnzeigen();
    vermoegenKarten();
    if (zustand.ansicht === "fixkosten") fixkostenAnsicht();
    kacheln();
    fluss();
    gruppen();
    rangliste();
    handListe();
    jahresvergleich();
    warnungsliste();
    budgetKarte();
    fixkostenKarten();
    sheetKennzahlen();
    zahlungsmittel();
    buchungsTabelle();
    einstellungenAnzeigen();
    zeichneDiagramme();
  }

  function statusZeile() {
    const q = zustand.quelle;
    const istSheet = zustand.buchungen.some(b => b.quelle === "sheet") || zustand.fixkosten.length;
    const konten = zustand.daten.konten;
    $("status").textContent = q.beispiel
      ? "Beispieldaten (erfunden)"
      : `${nurVermoegenGeladen() ? "Nur Vermögen" : istSheet ? "Finanz-Excel" : konten.length === 1 ? konten[0] : `${konten.length} Konten`} · auf diesem Gerät gespeichert`;
    // Übersicht ohne Einnahmen/Ausgaben: Hinweis statt leerer Nullen
    const leer = nurVermoegenGeladen();
    $("uebersicht-leer").hidden = !leer;
    for (const id of ["kacheln", "karte-fluss", "karte-gruppen", "spalte-budget-beachten", "karte-monatssumme", "karte-rangliste", "karte-jahr"]) $(id).hidden = leer;
    $("datei-text").textContent = "Datei hinzufügen";
    kontenListe();
    offeneBuchungen();
    $("speicher-info").textContent = q.beispiel
      ? "Die Beispieldaten werden nicht gespeichert."
      : `Gespeichert in diesem Browser seit ${new Date(q.geladenAm).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" })}. Nur auf diesem Gerät.`;
    $("loeschen").hidden = !!q.beispiel;
  }

  function monatsauswahl() {
    const sel = $("monat");
    const monate = zustand.daten.monate;
    sel.innerHTML = "";
    for (const m of [...monate].reverse()) {
      const opt = document.createElement("option");
      opt.value = m;
      opt.textContent = Format.monat(m);
      sel.appendChild(opt);
    }
    sel.value = zustand.monat;
    const i = monate.indexOf(zustand.monat);
    $("monat-zurueck").disabled = i <= 0;
    $("monat-vor").disabled = i >= monate.length - 1;
  }

  // ---------- Kennzahlen ----------

  function vergleich(text, richtung) {
    // richtung: "besser", "schlechter" oder ""
    return `<span class="${richtung}">${text}</span>`;
  }

  function veraenderung(jetzt, vorher, mehrIstGut) {
    if (vorher == null || vorher === 0) return "";
    const diff = (jetzt - vorher) / Math.abs(vorher);
    if (Math.abs(diff) < 0.005) return "±0 %";
    const richtung = (diff > 0) === mehrIstGut ? "besser" : "schlechter";
    return vergleich(`${diff > 0 ? "+" : "−"}${Math.abs(Math.round(diff * 100))} %`, richtung);
  }

  // ---------- Warnungen ----------

  const ICONS = {
    kritisch: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/></svg>',
    warnung: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"/><path d="M12 9.5v4M12 17v.01"/></svg>',
    info: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.01"/></svg>',
    gut: '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>',
  };
  const STUFEN_TEXT = { kritisch: "Achtung", warnung: "Warnung", info: "Info", gut: "OK" };

  function warnungsliste() {
    const alle = window.Analyse.warnungen(zustand.daten, zustand.monat,
      { ...zustand.einst, topfSicht: zustand.kontoFilter !== "alle", topf: zustand.kontoFilter });
    const ab = zustand.fixAbgleich;
    if (ab) {
      for (const x of ab.aenderungen.filter(x => x.monat === zustand.monat)) {
        alle.push({ stufe: "warnung", titel: `Fixkosten «${x.posten}»: Betrag geändert`,
          text: `Bisher ${Format.chf(x.erwartet)}, im Auszug vom ${Format.datum(x.datum)} ${Format.chf(x.betrag)} (${x.abweichung > 0 ? "+" : "−"}${Format.chf(Math.abs(x.abweichung))}).` });
      }
      for (const x of ab.fehlend.filter(x => x.monat === zustand.monat)) {
        alle.push({ stufe: "warnung", titel: `Fixkosten «${x.posten}» fehlt`,
          text: `Im Auszug ${x.konto} gibt es im ${Format.monat(x.monat)} keine passende Buchung (erwartet ${Format.chf(x.erwartet)}).` });
      }
    }
    const reihenfolge = { kritisch: 0, warnung: 1, gut: 2, info: 3 };
    alle.sort((a, b) => reihenfolge[a.stufe] - reihenfolge[b.stufe]);
    // höchstens 3 Hinweise zeigen – die wichtigsten zuerst
    const wichtig = alle.filter(w => w.stufe !== "info");
    const liste = (wichtig.length ? wichtig : alle).slice(0, zustand.alleHinweise ? 99 : 3);
    const mehr = wichtig.length - liste.length;
    naechsteRechnungen();
    $("warnungen").innerHTML = liste.map(w => `
      <li class="warnung ${w.stufe}">
        ${ICONS[w.stufe]}
        <div><strong><span class="unsichtbar">${STUFEN_TEXT[w.stufe]}: </span>${esc(w.titel)}</strong><span>${esc(w.text)}</span></div>
      </li>`).join("") + (mehr > 0 ? `<li class="mehr"><button type="button" class="link-knopf" id="mehr-hinweise">+ ${mehr} weitere ${mehr === 1 ? "Hinweis" : "Hinweise"} anzeigen</button></li>` : "");
  }

  function naechsteRechnungen() {
    const el = $("naechste-rechnungen");
    if (!zustand.fixkosten.length) { el.innerHTML = ""; return; }
    const heute = new Date().toISOString().slice(0, 7);
    const ab = zustand.monat < heute ? heute : zustand.monat;
    const f = window.Analyse.faelligkeiten(fixAktiv(), ab, 2, fixOptionen()).filter(x => x.posten.length);
    el.innerHTML = f.length ? `<h3 class="unter-titel">Nächste Rechnungen</h3><ul class="kurzliste">${f.flatMap(x =>
      x.posten.slice(0, 3).map(p => `<li><span>${Format.monatKurz(x.monat)} · ${esc(p.posten)}</span><span>${Format.chf(p.betrag)}</span></li>`)).join("")}</ul>` : "";
  }

  // ---------- Balkenlisten ----------

  function balkenliste(el, eintraege, gesamt, detailFn) {
    if (!eintraege.length) {
      el.innerHTML = '<li><span class="leer">Keine Ausgaben in diesem Zeitraum.</span></li>';
      return;
    }
    const max = eintraege[0][1];
    el.innerHTML = eintraege.map(([name, betrag]) => `
      <li>
        <span class="name">${esc(name)}</span>
        <span class="betrag">${Format.chf(betrag)}</span>
        <div class="spur" aria-hidden="true"><div class="fuellung" data-breite="${Math.max(1, (betrag / max) * 100).toFixed(1)}"></div></div>
        <span class="detail">${Math.round((betrag / gesamt) * 100)} % der Ausgaben${detailFn ? detailFn(name, betrag) : ""}</span>
      </li>`).join("");
    // Breite per JavaScript setzen (die Sicherheitsregel verbietet style="…" im HTML)
    for (const f of el.querySelectorAll("[data-breite]")) f.style.width = `${f.dataset.breite}%`;
  }

  // ---------- Icons (eigene, einfache Linien-Icons) ----------

  const GRUPPEN_ICON = {
    "Wohnen": '<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>',
    "Alltag": '<path d="M4 9.5h16l-1.6 9.5H5.6L4 9.5Z"/><path d="m8.5 9.5 2.5-5M15.5 9.5 13 4.5"/>',
    "Mobilität": '<path d="M5 16.5v-4l2-5h10l2 5v4Z"/><circle cx="8" cy="16.5" r="1.6"/><circle cx="16" cy="16.5" r="1.6"/>',
    "Gesundheit": '<path d="M12 19s-7-4.4-7-9.5A3.8 3.8 0 0 1 12 7.6a3.8 3.8 0 0 1 7 1.9C19 14.6 12 19 12 19Z"/>',
    "Freizeit": '<circle cx="12" cy="12" r="3.5"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6"/>',
    "Kinder": '<circle cx="12" cy="12" r="7.5"/><path d="M9.2 13.8a3.6 3.6 0 0 0 5.6 0"/><path d="M9.5 10h.01M14.5 10h.01"/>',
    "Abos & Telefon": '<rect x="7.5" y="3.5" width="9" height="17" rx="2"/><path d="M11 17.5h2"/>',
    "Steuern & Versicherungen": '<path d="M12 3.5 5.5 6v5.5c0 4 2.8 7.3 6.5 8.9 3.7-1.6 6.5-4.9 6.5-8.9V6Z"/>',
    "Andere": '<circle cx="6.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="17.5" cy="12" r="1.2"/>',
    "Sparen": '<path d="m4 16 5.5-5.5 4 4L20 8"/><path d="M15 8h5v5"/>',
    "ein": '<path d="M7 17 17 7"/><path d="M9 7h8v8"/>',
    "aus": '<path d="M7 7l10 10"/><path d="M17 9v8H9"/>',
    "spar": '<path d="m4 16 5.5-5.5 4 4L20 8"/><path d="M15 8h5v5"/>',
  };
  const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24">${GRUPPEN_ICON[name] || GRUPPEN_ICON.Andere}</svg>`;
  // feste Farbe pro Hauptgruppe (Reihenfolge der Palette, nie zyklisch)
  const GRUPPEN_FARBE = {
    "Wohnen": "s1", "Alltag": "s2", "Mobilität": "s3", "Freizeit": "s4", "Gesundheit": "s5",
    "Kinder": "s6", "Abos & Telefon": "s7", "Steuern & Versicherungen": "s8", "Andere": "grau-fest",
  };

  // ---------- Trend-Kacheln ----------

  function kacheln() {
    const d = zustand.daten;
    const pm = d.proMonat[zustand.monat];
    const i = d.monate.indexOf(zustand.monat);
    const verlauf = d.monate.slice(Math.max(0, i - 5), i + 1);
    const vor = i > 0 ? d.proMonat[d.monate[i - 1]] : null;
    const gespart = pm.einnahmen - pm.ausgaben;
    const delta = (jetzt, vorher, mehrGut) => {
      if (!vor || !vorher) return "";
      const diff = (jetzt - vorher) / Math.abs(vorher);
      if (Math.abs(diff) < 0.005) return "gleich wie Vormonat";
      const gut = (diff > 0) === mehrGut;
      return `<span class="${gut ? "besser" : "schlechter"}">${diff > 0 ? "▲" : "▼"} ${Math.abs(Math.round(diff * 100))} %</span> vs. Vormonat`;
    };
    $("k-ein").textContent = Format.chf(pm.einnahmen);
    $("k-ein-unter").innerHTML = delta(pm.einnahmen, vor?.einnahmen, true);
    $("k-aus").textContent = Format.chf(pm.ausgaben);
    $("k-aus-unter").innerHTML = (pm.rueckerstattungen ? `nach ${Format.chf(pm.rueckerstattungen)} Rückerstattung · ` : "") + delta(pm.ausgaben, vor?.ausgaben, false);
    $("k-spar").textContent = Format.chf(gespart);
    $("k-spar").classList.toggle("negativ", gespart < 0);
    $("k-spar-unter").innerHTML = pm.einnahmen > 0
      ? `<span class="${gespart / pm.einnahmen * 100 >= zustand.einst.minSparquote ? "besser" : "schlechter"}">${Format.prozent(gespart / pm.einnahmen)}</span> Sparquote`
      : "keine Einnahmen";
    for (const k of document.querySelectorAll(".icon-kreis[data-icon]")) k.innerHTML = icon(k.dataset.icon);

    if (!window.Chart) return;
    const mini = (id, werte, farbName) => {
      const c = farbe(farbName);
      neu(id, {
        type: "line",
        data: { labels: verlauf.map(Format.monatKurz), datasets: [{
          data: werte, borderColor: c, backgroundColor: transparent(c, 0.15), fill: "origin",
          borderWidth: 2, tension: 0.4, pointRadius: werte.map((_, j) => j === werte.length - 1 ? 3 : 0), pointBackgroundColor: c,
        }] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
          scales: { x: { display: false }, y: { display: false, beginAtZero: false } },
          layout: { padding: { top: 4, bottom: 2, left: 2, right: 4 } },
        },
      });
    };
    mini("chart-k-ein", verlauf.map(m => d.proMonat[m].einnahmen), "s1");
    mini("chart-k-aus", verlauf.map(m => d.proMonat[m].ausgaben), "s2");
    mini("chart-k-spar", verlauf.map(m => d.proMonat[m].einnahmen - d.proMonat[m].ausgaben), "gut");
  }

  // ---------- Geldfluss: Einkommen → Konto → Verwendung (eigenes SVG) ----------

  const REFUND_RE = /rückerstatt|rueckerstatt|erstattung|retoure/i;

  // Berechnet die Flüsse eines Monats pro Konto (Quelle → Konto → Verwendung)
  function flussDaten(pm) {
    const A = window.Analyse;
    const opt = fixOptionen();
    const quellen = [];                    // { name, konto, wert }
    const ziele = {};                      // konto -> { zielName: wert }
    const plus = (k, name, w) => { (ziele[k] ||= {})[name] = (ziele[k][name] || 0) + w; };
    const qMap = {};
    for (const b of pm.buchungen) {
      if (b.einnahme && !b.umbuchung) {
        const name = REFUND_RE.test(b.kategorie) ? "Rückerstattungen" : (b.fix ? b.beschreibung : (b.beschreibung && b.quelle === "pikett" ? b.beschreibung : b.kategorie));
        const key = `${b.konto}|${name}`;
        (qMap[key] ||= { name, konto: b.konto, wert: 0 }).wert += b.einnahme;
      }
      if (b.ausgabe && !b.umbuchung) plus(b.konto, A.bereichVon(b), b.ausgabe);
      if (b.ausgabe && b.sparen) plus(b.konto, "Sparen & Investieren", b.ausgabe);
    }
    quellen.push(...Object.values(qMap));
    // Rücklagen (z.B. Ferien) verlassen das Konto ebenfalls
    const laufend = fixEff().filter(f => !f.gekuendigtAb || pm.monat < f.gekuendigtAb);
    for (const f of laufend) if (A.fixArtGenau(f, opt) === "ruecklage") plus(f.konto, "Rücklagen", f.proMonat);
    // Interne Überweisungen (z.B. Privat → Gem. Konto)
    const transfer = [];                   // { von, nach, wert }
    const kontoMitUeberweisung = laufend.find(f => A.fixArtGenau(f, opt) === "transfer")?.konto;
    for (const f of laufend) {
      if (A.fixArtGenau(f, opt) !== "intern") continue;
      const von = f.vonKonto || kontoMitUeberweisung;
      if (von && von !== f.konto) transfer.push({ von, nach: f.konto, wert: f.proMonat });
    }
    return { quellen, ziele, transfer };
  }

  function fluss() {
    const d = zustand.daten;
    const pm = d.proMonat[zustand.monat];
    $("fluss-monat").textContent = Format.monat(zustand.monat);
    const { quellen, ziele, transfer } = flussDaten(pm);

    // Konten und ihre Bilanz
    const konten = [...new Set(quellen.map(q => q.konto).concat(Object.keys(ziele)).concat(transfer.flatMap(t => [t.von, t.nach])))];
    const einkommen = k => quellen.filter(q => q.konto === k).reduce((s, q) => s + q.wert, 0);
    const tAus = k => transfer.filter(t => t.von === k).reduce((s, t) => s + t.wert, 0);
    const tEin = k => transfer.filter(t => t.nach === k).reduce((s, t) => s + t.wert, 0);
    const ausgaben = k => Object.values(ziele[k] || {}).reduce((s, w) => s + w, 0);
    const links1 = [];   // Quelle -> Konto
    const links2 = [];   // Konto -> Ziel
    const quellKnoten = quellen.map(q => ({ ...q }));
    for (const k of konten) {
      const ein = einkommen(k);
      const zufluss = ein - tAus(k) + tEin(k);
      const rest = zufluss - ausgaben(k);
      if (rest > 0.5) plus2(k, "Übrig", rest);
      else if (rest < -0.5) quellKnoten.push({ name: "Aus Erspartem", konto: k, wert: -rest, minus: true });
    }
    function plus2(k, n, w) { (ziele[k] ||= {})[n] = (ziele[k][n] || 0) + w; }
    // Quellen → Konten. Was per Dauerauftrag weitergeht (z.B. Privat → Gem. Konto), wird
    // zuerst dem grössten Einkommen des Kontos zugeordnet (meist dem Lohn) und fliesst direkt ins Zielkonto.
    const offen = transfer.map(t => ({ ...t, rest: t.wert }));
    const nachGroesse = [...quellKnoten].sort((a, b) => b.wert - a.wert);
    const eigenWert = new Map(quellKnoten.map(q => [q, q.wert]));
    for (const q of nachGroesse) {
      if (q.minus) continue;
      for (const t of offen.filter(t => t.von === q.konto && t.rest > 0.01)) {
        const w = Math.min(t.rest, eigenWert.get(q));
        if (w <= 0.01) continue;
        links1.push({ q, k: t.nach, wert: w, via: q.konto });
        t.rest -= w;
        eigenWert.set(q, eigenWert.get(q) - w);
      }
    }
    for (const q of quellKnoten) if (eigenWert.get(q) > 0.01) links1.push({ q, k: q.konto, wert: eigenWert.get(q) });
    // Konten → Ziele
    for (const k of konten) for (const [z, w] of Object.entries(ziele[k] || {})) if (w > 0.01) links2.push({ k, z, wert: w });

    // Knoten-Reihenfolge
    const kontoWert = k => links1.filter(l => l.k === k).reduce((s, l) => s + l.wert, 0);
    const kontenSort = konten.filter(k => kontoWert(k) > 0.01 || ausgaben(k) > 0.01).sort((a, b) => kontoWert(b) - kontoWert(a));
    const qSort = quellKnoten.filter(q => q.wert > 0.01).sort((a, b) => kontenSort.indexOf(a.konto) - kontenSort.indexOf(b.konto) || (a.minus - b.minus) || b.wert - a.wert);
    const zielSumme = {};
    for (const l of links2) zielSumme[l.z] = (zielSumme[l.z] || 0) + l.wert;
    const spezial = ["Sparen & Investieren", "Rücklagen", "Übrig"];
    const zSort = Object.keys(zielSumme).sort((a, b) => (spezial.indexOf(a) - spezial.indexOf(b)) || zielSumme[b] - zielSumme[a]);
    const total = Math.max(qSort.reduce((s, q) => s + q.wert, 0), 1);
    if (!links2.length) { $("fluss").innerHTML = '<p class="leer">Keine Daten für diesen Monat.</p>'; return; }

    // Geometrie
    const W = $("fluss").clientWidth || 700;
    const schmal = W < 560;
    const knB = 12;
    const x0 = schmal ? 92 : 160, x2 = schmal ? W - 112 : W - 250, x1 = Math.round((x0 + x2) / 2);
    const skala = 340 / total, minH = 14, gapQ = 8, gapK = 30, gapZ = 7, oben = 22;
    const ein = pm.einnahmen || total;
    const prozent = w => `${Math.round(w / ein * 100)} %`;
    const legeAus = (liste, wertVon, gap) => { let y = oben; return liste.map(n => { const h = Math.max(minH, wertVon(n) * skala); const r = { n, y, h }; y += h + gap; return r; }); };
    const qPos = legeAus(qSort, q => q.wert, gapQ);
    const kPos = legeAus(kontenSort, k => Math.max(kontoWert(k), ausgaben(k) + (ziele[k]?.["Übrig"] || 0) * 0), gapK);
    const zPos = legeAus(zSort, z => zielSumme[z], gapZ);
    const ende = l => l.length ? l[l.length - 1].y + l[l.length - 1].h : 0;
    const H = Math.max(ende(qPos), ende(kPos), ende(zPos)) + 8;
    const kpos = k => kPos.find(p => p.n === k);
    const zpos = z => zPos.find(p => p.n === z);
    const qpos = q => qPos.find(p => p.n === q);

    const farbeZiel = z => z === "Sparen & Investieren" ? "gut" : z === "Übrig" ? "uebrig" : z === "Rücklagen" ? "ruecklage" : (GRUPPEN_FARBE[z] || "grau-fest");
    const band = (xa, ya, xb, yb, h, cls, titel) => {
      const mx = (xa + xb) / 2;
      return `<path class="band ${cls}" d="M${xa},${ya} C${mx},${ya} ${mx},${yb} ${xb},${yb} L${xb},${yb + h} C${mx},${yb + h} ${mx},${ya + h} ${xa},${ya + h} Z"><title>${esc(titel)}</title></path>`;
    };

    // Bänder Quelle → Konto (gestapelt an beiden Enden)
    const offQ = new Map(), offKein = new Map(), offKaus = new Map(), offZ = new Map();
    const l1 = [...links1].filter(l => qSort.includes(l.q) && kpos(l.k))
      .sort((a, b) => qSort.indexOf(a.q) - qSort.indexOf(b.q) || kontenSort.indexOf(a.k) - kontenSort.indexOf(b.k));
    let svg = "";
    for (const l of l1) {
      const qp = qpos(l.q), kp = kpos(l.k), h = l.wert * skala;
      const ya = qp.y + (offQ.get(l.q) || 0), yb = kp.y + (offKein.get(l.k) || 0);
      offQ.set(l.q, (offQ.get(l.q) || 0) + h); offKein.set(l.k, (offKein.get(l.k) || 0) + h);
      svg += band(x0 + knB, ya, x1, yb, h, l.q.minus ? "f-schlecht" : "f-uebrig",
        `${l.q.name} → ${l.k}${l.via ? ` (Dauerauftrag vom ${l.via})` : ""}: ${Format.chf(l.wert)}`);
    }
    const l2 = [...links2].sort((a, b) => kontenSort.indexOf(a.k) - kontenSort.indexOf(b.k) || zSort.indexOf(a.z) - zSort.indexOf(b.z));
    for (const l of l2) {
      const kp = kpos(l.k), zp = zpos(l.z), h = l.wert * skala;
      if (!kp || !zp) continue;
      const ya = kp.y + (offKaus.get(l.k) || 0), yb = zp.y + (offZ.get(l.z) || 0);
      offKaus.set(l.k, (offKaus.get(l.k) || 0) + h); offZ.set(l.z, (offZ.get(l.z) || 0) + h);
      svg += band(x1 + knB, ya, x2, yb, h, `f-${farbeZiel(l.z)}`, `${l.k} → ${l.z}: ${Format.chf(l.wert)}`);
    }
    // Knoten + Beschriftung
    for (const p of qPos) {
      svg += `<rect class="knoten ${p.n.minus ? "f-schlecht" : "f-ein"}" x="${x0}" y="${p.y}" width="${knB}" height="${p.h}" rx="3"><title>${esc(p.n.name)} (${esc(p.n.konto)}): ${Format.chf(p.n.wert)}</title></rect>`;
      svg += `<text class="fluss-name" x="${x0 - 8}" y="${p.y + p.h / 2 - (p.h > 30 ? 7 : 0)}" text-anchor="end" dominant-baseline="middle">${esc(kuerze(p.n.name, schmal ? 10 : 20))}</text>`;
      if (p.h > 30) svg += `<text class="fluss-wert" x="${x0 - 8}" y="${p.y + p.h / 2 + 9}" text-anchor="end" dominant-baseline="middle">${Format.zahl(p.n.wert)}</text>`;
    }
    for (const p of kPos) {
      svg += `<rect class="knoten f-konto" x="${x1}" y="${p.y}" width="${knB}" height="${p.h}" rx="3"><title>${esc(p.n)}</title></rect>`;
      svg += `<text class="fluss-konto" x="${x1 + knB / 2}" y="${p.y - 7}" text-anchor="middle">${esc(kuerze(p.n, schmal ? 12 : 22))} · ${Format.zahl(kontoWert(p.n))}</text>`;
    }
    for (const p of zPos) {
      const w = zielSumme[p.n];
      svg += `<rect class="knoten f-${farbeZiel(p.n)}" x="${x2}" y="${p.y}" width="${knB}" height="${p.h}" rx="3"></rect>`;
      svg += p.h > 30
        ? `<text class="fluss-name" x="${x2 + knB + 8}" y="${p.y + p.h / 2 - 7}" dominant-baseline="middle">${esc(kuerze(p.n, schmal ? 13 : 26))}</text>
           <text class="fluss-wert" x="${x2 + knB + 8}" y="${p.y + p.h / 2 + 9}" dominant-baseline="middle">${Format.zahl(w)} · ${prozent(w)}</text>`
        : `<text class="fluss-name" x="${x2 + knB + 8}" y="${p.y + p.h / 2}" dominant-baseline="middle">${esc(kuerze(p.n, schmal ? 11 : 26))} <tspan class="fluss-wert">${prozent(w)}</tspan></text>`;
    }
    $("fluss").innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="xMinYMin meet">${svg}</svg>`;
  }

  function kuerze(t, n) { t = String(t); return t.length > n ? `${t.slice(0, n - 1)}…` : t; }

  // ---------- Ausgaben nach Bereich (2 Ebenen) ----------

  function gruppen() {
    const d = zustand.daten;
    const pm = d.proMonat[zustand.monat];
    const liste = window.Analyse.nachHauptgruppe(pm);
    const brutto = liste.reduce((s, g) => s + g.summe, 0);
    const ein = pm.einnahmen;
    $("gruppen-total").textContent = `Total ${Format.chf(brutto)}`;
    const max = liste.length ? liste[0].summe : 1;
    $("gruppen").innerHTML = liste.map(g => `
      <li>
        <details>
          <summary>
            <span class="icon-kreis f-bg-${GRUPPEN_FARBE[g.name] || "grau-fest"}">${icon(g.name)}</span>
            <span class="g-text">
              <span class="g-zeile"><span class="name">${esc(g.name)}</span><span class="betrag">${Format.chf(g.summe)}</span></span>
              <span class="spur" aria-hidden="true"><span class="fuellung f-${GRUPPEN_FARBE[g.name] || "grau-fest"}" data-breite="${Math.max(1, g.summe / max * 100).toFixed(1)}"></span></span>
              <span class="detail">${ein ? `${Math.round(g.summe / ein * 100)} % deines Einkommens` : ""}</span>
            </span>
          </summary>
          <ul class="unterliste">${g.kategorien.map(k => `<li><span>${esc(k.name)}${k.fix ? ' <em class="marke">fix</em>' : ""}</span><span>${Format.chf(k.betrag)}</span></li>`).join("")}</ul>
        </details>
      </li>`).join("") || '<li class="leer">Keine Ausgaben in diesem Monat.</li>';
    for (const f of $("gruppen").querySelectorAll("[data-breite]")) f.style.width = `${f.dataset.breite}%`;
  }

  // ---------- Vermögen ----------

  const ART_FARBE = { Konto: "s1", "Rücklage": "s3", Vorsorge: "s7", Investment: "s2", Kinder: "s5", Schulden: "s8", Andere: "grau-fest" };
  const ART_PLURAL = { Konto: "Konten", Investment: "Investments" };

  // Alle Vermögens-Erfassungen: aus dem Sheet + lokal erfasste (ohne Doppelte)
  // Eigene Zuordnung «Art» pro Konto (nur auf diesem Gerät)
  const SPEICHER_VM_ART = "finanzDashboard.vmArt.v1";
  const vmArt = speicherLesen(SPEICHER_VM_ART) || {};
  function mitEigenerArt(e) {
    const neu = vmArt[e.konto];
    if (!neu || neu === e.art) return e;
    const stand = neu === "Schulden" ? -Math.abs(e.stand) : e.art === "Schulden" ? Math.abs(e.stand) : e.stand;
    return { ...e, artExcel: e.art, art: neu, stand };
  }
  function alleVermoegen() {
    const roh = zustand.quelle?.beispiel ? zustand.vermoegen || []   // Beispiel nie mit echten Daten mischen
      : window.Analyse.vermoegenZusammenfuehren(zustand.vermoegen || [], zustand.vmLokal.eintraege);
    return roh.map(mitEigenerArt);
  }

  // Karte «Vermögen total» in der Übersicht (bezogen auf den gewählten Monat)
  function vermoegenKarten() {
    const V = window.Analyse.vermoegenBerechnen(alleVermoegen());
    const leer = !V.monate.length;
    $("vm-leer").hidden = !leer;
    $("vm-diagramm").hidden = leer;
    if (leer) {
      $("vm-total").textContent = "–";
      $("vm-delta").textContent = "";
      $("vm-stand").textContent = "";
      if (diagramme["chart-vermoegen"]) { diagramme["chart-vermoegen"].destroy(); delete diagramme["chart-vermoegen"]; }
      vermoegenAnsicht();
      return;
    }
    const passend = zustand.monat ? V.monate.filter(m => m <= zustand.monat) : V.monate;
    const m = passend.length ? passend[passend.length - 1] : V.monate[0];
    const vm = V.proMonat[m];
    const i = V.monate.indexOf(m);
    const vor = i > 0 ? V.proMonat[V.monate[i - 1]] : null;

    $("vm-total").textContent = Format.chf(vm.total);
    let delta = vor ? deltaText(vm) : "";
    if (vm.kinder) delta += `${delta ? " · " : ""}ohne Kinder ${Format.chf(vm.ohneKinder)}`;
    $("vm-delta").innerHTML = delta;
    $("vm-stand").textContent = vm.stichtag ? `Stand ${Format.datum(vm.stichtag)}` : `Stand ${Format.monat(m)}`;

    const bis = V.monate.indexOf(m);
    const bereich = V.monate.slice(Math.max(0, bis - 11), bis + 1);
    if (window.Chart) {
      const s1 = farbe("s1");
      const opt = grundOptionen();
      opt.scales.y.ticks.callback = v => Format.zahl(v);
      opt.scales.y.beginAtZero = false;
      opt.plugins.tooltip.callbacks = {
        title: items => Format.monat(bereich[items[0].dataIndex]),
        label: c => ` Vermögen total: ${Format.chf(c.raw)}`,
      };
      neu("chart-vermoegen", {
        type: "bar",
        data: {
          labels: bereich.map(Format.monatKurz),
          datasets: [{
            label: "Vermögen total", data: bereich.map(x => V.proMonat[x].total),
            backgroundColor: bereich.map((x, j) => j === bereich.length - 1 ? s1 : transparent(s1, 0.4)),
            borderRadius: 4, borderSkipped: "bottom", maxBarThickness: 36,
          }],
        },
        options: opt,
      });
    }
    vermoegenAnsicht();
  }

  // Veränderung zum Vormonat – nur über Konten, die in beiden Monaten vorkommen
  function deltaText(vm) {
    if (!vm || vm.veraenderung == null) return vm && vm.neueKonten ? `${vm.neueKonten} ${vm.neueKonten === 1 ? "Konto" : "Konten"} neu erfasst` : "";
    const diff = vm.veraenderung;
    let t = `<span class="${diff >= 0 ? "besser" : "schlechter"}">${diff >= 0 ? "▲ +" : "▼ −"}${Format.chf(Math.abs(diff))}</span> seit Vormonat`;
    if (vm.neueKonten) t += ` <span class="leise">(${vm.neueKonten} ${vm.neueKonten === 1 ? "Konto" : "Konten"} neu erfasst, nicht mitgerechnet)</span>`;
    return t;
  }

  // Ansicht «Vermögen» (immer der neuste Stichtag)
  $("v-konten").addEventListener("change", e => {
    const sel = e.target.closest("select[data-vm-art]");
    if (!sel) return;
    const konto = sel.dataset.vmArt;
    // Ursprüngliche Art (aus Excel/Erfassung) ermitteln, um «zurück» zu erkennen
    const roh = zustand.quelle?.beispiel ? zustand.vermoegen || [] : window.Analyse.vermoegenZusammenfuehren(zustand.vermoegen || [], zustand.vmLokal.eintraege);
    const orig = [...roh].filter(x => x.konto === konto).sort((a, b) => b.datum.localeCompare(a.datum))[0]?.art;
    if (sel.value === orig) delete vmArt[konto]; else vmArt[konto] = sel.value;
    speicherSchreiben(SPEICHER_VM_ART, vmArt);
    vermoegenAnsicht();
    vermoegenKarten();
    melde(`✓ «${konto}» steht jetzt unter «${sel.value}».`);
  });

  const artWahl = k => `<select data-vm-art="${esc(k.konto)}" aria-label="Art von ${esc(k.konto)}">${window.Analyse.ARTEN.map(a => `<option${a === k.art ? " selected" : ""}>${esc(a)}</option>`).join("")}</select>${vmArt[k.konto] ? ' <em class="marke">angepasst</em>' : ""}`;

  function vermoegenAnsicht() {
    const A = window.Analyse;
    const V = A.vermoegenBerechnen(alleVermoegen());
    const leer = !V.monate.length;
    $("v-leer").hidden = !leer;
    for (const id of ["karte-verteilung", "karte-invest"]) $(id).hidden = leer;
    $("karte-pikett").hidden = zustand.quelle?.beispiel || !zustand.vmLokal.pikett.length;
    kopierKnopfText();
    pikettListe();
    if (leer) {
      $("v-total").textContent = "–";
      for (const id of ["v-delta", "v-teile", "v-stichtag", "v-konten-stand"]) $(id).textContent = "";
      $("v-uebernommen").hidden = true;
      $("v-konten").innerHTML = "";
      if (diagramme["chart-v-verlauf"]) { diagramme["chart-v-verlauf"].destroy(); delete diagramme["chart-v-verlauf"]; }
      return;
    }
    const m = V.monate[V.monate.length - 1];
    const vm = V.proMonat[m];
    const vor = V.monate.length > 1 ? V.proMonat[V.monate[V.monate.length - 2]] : null;

    $("v-total").textContent = Format.chf(vm.total);
    $("v-delta").innerHTML = vor ? deltaText(vm) : "";
    $("v-teile").textContent = vm.kinder ? `ohne Kinder ${Format.chf(vm.ohneKinder)} · davon Kinder ${Format.chf(vm.kinder)}` : "";
    $("v-stichtag").textContent = `Stichtag ${Format.datum(vm.stichtag || `${m}-${STICHTAG_TAG}`)}`;
    $("v-uebernommen").hidden = !vm.uebernommen;
    $("v-uebernommen").textContent = vm.uebernommen
      ? `${vm.uebernommen} ${vm.uebernommen === 1 ? "Konto ist" : "Konten sind"} an diesem Stichtag nicht erfasst – fürs Total wird der letzte bekannte Stand verwendet (in der Tabelle markiert).` : "";

    // Summe pro Art (mit den Konten darunter)
    const gruppen = A.ARTEN.map(art => [art, vm.konten.filter(k => k.art === art).sort((a, b) => Math.abs(b.stand) - Math.abs(a.stand))])
      .filter(([, k]) => k.length);
    const maxAbs = Math.max(1, ...vm.konten.map(k => Math.abs(k.stand)));
    $("verteilung-stand").textContent = vm.stichtag ? Format.datum(vm.stichtag) : "";
    $("verteilung").innerHTML = gruppen.map(([art, konten]) => {
      const summe = konten.reduce((s, k) => s + k.stand, 0);
      return `<div class="gruppe ${art === "Schulden" ? "schulden" : ""} ${art === "Kinder" ? "kinder" : ""}">
        <div class="gruppe-kopf"><strong><i class="punkt f-${ART_FARBE[art]}"></i> ${esc(ART_PLURAL[art] || art)}</strong><span>${Format.chf(summe)}</span></div>
        <ul class="balken">${konten.map(k => `<li>
          <span class="name">${esc(k.konto)}${k.uebernommen ? ' <em class="marke">alt</em>' : ""}</span><span class="betrag">${Format.chf(k.stand)}</span>
          <div class="spur" aria-hidden="true"><div class="fuellung f-${ART_FARBE[art]}" data-breite="${Math.max(1, Math.abs(k.stand) / maxAbs * 100).toFixed(1)}"></div></div>
        </li>`).join("")}</ul>
      </div>`;
    }).join("");
    for (const f of $("verteilung").querySelectorAll("[data-breite]")) f.style.width = `${f.dataset.breite}%`;

    // Investments & Vorsorge: Gewinn, sobald «Eingezahlt» erfasst ist
    const inv = vm.konten.filter(k => k.art === "Investment" || k.art === "Vorsorge");
    $("karte-invest").hidden = !inv.length;
    // Nur Konten mit «Eingezahlt» zeigen – die Stände stehen schon links unter «Summe pro Art»
    const mitEin = inv.filter(k => k.eingezahlt);
    const ohneEin = inv.filter(k => !k.eingezahlt);
    const maxI = Math.max(1, ...mitEin.map(k => Math.max(k.stand, k.eingezahlt)));
    $("invest-ohne").hidden = !ohneEin.length;
    $("karte-invest").querySelector(".legende").hidden = !mitEin.length;
    $("invest-ohne").innerHTML = ohneEin.length
      ? `${mitEin.length ? "Noch ohne" : "Sobald du bei der Erfassung"} «Eingezahlt»${mitEin.length ? ": " : " einträgst, wie viel du einbezahlt hast, siehst du hier den Gewinn. Fehlt bei: "}${ohneEin.map(k => esc(k.konto)).join(", ")}.` : "";
    $("invest").innerHTML = mitEin.map(k => {
      const gewinn = k.stand - k.eingezahlt;
      const prozent = gewinn / k.eingezahlt;
      return `<li>
        <div class="invest-kopf"><span class="name">${esc(k.konto)}</span>
          <span class="${gewinn >= 0 ? "besser" : "schlechter"}">${gewinn >= 0 ? "+" : "−"}${Format.chf(Math.abs(gewinn))} (${gewinn >= 0 ? "+" : "−"}${Format.prozent(Math.abs(prozent))})</span></div>
        <div class="spur duenn"><div class="fuellung grau" data-breite="${(k.eingezahlt / maxI * 100).toFixed(1)}"></div></div>
        <div class="spur duenn"><div class="fuellung" data-breite="${(Math.max(0, k.stand) / maxI * 100).toFixed(1)}"></div></div>
        <div class="detail">eingezahlt ${Format.chf(k.eingezahlt)} · heute ${Format.chf(k.stand)}</div>
      </li>`;
    }).join("");
    for (const f of $("invest").querySelectorAll("[data-breite]")) f.style.width = `${f.dataset.breite}%`;
    void mitEin;

    // Tabelle pro Konto
    $("v-konten-stand").textContent = vm.stichtag ? Format.datum(vm.stichtag) : "";
    const reihenfolge = k => A.ARTEN.indexOf(k.art);
    $("v-konten").innerHTML = [...vm.konten].sort((a, b) => reihenfolge(a) - reihenfolge(b) || b.stand - a.stand).map(k => `
      <tr class="${k.uebernommen ? "alt" : ""}">
        <td>${esc(k.konto)}${k.uebernommen ? `<span class="unterzeile-immer">nicht erfasst – Stand vom ${Format.datum(k.datum)}</span>` : ""}${k.notiz ? `<span class="notiz">${esc(k.notiz)}</span>` : ""}
          <span class="v-art-schmal">${artWahl(k)}</span></td>
        <td class="v-art"><i class="punkt f-${ART_FARBE[k.art]}"></i>
${artWahl(k)}</td>
        <td class="zahl">${Format.betrag(k.stand)}</td>
        <td class="zahl">${k.veraenderung == null ? "–" : `<span class="${k.veraenderung >= 0 ? "plus" : "minus"}">${k.veraenderung >= 0 ? "+" : "−"}${Format.betrag(Math.abs(k.veraenderung))}</span>`}</td>
        <td class="zahl">${k.gewinn == null ? "" : `<span class="${k.gewinn >= 0 ? "plus" : "minus"}">${k.gewinn >= 0 ? "+" : "−"}${Format.betrag(Math.abs(k.gewinn))}</span>`}</td>
      </tr>`).join("") + `<tr class="summe"><td>Total</td><td></td><td class="zahl">${Format.betrag(vm.total)}</td><td class="zahl">${vm.veraenderung != null ? `${vm.veraenderung >= 0 ? "+" : "−"}${Format.betrag(Math.abs(vm.veraenderung))}` : "–"}</td><td></td></tr>`;

    // Verlauf: gestapelte Balken pro Art + Linie Total (eine Achse, CHF)
    if (!window.Chart) return;
    const bereich = verlaufBereich(V);
    if (!bereich.length) {
      if (diagramme["chart-v-verlauf"]) { diagramme["chart-v-verlauf"].destroy(); delete diagramme["chart-v-verlauf"]; }
      return;
    }
    const arten = A.ARTEN.filter(art => bereich.some(x => V.proMonat[x].nachArt[art]));
    $("v-legende").innerHTML = arten.map(art => `<span><i class="punkt f-${ART_FARBE[art]}"></i>${esc(ART_PLURAL[art] || art)}</span>`).join("")
      + '<span><i class="linie s-text"></i>Total</span>';
    const opt = grundOptionen();
    opt.scales.x.stacked = true;
    opt.scales.y.stacked = true;
    opt.scales.y.ticks.callback = v => Format.zahl(v);
    // Achse nur so weit unter 0, wie die Schulden wirklich reichen
    const minus = Math.min(0, ...bereich.map(x => Object.values(V.proMonat[x].nachArt).filter(v => v < 0).reduce((s, v) => s + v, 0)));
    opt.scales.y.min = minus < 0 ? Math.floor(minus * 1.15 / 500) * 500 : 0;
    opt.scales.y.ticks.maxTicksLimit = 7;
    opt.plugins.tooltip.callbacks = {
      title: items => Format.monat(bereich[items[0].dataIndex]),
      label: c => c.raw ? ` ${c.dataset.label}: ${Format.chf(c.raw)}` : null,
    };
    neu("chart-v-verlauf", {
      type: "bar",
      data: {
        labels: bereich.map(Format.monatKurz),
        datasets: [
          ...arten.map(art => ({
            label: ART_PLURAL[art] || art, stack: "a",
            data: bereich.map(x => V.proMonat[x].nachArt[art] || 0),
            backgroundColor: farbe(ART_FARBE[art]), borderColor: farbe("flaeche"), borderWidth: 1,
            maxBarThickness: 36, order: 2,
          })),
          { type: "line", label: "Total", data: bereich.map(x => V.proMonat[x].total), borderColor: farbe("text"),
            backgroundColor: farbe("text"), borderWidth: 2, pointRadius: 3, pointBackgroundColor: farbe("text"), tension: 0.2, order: 1 },
        ],
      },
      options: opt,
    });
  }

  // Zeitraum-Filter für den Verlauf (gemerkt auf diesem Gerät)
  const SPEICHER_VERLAUF = "finanzDashboard.vmVerlauf.v1";
  const verlaufEinst = { zr: "alle", ab: "auto", ...(speicherLesen(SPEICHER_VERLAUF) || {}) };
  // Automatischer Start: erster Monat, in dem mindestens die Hälfte der heutigen Konten erfasst ist
  function autoStart(V) {
    const letzte = V.proMonat[V.monate[V.monate.length - 1]];
    const n = letzte.konten.filter(k => !k.uebernommen).length;
    return V.monate.find(m => V.proMonat[m].konten.filter(k => !k.uebernommen).length >= Math.max(1, n / 2)) || V.monate[0];
  }
  function verlaufBereich(V) {
    const auto = autoStart(V);
    const ab = verlaufEinst.ab !== "auto" && V.monate.includes(verlaufEinst.ab) ? verlaufEinst.ab : auto;
    $("v-ab").innerHTML = `<option value="auto">Automatisch (${Format.monatKurz(auto)})</option>`
      + V.monate.map(m => `<option value="${m}">${Format.monatKurz(m)}</option>`).join("");
    $("v-ab").value = verlaufEinst.ab !== "auto" && V.monate.includes(verlaufEinst.ab) ? verlaufEinst.ab : "auto";
    let liste = V.monate.filter(m => m >= ab);
    const zr = verlaufEinst.zr;
    if (zr === "ytd") { const jahr = V.monate[V.monate.length - 1].slice(0, 4); liste = liste.filter(m => m.startsWith(jahr)); }
    else if (zr !== "alle") liste = liste.slice(-Number(zr));
    for (const b of $("v-zeitraum").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.zr === zr));
    // Veränderung im gewählten Zeitraum
    const d = $("v-zr-delta");
    if (liste.length > 1) {
      const von = V.proMonat[liste[0]].total, bis = V.proMonat[liste[liste.length - 1]].total, diff = bis - von;
      d.innerHTML = `<strong class="${diff >= 0 ? "besser" : "schlechter"}">${diff >= 0 ? "+" : "−"}${Format.chf(Math.abs(diff))}${von > 0 ? ` (${diff >= 0 ? "+" : "−"}${Format.prozent(Math.abs(diff / von))})` : ""}</strong> seit ${Format.monat(liste[0])}`;
    } else d.textContent = liste.length ? "Für diesen Zeitraum gibt es erst einen Monat." : "Keine Werte in diesem Zeitraum.";
    return liste;
  }
  $("v-zeitraum").addEventListener("click", e => {
    const b = e.target.closest("[data-zr]"); if (!b) return;
    verlaufEinst.zr = b.dataset.zr; speicherSchreiben(SPEICHER_VERLAUF, verlaufEinst); vermoegenAnsicht();
  });
  $("v-ab").addEventListener("change", e => {
    verlaufEinst.ab = e.target.value; speicherSchreiben(SPEICHER_VERLAUF, verlaufEinst); vermoegenAnsicht();
  });

  function pikettListe() {
    const liste = [...zustand.vmLokal.pikett].sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 12);
    $("v-pikett").innerHTML = liste.map(p => `<li><span>${Format.monat(p.datum.slice(0, 7))} · ${p.anzahl ?? "?"} ${p.anzahl === 1 ? "Dienst" : "Dienste"}${p.aufKK ? " · auf KK überwiesen" : " · noch nicht auf KK"}</span><span>${Format.chf(p.betrag)}</span></li>`).join("");
  }

  // ---------- Erfassung vom 27. ----------

  const ISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  // Stichtag: der 27. des laufenden Monats (STICHTAG_TAG, oben definiert)
  const stichtagMonat = () => {
    const h = new Date();
    return ISO(new Date(h.getFullYear(), h.getMonth(), STICHTAG_TAG));
  };

  // Kontenliste fürs Formular: alle bekannten Konten (aus Sheet + lokal + selbst hinzugefügt), nach Art sortiert
  function bekannteKonten() {
    const A = window.Analyse;
    const karte = new Map();
    for (const e of [...alleVermoegen()].sort((a, b) => a.datum.localeCompare(b.datum))) karte.set(e.konto, e.art);
    for (const k of zustand.vmLokal.konten) if (!karte.has(k.konto)) karte.set(k.konto, k.art);
    return [...karte.entries()].map(([konto, art]) => ({ konto, art }))
      .sort((a, b) => A.ARTEN.indexOf(a.art) - A.ARTEN.indexOf(b.art));
  }

  function erfassungZeile(k) {
    const mitEin = k.art === "Vorsorge" || k.art === "Investment";
    return `<div class="erf-zeile" data-konto="${esc(k.konto)}" data-art="${esc(k.art)}">
      <div class="erf-name"><i class="punkt f-${ART_FARBE[k.art] || "grau-fest"}"></i><span>${esc(k.konto)}</span><small>${esc(k.art)}</small></div>
      <label><span>Stand CHF</span><input type="text" inputmode="decimal" class="erf-stand" placeholder="–" autocomplete="off"></label>
      ${mitEin ? '<label><span>Eingezahlt CHF</span><input type="text" inputmode="decimal" class="erf-ein" placeholder="optional" autocomplete="off"></label>' : ''}
      <label class="erf-notiz"><span>Notiz</span><input type="text" class="erf-notiz-feld" placeholder="optional" autocomplete="off"></label>
    </div>`;
  }

  function oeffneErfassung() {
    if (zustand.quelle?.beispiel) {
      melde("Bei den Beispieldaten kann nichts erfasst werden. Lade zuerst dein Sheet oder tippe auf der Startseite auf «Nur Vermögen erfassen».", true);
      return;
    }
    $("erf-datum").value = stichtagMonat();
    const konten = bekannteKonten();
    $("erf-liste").innerHTML = konten.length ? konten.map(erfassungZeile).join("")
      : '<p class="klein-hinweis">Noch keine Konten bekannt. Füge zuerst deine Startdaten ein («Daten einfügen») oder lade dein Sheet – oder lege unten Konten an.</p>';
    for (const id of ["erf-p-anzahl", "erf-p-betrag"]) $(id).value = "";
    $("erf-p-kk").checked = false;
    $("erf-meldung").hidden = true;
    $("dlg-erfassung").showModal();
  }

  function speichereErfassung() {
    const A = window.Analyse;
    const datum = $("erf-datum").value;
    if (!datum) return;
    const vorhanden = new Set(alleVermoegen().map(A.vmSchluessel));
    const neu = [], uebersprungen = [], fehler = [];
    for (const z of $("erf-liste").querySelectorAll(".erf-zeile")) {
      const stand = z.querySelector(".erf-stand").value.trim();
      if (!stand) continue;                                  // leer = nicht erfasst
      const e = A.vermoegenEintrag({
        datum, konto: z.dataset.konto, art: z.dataset.art, stand,
        eingezahlt: z.querySelector(".erf-ein")?.value.trim() || "",
        notiz: z.querySelector(".erf-notiz-feld").value,
      });
      if (!e) { fehler.push(z.dataset.konto); continue; }
      if (vorhanden.has(A.vmSchluessel(e))) { uebersprungen.push(e.konto); continue; }  // nie überschreiben
      neu.push(e);
    }
    if (fehler.length) {
      $("erf-meldung").textContent = `Bitte prüfen (keine gültige Zahl): ${fehler.join(", ")}`;
      $("erf-meldung").hidden = false;
      return;
    }
    // Pikett
    let pikett = null;
    const betrag = A.zuBetrag($("erf-p-betrag").value);
    const anzahl = $("erf-p-anzahl").value === "" ? null : Number($("erf-p-anzahl").value);
    if (betrag || anzahl) {
      const schon = zustand.vmLokal.pikett.some(p => p.datum.slice(0, 7) === datum.slice(0, 7));
      if (schon) uebersprungen.push("Pikett (für diesen Monat schon erfasst)");
      else pikett = { datum, anzahl, betrag: Math.abs(betrag || 0), aufKK: $("erf-p-kk").checked };
    }
    if (!neu.length && !pikett) {
      $("erf-meldung").textContent = uebersprungen.length
        ? `Nichts Neues gespeichert – für diesen Stichtag gibt es schon Werte: ${uebersprungen.join(", ")}.`
        : "Es wurde nichts eingetragen.";
      $("erf-meldung").hidden = false;
      return;
    }
    zustand.vmLokal.eintraege.push(...neu);
    if (pikett) zustand.vmLokal.pikett.push(pikett);
    speichereVmLokal();
    const text = vermoegenTSV(neu);
    const kopiert = neu.length && navigator.clipboard && window.isSecureContext
      ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false);
    $("dlg-erfassung").close();
    nachVermoegenAenderung();
    const info = `${neu.length} ${neu.length === 1 ? "Wert" : "Werte"} gespeichert${pikett ? " + Pikett" : ""}.` +
      (uebersprungen.length ? ` Nicht überschrieben: ${uebersprungen.join(", ")}.` : "");
    kopiert.then(ok => {
      if (ok) markiereKopiert(neu);
      zeigeKopieren(neu, pikett ? [pikett] : [], info, ok);
    });
  }

  // ---------- Daten einfügen ----------

  function importiereText() {
    const A = window.Analyse;
    const r = A.vermoegenAusText($("imp-text").value);
    const vorhanden = new Set(alleVermoegen().map(A.vmSchluessel));
    const neu = r.eintraege.filter(e => !vorhanden.has(A.vmSchluessel(e)) && (vorhanden.add(A.vmSchluessel(e)), true));
    const doppelt = r.eintraege.length - neu.length;
    if (!neu.length) {
      $("imp-meldung").textContent = r.eintraege.length ? `Alle ${doppelt} Zeilen sind schon vorhanden – nichts überschrieben.`
        : "Keine gültigen Zeilen gefunden. Erwartet: Stichtag · Konto / Anlage · Art · Stand CHF · Eingezahlt CHF · Notiz";
      $("imp-meldung").hidden = false;
      return;
    }
    zustand.vmLokal.eintraege.push(...neu);
    speichereVmLokal();
    $("dlg-import").close();
    $("imp-text").value = "";
    nachVermoegenAenderung();
    const teile = [`${neu.length} Vermögenswerte eingefügt.`];
    if (doppelt) teile.push(`${doppelt} schon vorhanden (nicht überschrieben).`);
    if (r.fehler.length) teile.push(`Zeilen ignoriert (unlesbar): ${r.fehler.join(", ")}.`);
    melde(teile.join(" "));
  }

  // ---------- Für Excel kopieren ----------

  const zahlSheet = v => v == null ? "" : (Math.round(v * 100) / 100).toFixed(2);
  function vermoegenTSV(liste) {
    return liste.map(e => [Format.datum(e.datum), e.konto, e.art, zahlSheet(e.stand), zahlSheet(e.eingezahlt), e.notiz || ""].join("\t")).join("\n");
  }
  function pikettTSV(liste) {
    return liste.map(p => [Format.datum(p.datum), "Pikett-Entschädigung", "Pikett", zahlSheet(p.betrag), "Privat",
      `${p.anzahl ?? "?"} Dienste · auf Kreditkarte überwiesen: ${p.aufKK ? "ja" : "nein"}`].join("\t")).join("\n");
  }
  // Noch nicht ins Excel kopierte Erfassungen (was schon im geladenen Excel steht, zählt als kopiert)
  function offeneErfassungen() {
    const A = window.Analyse;
    const imExcel = new Set((zustand.vermoegen || []).map(A.vmSchluessel));
    const pikettImExcel = m => zustand.buchungen.some(b => b.quelle === "sheet" && b.einnahme && /pikett/i.test(b.kategorieDatei) && b.datum.slice(0, 7) === m);
    return {
      eintraege: zustand.vmLokal.eintraege.filter(e => !e.kopiert && !imExcel.has(A.vmSchluessel(e))).sort((a, b) => a.datum.localeCompare(b.datum)),
      pikett: zustand.vmLokal.pikett.filter(p => !p.kopiert && !pikettImExcel(p.datum.slice(0, 7))).sort((a, b) => a.datum.localeCompare(b.datum)),
    };
  }

  function kopierKnopfText() {
    const o = offeneErfassungen();
    const n = o.eintraege.length + o.pikett.length;
    $("v-kopieren-alle").textContent = n ? `Für Excel kopieren (${n} neu)` : "Für Excel kopieren";
    $("v-kopieren-alle").classList.toggle("knopf-hinweis", n > 0);
  }

  function markiereKopiert(liste) {
    for (const e of liste) e.kopiert = true;
    speichereVmLokal();
    kopierKnopfText();
  }

  // Text in die Zwischenablage (mit Rückfall für ältere Browser)
  function inZwischenablage(text, feld) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, () => false);
    try { feld.select(); return Promise.resolve(document.execCommand("copy")); } catch { return Promise.resolve(false); }
  }

  function zeigeKopieren(eintraege, pikett, info, autoKopiert = false) {
    zustand.kopierListe = { eintraege, pikett };
    $("kop-info").textContent = `${info ? `${info} ` : ""}${autoKopiert
      ? "✓ Die Vermögenszeilen sind schon kopiert – öffne dein Excel, Blatt «Vermögen», tippe in Spalte A auf die erste leere Zeile und füge ein."
      : "Kopieren und im Excel in die erste leere Zeile (Spalte A) einfügen."}`;
    $("kop-vermoegen").value = vermoegenTSV(eintraege);
    $("kop-pikett").value = pikettTSV(pikett);
    $("kop-pikett-block").hidden = !pikett.length;
    $("kop-vermoegen").closest("form").querySelector('[data-kopiere="kop-vermoegen"]').textContent = autoKopiert ? "Kopiert ✓ (nochmals)" : "Kopieren";
    $("dlg-kopieren").showModal();
  }

  // ---------- Lokaler Speicher (Vermögen + Pikett) ----------

  const SPEICHER_VM = "finanzDashboard.vermoegenLokal.v1";
  function speichereVmLokal() {
    if (!speicherSchreiben(SPEICHER_VM, zustand.vmLokal)) {
      melde("Achtung: Die Erfassung konnte auf diesem Gerät nicht gespeichert werden (privates Surfen?). Bitte jetzt «Für Excel kopieren» nutzen.", true);
    }
  }

  // Nach jeder Änderung: alles neu rechnen (Pikett zählt als Einnahme)
  function nachVermoegenAenderung() {
    if (!zustand.quelle) zustand.quelle = { beispiel: false, geladenAm: new Date().toISOString() };
    setzeBuchungen(zustand.buchungen, !zustand.monat);
  }

  // Pikett-Erfassungen als Einnahme (wenn das Sheet für den Monat nicht schon Pikett enthält)
  function pikettBuchungen(buchungen) {
    if (zustand.quelle?.beispiel) return [];
    return zustand.vmLokal.pikett.filter(p => p.betrag > 0 && !buchungen.some(b =>
      b.einnahme && /pikett/i.test(`${b.kategorieDatei} ${b.beschreibung}`) && b.datum.slice(0, 7) === p.datum.slice(0, 7)))
      .map(p => ({
        datum: p.datum, beschreibung: "Pikett-Entschädigung", kategorieDatei: "Pikett", zahlungsmittelDatei: "",
        notiz: `${p.anzahl ?? "?"} Dienste${p.aufKK ? " · auf Kreditkarte überwiesen" : ""}`,
        konto: "Privat", einnahme: p.betrag, ausgabe: 0, saldo: null, quelle: "pikett", nr: 1e6,
      }));
  }

  // Sind nur Vermögenswerte geladen (keine Buchungen, keine Fixkosten, kein Pikett)?
  function nurVermoegenGeladen() {
    return !zustand.quelle?.beispiel && !zustand.buchungen.length && !zustand.fixkosten.length
      && !(zustand.vmLokal.pikett || []).length && !handEintraege().length;
  }

  // ---------- Ansicht «Fixkosten» ----------

  const SPEICHER_FIXMARKEN = "finanzDashboard.fixMarken.v1";
  const fixMarken = speicherLesen(SPEICHER_FIXMARKEN) || {};
  const fixSchluessel = f => `${f.schluessel || `${f.posten}|${f.gruppe}`}|${f.kontoExcel || f.konto}`;
  const RHYTHMUS_KURZ = h => h >= 12 ? "monatlich" : h === 4 ? "vierteljährlich" : h === 2 ? "halbjährlich" : h === 1 ? "jährlich" : h < 1 ? `alle ${Math.round(1 / h)} Jahre` : `${h}× pro Jahr`;

  // Durchschnitt der letzten 3 abgeschlossenen Monate (Basis für Anteil am Einkommen und Sparquote)
  function basisMonate() {
    const d = zustand.daten;
    if (!d) return null;
    const jetzt = new Date().toISOString().slice(0, 7);
    let m = d.monate.filter(x => x < jetzt);
    if (!m.length) m = d.monate;
    m = m.slice(-3);
    const s = m.reduce((a, x) => ({ ein: a.ein + d.proMonat[x].einnahmen, aus: a.aus + d.proMonat[x].ausgaben }), { ein: 0, aus: 0 });
    return { monate: m, einnahmen: s.ein / m.length, ausgaben: s.aus / m.length };
  }

  const MONAT_NAMEN = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  const offeneFaellig = new Set();

  function naechsterMonat() {
    const h = new Date();
    const d = new Date(h.getFullYear(), h.getMonth() + 1, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  // Abgleich der Fixkosten mit den geladenen Auszügen (Schritt 3)
  function fixAbgleichKarte() {
    const ab = zustand.fixAbgleich;
    const karte = $("fx-abgleich-karte");
    karte.hidden = !ab || !ab.treffer.length;
    if (karte.hidden) return;
    const neueste = [...ab.aenderungen].sort((a, b) => (a.datum < b.datum ? 1 : -1));
    const geaendert = [];
    const gesehen = new Set();
    for (const x of neueste) if (!gesehen.has(x.schluessel)) { gesehen.add(x.schluessel); geaendert.push(x); }   // je Posten nur die neueste
    const fehlend = [...ab.fehlend].sort((a, b) => (a.monat < b.monat ? 1 : -1)).slice(0, 12);
    const posten = new Set(ab.treffer.map(t => t.schluessel)).size;
    $("fx-abgleich-info").textContent = `${ab.treffer.length} ${ab.treffer.length === 1 ? "Buchung" : "Buchungen"} aus deinen Auszügen passen zu ${posten} ${posten === 1 ? "Posten" : "Posten"}. Sie zählen als Fixkosten, nicht zusätzlich als variable Ausgabe.`;
    $("fx-abgleich").innerHTML =
      (geaendert.length ? `<h3 class="unter-titel">Betrag geändert</h3><ul class="kurzliste">${geaendert.map(x =>
        `<li><span>${esc(x.posten)} · ${Format.datum(x.datum)}</span><span>${Format.chf(x.erwartet)} → <strong>${Format.chf(x.betrag)}</strong></span></li>`).join("")}</ul>` : "")
      + (fehlend.length ? `<h3 class="unter-titel">Fehlt im Auszug</h3><ul class="kurzliste">${fehlend.map(x =>
        `<li><span>${esc(x.posten)} · ${Format.monat(x.monat)}</span><span>${Format.chf(x.erwartet)}</span></li>`).join("")}</ul>` : "")
      + (!geaendert.length && !fehlend.length ? `<p class="hinweis">Alles wie erwartet: keine geänderten Beträge, nichts fehlt.</p>` : "");
  }

  function fixkostenAnsicht() {
    const A = window.Analyse;
    const opt = fixOptionen();
    const nicht = String(zustand.einst.umbuchungen || "").split(",").map(w => w.trim().toLowerCase()).filter(Boolean);
    const alleMitGekuendigt = fixEff();
    const heuteM = new Date().toISOString().slice(0, 7);
    const alle = alleMitGekuendigt.filter(f => !f.gekuendigtAb || f.gekuendigtAb > heuteM);
    const gekuendigt = alleMitGekuendigt.filter(f => f.gekuendigtAb && A.fixArtGenau(f, opt) === "ausgabe")
      .map(f => ({ ...f, jahr: f.betrag * f.haeufigkeit }));
    // Haushalts-Fixkosten: echte Ausgaben, ohne «nicht mitzählen» (z.B. Geschäftliches)
    const posten = alle.filter(f => A.fixArtGenau(f, opt) === "ausgabe" && !nicht.includes(String(f.gruppe).toLowerCase()))
      .map(f => ({ ...f, jahr: f.betrag * f.haeufigkeit, marke: fixMarken[fixSchluessel(f)] || "" }))
      .sort((a, b) => b.jahr - a.jahr);
    const leer = !posten.length;
    $("fx-leer").hidden = !leer;
    for (const el of $("ansicht-fixkosten").querySelectorAll("article:not(#fx-leer)")) el.hidden = leer;
    if (leer) return;

    const proMonat = posten.reduce((s, f) => s + f.proMonat, 0);
    const basis = basisMonate();
    $("fx-monat").textContent = Format.chf(proMonat);
    $("fx-jahr").textContent = `= ${Format.chf(proMonat * 12)} pro Jahr · ${posten.length} Posten`;
    const weitere = [];
    let sparen = 0, ruecklagen = 0, geschaeft = 0;
    for (const f of alle) {
      const art = A.fixArtGenau(f, opt);
      if (art === "sparen") sparen += f.proMonat;
      else if (art === "ruecklage") ruecklagen += f.proMonat;
      else if (art === "ausgabe" && nicht.includes(String(f.gruppe).toLowerCase())) geschaeft += f.proMonat;
    }
    if (sparen) weitere.push(`Sparen ${Format.chf(sparen)}`);
    if (ruecklagen) weitere.push(`Rücklagen ${Format.chf(ruecklagen)}`);
    if (geschaeft) weitere.push(`nicht mitgezählt (z.B. Geschäftliches) ${Format.chf(geschaeft)}`);
    $("fx-ausserdem").textContent = weitere.length ? `Nicht enthalten, pro Monat: ${weitere.join(" · ")}` : "";

    // Anteil am Einkommen
    if (basis && basis.einnahmen > 0) {
      const anteil = proMonat / basis.einnahmen;
      $("fx-anteil").innerHTML = `<div class="ring" data-anteil="${Math.min(100, anteil * 100).toFixed(1)}"><span>${Math.round(anteil * 100)} %</span></div>
        <p>deines Einkommens<br><small>Ø ${basis.monate.length} ${basis.monate.length === 1 ? "Monat" : "Monate"}: ${Format.chf(basis.einnahmen)}</small></p>`;
      const ring = $("fx-anteil").querySelector(".ring");
      ring.style.setProperty("--anteil", `${ring.dataset.anteil}%`);
    } else $("fx-anteil").innerHTML = "";

    // Sparpotenzial aus den Markierungen
    const kuendigen = posten.filter(f => f.marke === "kuendigen");
    const pruefen = posten.filter(f => f.marke === "pruefen");
    const sumJahr = l => l.reduce((s, f) => s + f.jahr, 0);
    const gekuendigtJahr = gekuendigt.reduce((s, f) => s + f.jahr, 0);
    if (kuendigen.length || pruefen.length) {
      const plus = sumJahr(kuendigen);
      let quote = "";
      if (basis && basis.einnahmen > 0) {
        const alt = (basis.einnahmen - basis.ausgaben) / basis.einnahmen;
        const neu = (basis.einnahmen - basis.ausgaben + plus / 12) / basis.einnahmen;
        quote = ` · Sparquote <strong>${Format.prozent(alt)} → ${Format.prozent(neu)}</strong>`;
      }
      $("fx-potenzial").innerHTML = `
        ${kuendigen.length ? `<div class="fx-pot gut">${ICONS.gut}<div><strong>Wenn du ${kuendigen.length} Posten kündigst: + ${Format.chf(plus)} pro Jahr</strong>
          <span>= ${Format.chf(plus / 12)} pro Monat${quote}</span></div></div>` : ""}
        ${pruefen.length ? `<div class="fx-pot">${ICONS.info}<div><strong>${pruefen.length} ${pruefen.length === 1 ? "Posten" : "Posten"} zum Prüfen: ${Format.chf(sumJahr(pruefen))} pro Jahr</strong>
          <span>${pruefen.slice(0, 4).map(f => esc(f.posten)).join(", ")}${pruefen.length > 4 ? " …" : ""}</span></div></div>` : ""}`;
    } else {
      $("fx-potenzial").innerHTML = '<p class="hinweis">Tipp: Markiere unten Posten mit «Prüfen» oder «Kündigen», dann siehst du hier dein Sparpotenzial.</p>';
    }

    // Nach Gruppe (pro Jahr)
    const gruppen = {};
    for (const f of posten) gruppen[f.gruppe] = (gruppen[f.gruppe] || 0) + f.jahr;
    const gl = Object.entries(gruppen).sort((a, b) => b[1] - a[1]);
    balkenliste($("fx-gruppen"), gl, sumJahr(posten) || 1, g => ` · ${Format.chf(gruppen[g] / 12)}/Monat`);
    for (const d of $("fx-gruppen").querySelectorAll(".detail")) d.innerHTML = d.innerHTML.replace("der Ausgaben", "der Fixkosten");

    // Kleine Posten
    const abos = posten.filter(f => /abo|telefon|streaming|internet|handy/i.test(`${f.gruppe} ${f.posten}`));
    const klein = posten.filter(f => f.proMonat < 30);
    $("fx-klein").innerHTML = `
      ${abos.length ? `<div class="fx-zahl"><strong>${abos.length} Abos & Telefon</strong><span>${Format.chf(sumJahr(abos))} pro Jahr</span></div>` : ""}
      <div class="fx-zahl"><strong>${klein.length} Posten unter CHF 30/Monat</strong><span>zusammen ${Format.chf(sumJahr(klein))} pro Jahr</span></div>
      <ul class="kurzliste">${klein.sort((a, b) => b.jahr - a.jahr).slice(0, 8).map(f => `<li><span>${esc(f.posten)}</span><span>${Format.chf(f.jahr)}/Jahr</span></li>`).join("")}</ul>
      <p class="hinweis">Einzeln klein – zusammen oft ein schöner Betrag.</p>`;

    // Posten-Liste
    const kontenListe = [...new Set(alle.map(f => f.kontoExcel || f.konto).concat(alle.map(f => f.konto)))].sort();
    const zeigeAlle = zustand.fxAlle;
    const liste = zeigeAlle ? posten : posten.slice(0, 10);
    const maxJ = posten[0].jahr || 1;
    $("fx-posten").innerHTML = liste.map(f => `
      <li class="${f.marke}">
        <div class="fx-kopf">
          <span class="fx-name">${esc(f.posten)} <button class="link-knopf fx-stift" type="button" data-umbenennen="${esc(zuordnungSchluessel(f))}" aria-label="Name oder Betrag von ${esc(f.posten)} ändern">✎</button>
            ${f.posten !== f.postenExcel ? `<em class="marke">umbenannt (Excel: ${esc(f.postenExcel)})</em>` : ""}
            ${f.betrag !== f.betragExcel ? `<em class="marke">Betrag geändert (Excel: ${Format.chf(f.betragExcel)})</em>` : ""}</span>
          <span class="fx-betrag">${Format.chf(f.jahr)}<small>/Jahr</small></span>
        </div>
        <div class="spur" aria-hidden="true"><div class="fuellung" data-breite="${Math.max(1, f.jahr / maxJ * 100).toFixed(1)}"></div></div>
        <div class="fx-fuss">
          <span class="detail">${esc(f.gruppe)} · ${RHYTHMUS_KURZ(f.haeufigkeit)} ${Format.chf(f.betrag)}${f.ueberTopf ? ' · <em class="marke">Topf</em>' : ""}
            ${f.haeufigkeit < 12 ? `· <button class="link-knopf fx-faellig-knopf" type="button" data-faellig-auf="${esc(zuordnungSchluessel(f))}" aria-expanded="${offeneFaellig.has(zuordnungSchluessel(f))}">fällig ${f.faellig.length ? f.faellig.map(m => MONAT_NAMEN[m - 1]).join(", ") : "– Monat fehlt"} ✎</button>
              ${f.faellig.join() !== (f.faelligExcel || []).join() ? `<em class="marke">geändert (Excel: ${(f.faelligExcel || []).map(m => MONAT_NAMEN[m - 1]).join(", ") || "leer"})</em>` : ""}` : ""}</span>
          ${f.haeufigkeit < 12 && offeneFaellig.has(zuordnungSchluessel(f)) ? `<div class="fx-monate" role="group" aria-label="Rechnungsmonate für ${esc(f.posten)}">
            ${MONAT_NAMEN.map((n, i) => `<button type="button" data-faellig="${esc(zuordnungSchluessel(f))}" data-monat="${i + 1}" aria-pressed="${f.faellig.includes(i + 1)}">${n}</button>`).join("")}
            <span class="fx-monate-fuss"><span class="klein-hinweis">Tippe die Monate an, in denen die Rechnung kommt.</span>
              <button class="link-knopf" type="button" data-faellig-excel="${esc(zuordnungSchluessel(f))}">Wie im Excel</button>
              <button class="knopf knopf-klein" type="button" data-faellig-auf="${esc(zuordnungSchluessel(f))}">Fertig</button></span>
          </div>` : ""}
          <span class="fx-zuordnung">
            <label>Konto <select data-zuo="${esc(zuordnungSchluessel(f))}" data-feld="konto" aria-label="Konto für ${esc(f.posten)}">
              ${kontenListe.map(k => `<option ${k === f.konto ? "selected" : ""}>${esc(k)}</option>`).join("")}</select></label>
            <label>Bereich <select data-zuo="${esc(zuordnungSchluessel(f))}" data-feld="bereich" aria-label="Bereich für ${esc(f.posten)}">
              ${window.Analyse.HAUPTGRUPPEN_NAMEN.map(g => `<option ${g === (f.bereich || window.Analyse.hauptgruppe(f.gruppe)) ? "selected" : ""}>${esc(g)}</option>`).join("")}</select></label>
            ${f.kontoExcel && f.kontoExcel !== f.konto ? `<em class="marke">geändert (Excel: ${esc(f.kontoExcel)})</em>` : ""}
          </span>
          <span class="umschalter klein fx-marke" role="group" aria-label="Markierung für ${esc(f.posten)}">
            <button type="button" data-fx="${esc(fixSchluessel(f))}" data-marke="pruefen" aria-pressed="${f.marke === "pruefen"}">Prüfen</button>
            <button type="button" data-fx="${esc(fixSchluessel(f))}" data-marke="kuendigen" aria-pressed="${f.marke === "kuendigen"}">Kündigen</button>
          </span>
        </div>
        ${f.marke === "kuendigen" ? `<div class="fx-bestaetigen">
          <label>Gilt ab <input type="month" value="${naechsterMonat()}" data-ab="${esc(zuordnungSchluessel(f))}"></label>
          <button class="knopf knopf-klein knopf-gut" type="button" data-bestaetigen="${esc(zuordnungSchluessel(f))}" data-marke-key="${esc(fixSchluessel(f))}">✓ Kündigung bestätigen</button>
          <span class="klein-hinweis">Ab diesem Monat zählt der Posten nicht mehr zu deinen Fixkosten.</span>
        </div>` : ""}
      </li>`).join("");
    for (const el of $("fx-posten").querySelectorAll("[data-breite]")) el.style.width = `${el.dataset.breite}%`;
    $("fx-alle").hidden = posten.length <= 10;
    // Gekündigte Posten
    $("fx-gekuendigt-karte").hidden = !gekuendigt.length;
    fixAbgleichKarte();
    $("fx-gekuendigt-summe").textContent = gekuendigt.length
      ? `${gekuendigt.length} Posten · + ${Format.chf(gekuendigtJahr)} pro Jahr gespart` : "";
    $("fx-gekuendigt").innerHTML = gekuendigt.sort((a, b) => b.jahr - a.jahr).map(f => `
      <li><span><strong>${esc(f.posten)}</strong><small>ab ${Format.monat(f.gekuendigtAb)} · ${esc(f.gruppe)}</small></span>
        <span class="fx-gespart">+ ${Format.chf(f.jahr)}/Jahr</span>
        <button class="knopf knopf-klein" type="button" data-rueckgaengig="${esc(zuordnungSchluessel(f))}">Rückgängig</button></li>`).join("");
    $("fx-alle").textContent = zeigeAlle ? "Nur die 10 teuersten zeigen" : `Alle ${posten.length} Posten anzeigen`;

    // Kalender 12 Monate
    const heute = new Date().toISOString().slice(0, 7);
    const kal = A.faelligkeiten(alle.filter(f => !nicht.includes(String(f.gruppe).toLowerCase())), heute, 12, opt);
    const maxK = Math.max(1, ...kal.map(k => k.summe));
    $("fx-kalender").innerHTML = kal.map(k => `
      <li>
        <span class="fx-k-monat">${Format.monatKurz(k.monat)}</span>
        <span class="fx-k-spur"><span class="fx-k-balken" data-breite="${(k.summe / maxK * 100).toFixed(1)}"></span></span>
        <span class="fx-k-betrag">${k.summe ? Format.chf(k.summe) : "–"}</span>
        <span class="fx-k-posten">${k.posten.map(p => `${esc(p.posten)}${p.ueberTopf ? " (Topf)" : ""}`).join(", ")}</span>
      </li>`).join("");
    for (const el of $("fx-kalender").querySelectorAll("[data-breite]")) el.style.width = `${el.dataset.breite}%`;
    const ohne = posten.filter(f => f.haeufigkeit < 12 && !f.faellig.length);
    $("fx-kalender-fuss").textContent = ohne.length
      ? `Ohne Fälligkeit (oben beim Posten auf «fällig ✎» tippen): ${ohne.map(f => f.posten).join(", ")}.` : "";
  }

  // ---------- Ansicht wechseln ----------

  function zeigeAnsicht(name) {
    zustand.ansicht = name;
    $("ansicht-uebersicht").hidden = name !== "uebersicht";
    $("ansicht-vermoegen").hidden = name !== "vermoegen";
    $("ansicht-fixkosten").hidden = name !== "fixkosten";
    $("monatswahl").hidden = name !== "uebersicht";
    setzeUmschalter("ansicht", "data-ansicht", name);
    try { sessionStorage.setItem("finanzDashboard.ansicht", name); } catch { /* egal */ }
    if (name === "vermoegen") vermoegenAnsicht();
    else if (name === "fixkosten") fixkostenAnsicht();
    else zeichneDiagramme();
    window.scrollTo({ top: 0 });
  }

  function zahlungsmittel() {
    const pm = zustand.daten.proMonat[zustand.monat];
    $("zm-zeitraum").textContent = Format.monat(zustand.monat);
    const anzahl = {};
    for (const b of pm.buchungen) if (b.ausgabe) anzahl[b.zahlungsmittel] = (anzahl[b.zahlungsmittel] || 0) + 1;
    const eintraege = Object.entries(pm.nachZahlungsmittel).sort((a, b) => b[1] - a[1]);
    balkenliste($("zahlungsmittel"), eintraege, pm.ausgaben,
      name => ` · ${anzahl[name]} ${anzahl[name] === 1 ? "Zahlung" : "Zahlungen"}`);
  }

  // ---------- Konto-Filter ----------

  function kontoFilterAnzeigen() {
    // In der neuen Übersicht nicht mehr angezeigt (die Töpfe stehen in der Budget-Karte)
    const konten = zustand.alleKonten || [];
    const el = $("konto-filter");
    el.hidden = true;
    if (el.hidden) return;
    el.innerHTML = ["alle", ...konten].map(k =>
      `<button type="button" data-konto="${esc(k)}" aria-pressed="${k === zustand.kontoFilter}">${k === "alle" ? "Alle Konten" : esc(k)}</button>`).join("");
  }

  // ---------- Budget ----------

  function budgetKarte() {
    const alleBudgets = zustand.budgetsKonto || {};
    const karte = $("karte-budget");
    const namen = Object.keys(alleBudgets).filter(k => zustand.kontoFilter === "alle" || k === zustand.kontoFilter);
    const budgets = Object.fromEntries(namen.map(k => [k, alleBudgets[k]]));
    karte.hidden = !namen.length;
    if (!namen.length) return;
    const pm = zustand.daten.proMonat[zustand.monat];
    let summeB = 0, summeI = 0;
    $("budget").innerHTML = namen.map(kat => {
      const budget = budgets[kat];
      const ist = pm.variabelNachKonto[kat] || 0;
      summeB += budget; summeI += ist;
      const anteil = Math.min(100, (ist / budget) * 100);
      const ueber = ist > budget;
      return `<li class="${ueber ? "ueber" : ""}">
        <span class="name">${esc(kat)}</span>
        <span class="betrag">${Format.chf(ist)}</span>
        <div class="spur" aria-hidden="true"><div class="fuellung" data-breite="${Math.max(1, anteil).toFixed(1)}"></div></div>
        <span class="detail">von ${Format.chf(budget)} · ${ueber ? `<span class="hoch">${Format.chf(ist - budget)} überschritten</span>` : `noch ${Format.chf(budget - ist)} übrig`}</span>
      </li>`;
    }).join("");
    for (const f of $("budget").querySelectorAll("[data-breite]")) f.style.width = `${f.dataset.breite}%`;
    $("budget-summe").textContent = `Total ${Format.chf(summeI)} von ${Format.chf(summeB)}`;
  }

  // ---------- Fixkosten, Fälligkeiten, Rechnungs-Topf ----------

  function fixkostenKarten() {
    const A = window.Analyse;
    const fk = fixAktiv().filter(f => zustand.kontoFilter === "alle" || f.konto === zustand.kontoFilter);
    for (const id of ["karte-fix", "karte-faellig", "karte-topf"]) $(id).hidden = !zustand.fixkosten.length;
    if (!zustand.fixkosten.length) return;

    // 1) Fixkosten pro Monat nach Gruppe
    const opt = { ...fixOptionen(), topfSicht: zustand.kontoFilter !== "alle" };
    const ue = A.fixUebersicht(fk, opt);
    const eintraege = Object.entries(ue.nachGruppe).sort((a, b) => b[1] - a[1]);
    const total = eintraege.reduce((s, e) => s + e[1], 0);
    balkenliste($("fix-gruppen"), eintraege, total || 1, null);
    for (const d of $("fix-gruppen").querySelectorAll(".detail")) d.textContent = d.textContent.replace("der Ausgaben", "der Fixkosten");
    $("fix-summe").textContent = `${Format.chf(total)} pro Monat`;
    const teile = [];
    if (ue.einnahmen) teile.push(`Feste Einnahmen ${Format.chf(ue.einnahmen)}`);
    if (ue.sparen) teile.push(`Sparen & Investieren ${Format.chf(ue.sparen)}`);
    if (ue.ruecklagen) teile.push(`Rücklagen ${Format.chf(ue.ruecklagen)}`);
    if (ue.transfer) teile.push(`Überweisungen ${Format.chf(ue.transfer)}`);
    if (ue.intern && !opt.topfSicht) teile.push(`interne Einzahlungen ${Format.chf(ue.intern)} (nicht doppelt gezählt)`);
    if (ue.ignoriert) teile.push(`ignorierte Planwerte ${Format.chf(ue.ignoriert)}`);
    $("fix-fuss").textContent = `${teile.length ? `Ausserdem pro Monat: ${teile.join(" · ")}. ` : ""}Jahresbeträge sind auf 12 Monate verteilt.`;

    // 2) Fälligkeiten der nächsten 3 Monate (ab dem gewählten Monat)
    const heute = new Date().toISOString().slice(0, 7);
    const ab = zustand.monat < heute ? heute : zustand.monat;
    const faellig = A.faelligkeiten(fk, ab, 3, opt);
    $("faellig-unbekannt").textContent = ue.ohneFaellig
      ? `${ue.ohneFaellig} ${ue.ohneFaellig === 1 ? "Posten hat" : "Posten haben"} noch keine Fälligkeit und ${ue.ohneFaellig === 1 ? "fehlt" : "fehlen"} hier.` : "";
    $("faellig").innerHTML = faellig.map(f => `
      <li>
        <div class="faellig-kopf"><strong>${Format.monat(f.monat)}</strong><span>${f.summe ? Format.chf(f.summe) : "–"}</span></div>
        ${f.posten.length ? `<ul>${f.posten.map(p => `<li><span>${esc(p.posten)}${p.ueberTopf ? ' <em class="marke">Topf</em>' : ""}</span><span>${Format.chf(p.betrag)}</span></li>`).join("")}</ul>`
          : '<p class="leer">Keine Jahres-/Quartalsrechnungen fällig.</p>'}
      </li>`).join("");

    // 3) Rechnungs-Topf: Bedarf und Prognose
    const bedarf = A.topfBedarfProMonat(fixAktiv());
    const saldo = parseFloat(String(zustand.einst.topfSaldo || (zustand.quelle?.beispiel ? "2400" : "")).replace(/['’\s]/g, "").replace(",", "."));
    const einzahlungEingabe = parseFloat(String(zustand.einst.topfEinzahlung).replace(/['’\s]/g, "").replace(",", "."));
    const einzahlung = isFinite(einzahlungEingabe) ? einzahlungEingabe : bedarf;
    const box = $("topf-inhalt");
    let html = `<p class="topf-bedarf">Nötige Einzahlung: <strong>${Format.chf(bedarf)}</strong> pro Monat
      <span>(alle Posten «Über Topf», auf 12 Monate verteilt)</span></p>`;
    if (isFinite(saldo)) {
      const verlauf = A.topfPrognose(fixAktiv(), saldo, einzahlung, heute, 12);
      const tiefst = verlauf.reduce((min, v) => v.saldo < min.saldo ? v : min, verlauf[0]);
      const ok = tiefst.saldo >= 0;
      html += `<div class="topf-status ${ok ? "ok" : "knapp"}">${ok ? ICONS.gut : ICONS.kritisch}
        <div><strong>${ok ? "Der Rechnungs-Topf reicht für die nächsten 12 Monate." : "Achtung: Der Rechnungs-Topf reicht nicht!"}</strong>
        <span>Tiefster Stand ${Format.chf(tiefst.saldo)} Ende ${Format.monat(tiefst.monat)} · gerechnet mit ${Format.chf(einzahlung)} Einzahlung pro Monat.</span></div></div>
        <ul class="topf-verlauf">${verlauf.filter(v => v.raus).map(v =>
          `<li><span>${Format.monatKurz(v.monat)}</span><span>−${Format.chf(v.raus)}</span><span class="${v.saldo < 0 ? "hoch" : ""}">${Format.chf(v.saldo)}</span></li>`).join("")}</ul>`;
    } else {
      html += `<p class="hinweis">Trag unter «Einstellungen und Daten» den aktuellen Kontostand des Kontos für den Rechnungs-Topf ein. Dann rechnet das Dashboard aus, ob der Topf für die nächsten 12 Monate reicht.</p>`;
    }
    box.innerHTML = html;
  }

  // ---------- Kennzahlen aus dem Sheet ----------

  function sheetKennzahlen() {
    const k = zustand.kennzahlen;
    $("karte-sheet").hidden = !k || !k.werte.length;
    if ($("karte-sheet").hidden) return;
    $("sheet-monat").textContent = k.monat ? `Stand Export: ${Format.monat(k.monat.slice(0, 7))}` : "";
    $("sheet-werte").innerHTML = window.Analyse.kennzahlenGruppieren(k.werte).map(g => {
      const zeilen = g.werte.map(w => {
        const wert = w.art === "prozent" ? Format.prozent(w.wert) : w.art === "anzahl" ? Format.zahl(w.wert) : Format.chf(w.wert);
        return `<li><span class="sw-label">${esc(w.label)}</span><span class="betrag${w.wert < 0 ? " negativ" : ""}">${wert}</span></li>`;
      }).join("");
      return `<li class="sw-gruppe">${g.titel ? `<h4>${esc(g.titel)}</h4>` : ""}<ul>${zeilen}</ul></li>`;
    }).join("");
  }

  // ---------- Tabelle ----------

  function buchungsTabelle() {
    const suche = $("suche").value.trim().toLowerCase();
    let liste, titel;
    if (suche) {
      liste = zustand.buchungen.filter(b => !b.fix &&
        [b.kategorie, b.beschreibung, b.zahlungsmittel, Format.datum(b.datum)].join(" ").toLowerCase().includes(suche));
      titel = `Suche: ${liste.length} Treffer`;
    } else {
      liste = zustand.daten.proMonat[zustand.monat].buchungen.filter(b => !b.fix);
      titel = `Buchungen ${Format.monat(zustand.monat)}`;
    }
    $("buchungen-titel").textContent = titel;
    // Saldo-Spalte nur zeigen, wenn es Saldo-Werte gibt
    document.querySelector(".tabelle").classList.toggle("ohne-saldo", !liste.some(b => b.saldo != null));
    liste = [...liste].sort((a, b) => a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : b.nr - a.nr).slice(0, 500);
    $("buchungen").innerHTML = liste.map(b => {
      const betrag = b.umbuchung
        ? `<span class="umb">${b.einnahme ? "+" : "−"}${Format.betrag(b.einnahme || b.ausgabe)}</span>`
        : b.einnahme
          ? `<span class="plus">+${Format.betrag(b.einnahme)}</span>`
          : `−${Format.betrag(b.ausgabe)}`;
      return `<tr>
        <td>${Format.datum(b.datum).slice(0, 6)}<span class="jahr">${b.datum.slice(0, 4)}</span></td>
        <td>${esc(b.kategorie)}</td>
        <td>${esc(b.beschreibung)}${b.notiz ? `<span class="notiz">${esc(b.notiz)}</span>` : ""}<span class="unterzeile">${esc(b.kategorie)}</span></td>
        <td>${esc(b.zahlungsmittel)}</td>
        <td class="zahl">${betrag}</td>
        <td class="zahl">${b.saldo != null ? Format.betrag(b.saldo) : ""}</td>
      </tr>`;
    }).join("") || '<tr><td colspan="6">Keine Buchungen gefunden.</td></tr>';
  }

  // ---------- Diagramme (Chart.js) ----------

  function farbe(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  }
  function transparent(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  function grundOptionen() {
    const leise = farbe("text-leise");
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 250 },
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: farbe("flaeche"),
          titleColor: farbe("text"),
          bodyColor: farbe("text-2"),
          borderColor: farbe("achse"),
          borderWidth: 1,
          padding: 10,
          boxPadding: 4,
          usePointStyle: true,
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: farbe("achse") },
          ticks: { color: leise, maxRotation: 0, autoSkipPadding: 8 },
        },
        y: {
          grid: { color: farbe("linie") },
          border: { display: false },
          ticks: { color: leise, maxTicksLimit: 6 },
        },
      },
    };
  }

  function zeichneDiagramme() {
    if (!window.Chart) return;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.font.size = 12;

    const d = zustand.daten;
    const bereich = bereichMonate();
    const labels = bereich.map(Format.monatKurz);
    const s1 = farbe("s1"), s2 = farbe("s2"), s7 = farbe("s7");
    const gewaehlt = bereich.indexOf(zustand.monat);
    const hervorheben = (c) => bereich.map((_, i) => i === gewaehlt ? c : transparent(c, 0.45));

    // 1) Einnahmen und Ausgaben pro Monat
    const opt1 = grundOptionen();
    opt1.scales.y.ticks.callback = v => Format.zahl(v);
    opt1.plugins.tooltip.callbacks = {
      title: items => Format.monat(bereich[items[0].dataIndex]),
      label: c => ` ${c.dataset.label}: ${Format.chf(c.raw)}`,
      footer: items => {
        const pm = d.proMonat[bereich[items[0].dataIndex]];
        return `Gespart: ${Format.chf(pm.gespart)}`;
      },
    };
    opt1.plugins.tooltip.footerColor = farbe("text");
    opt1.onClick = (evt, el, chart) => {
      const pts = chart.getElementsAtEventForMode(evt, "index", { intersect: false }, false);
      if (pts.length) waehleMonat(bereich[pts[0].index]);
    };
    neu("chart-monate", {
      type: "bar",
      data: {
        labels,
        datasets: [
          { label: "Einnahmen", data: bereich.map(m => d.proMonat[m].einnahmen), backgroundColor: hervorheben(s1),
            borderRadius: 4, borderSkipped: "bottom", maxBarThickness: 22, categoryPercentage: 0.7, barPercentage: 0.9 },
          { label: "Ausgaben", data: bereich.map(m => d.proMonat[m].ausgaben), backgroundColor: hervorheben(s2),
            borderRadius: 4, borderSkipped: "bottom", maxBarThickness: 22, categoryPercentage: 0.7, barPercentage: 0.9 },
        ],
      },
      options: opt1,
    });

    // 2) Sparquote und Trend
    const opt2 = grundOptionen();
    opt2.scales.y.ticks.callback = v => `${v} %`;
    opt2.plugins.tooltip.callbacks = {
      title: items => Format.monat(bereich[items[0].dataIndex]),
      label: c => c.raw == null ? null : ` ${c.dataset.label}: ${c.raw.toFixed(1)} %`,
    };
    const pct = v => v == null ? null : Math.round(v * 1000) / 10;
    neu("chart-sparquote", {
      type: "line",
      data: {
        labels,
        datasets: [
          { label: "Sparquote", data: bereich.map(m => pct(d.proMonat[m].sparquote)), borderColor: s1, backgroundColor: s1,
            borderWidth: 2, pointRadius: bereich.map((_, i) => i === gewaehlt ? 5 : 3), pointHoverRadius: 6,
            pointBorderColor: farbe("flaeche"), pointBorderWidth: 2, tension: 0.25 },
          { label: "Ø 3 Monate", data: bereich.map(m => pct(d.proMonat[m].sparquote3M)), borderColor: s7, backgroundColor: s7,
            borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.35 },
          { label: "Ziel", data: bereich.map(() => zustand.einst.minSparquote), borderColor: farbe("text-leise"),
            backgroundColor: farbe("text-leise"), borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, pointHoverRadius: 0 },
        ],
      },
      options: opt2,
    });

    // 3) Kontostand-Verlauf (nur wenn Saldo-Daten vorhanden)
    $("karte-saldo").hidden = !d.hatKontostand;
    if (!d.hatKontostand) { if (diagramme["chart-saldo"]) { diagramme["chart-saldo"].destroy(); delete diagramme["chart-saldo"]; } return; }
    const opt3 = grundOptionen();
    opt3.scales.y.ticks.callback = v => Format.zahl(v);
    opt3.plugins.tooltip.callbacks = {
      title: items => `Ende ${Format.monat(bereich[items[0].dataIndex])}`,
      label: c => ` Kontostand: ${Format.chf(c.raw)}`,
    };
    $("saldo-quelle").textContent = d.hatSaldo ? "Monatsende" : "berechnet (keine Saldo-Spalte)";
    neu("chart-saldo", {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: "Kontostand", data: bereich.map(m => d.proMonat[m].saldoEnde),
          borderColor: s1, backgroundColor: transparent(s1, 0.10), fill: "origin",
          borderWidth: 2, tension: 0.25, pointBorderColor: farbe("flaeche"), pointBorderWidth: 2,
          pointBackgroundColor: s1, pointRadius: bereich.map((_, i) => i === gewaehlt ? 5 : 3), pointHoverRadius: 6,
        }],
      },
      options: opt3,
    });
  }

  function neu(id, konfig) {
    if (diagramme[id]) diagramme[id].destroy();
    diagramme[id] = new Chart($(id), konfig);
  }

  // ---------- Einstellungen ----------

  function einstellungenAnzeigen() {
    $("e-kat").value = zustand.einst.kategorieProzent;
    $("e-spar").value = zustand.einst.minSparquote;
    $("e-gross").value = zustand.einst.grosseAusgabe;
    $("e-umb").value = zustand.einst.umbuchungen;
    $("e-ignorieren").value = zustand.einst.ignorierePosten ?? "";
    $("e-ruecklagen").value = zustand.einst.ruecklagen ?? "";
    $("e-topf-saldo").value = zustand.einst.topfSaldo ?? "";
    $("e-bargeld").checked = !!zustand.einst.bargeldAlsAusgabe;
    $("e-topf-ein").value = zustand.einst.topfEinzahlung ?? "";
    $("e-topf-ein").placeholder = zustand.fixkosten.length
      ? Format.betrag(window.Analyse.topfBedarfProMonat(fixAktiv())) : "";
    if (document.activeElement !== $("e-regeln")) $("e-regeln").value = zustand.einst.regeln;
  }

  // Liste der geladenen Konten (mit "Entfernen")
  function kontenListe() {
    const el = $("konten");
    const proKonto = {};
    for (const b of zustand.buchungen) {
      const name = b.quelle === "sheet" ? "Finanz-Sheet" : (b.kontoQuelle || b.konto);
      const k = proKonto[name] ||= { anzahl: 0, von: b.datum, bis: b.datum, bank: !!b.kontoQuelle, konto: b.konto };
      k.anzahl++;
      if (b.datum < k.von) k.von = b.datum;
      if (b.datum > k.bis) k.bis = b.datum;
    }
    const optionen = name => {
      const aktuell = proKonto[name].konto === name ? "" : proKonto[name].konto;
      return [...KONTO_WAHLEN, ""].map(w => `<option value="${esc(w)}"${w === aktuell ? " selected" : ""}>${w || "Name aus der Datei"}</option>`).join("");
    };
    el.innerHTML = Object.entries(proKonto).map(([name, k]) => `
      <li>
        <div><strong>${esc(name)}</strong>
        <span>${k.anzahl} Buchungen · ${Format.datum(k.von)} – ${Format.datum(k.bis)}${name === "Finanz-Sheet" && zustand.fixkosten.length ? ` · ${zustand.fixkosten.length} Fixkosten-Posten` : ""}</span>
        ${k.bank && !zustand.quelle.beispiel ? `<label class="kw-auswahl">gehört zu <select data-kontowahl="${esc(name)}">${optionen(name)}</select></label>` : ""}</div>
        ${zustand.quelle.beispiel ? "" : `<button class="knopf knopf-klein" type="button" data-entfernen="${esc(name)}">Entfernen</button>`}
      </li>`).join("");
  }

  $("konten").addEventListener("change", e => {
    const sel = e.target.closest("[data-kontowahl]");
    if (!sel) return;
    const quelle = sel.dataset.kontowahl;
    speicherSchreiben(SPEICHER_KONTOWAHL, { ...(speicherLesen(SPEICHER_KONTOWAHL) || {}), [quelle]: sel.value });
    for (const b of zustand.buchungen) if (b.quelle !== "sheet" && b.kontoQuelle === quelle) b.konto = sel.value || quelle;
    setzeBuchungen(zustand.buchungen, false);
    speichern();
    melde(`«${quelle}» gehört jetzt zu «${sel.value || quelle}».`);
  });

  // Häufigste Texte ohne Kategorie -> Hilfe beim Regeln-Schreiben
  function offeneBuchungen() {
    const zaehler = {};
    for (const b of zustand.buchungen) {
      if (b.kategorie !== "Nicht zugeordnet") continue;
      const t = (b.beschreibung || "(ohne Text)").slice(0, 60);
      const z = zaehler[t] ||= { anzahl: 0, summe: 0 };
      z.anzahl++; z.summe += b.ausgabe;
    }
    const liste = Object.entries(zaehler).sort((a, b) => b[1].summe - a[1].summe).slice(0, 10);
    $("offen-box").hidden = !liste.length;
    $("offen").innerHTML = liste.map(([t, z]) =>
      `<li><span>${esc(t)}</span><span class="betrag">${z.anzahl}× · ${Format.chf(z.summe)}</span></li>`).join("");
  }

  function einstellungAendern() {
    const lese = (id, std, min, max) => {
      const v = Number($(id).value);
      return isFinite(v) && $(id).value !== "" ? Math.min(max, Math.max(min, v)) : std;
    };
    zustand.einst = {
      kategorieProzent: lese("e-kat", STANDARD_EINST.kategorieProzent, 5, 500),
      minSparquote: lese("e-spar", STANDARD_EINST.minSparquote, 0, 90),
      grosseAusgabe: lese("e-gross", STANDARD_EINST.grosseAusgabe, 50, 100000),
      umbuchungen: $("e-umb").value.split(",").map(s => s.trim()).filter(Boolean).join(", "),
      regeln: $("e-regeln").value,
      ignorierePosten: $("e-ignorieren").value.trim(),
      ruecklagen: $("e-ruecklagen").value.trim(),
      topfSaldo: $("e-topf-saldo").value.trim(),
      topfEinzahlung: $("e-topf-ein").value.trim(),
      bargeldAlsAusgabe: $("e-bargeld").checked,
    };
    speicherSchreiben(SPEICHER_EINST, zustand.einst);
    setzeBuchungen(zustand.buchungen, false); // neu rechnen
  }

  // ---------- Bedienung ----------

  function waehleMonat(m) {
    if (!zustand.daten.proMonat[m]) return;
    zustand.monat = m;
    zustand.alleHinweise = false;
    alles();
  }

  function setzeUmschalter(gruppe, attr, wert) {
    for (const b of document.querySelectorAll(`[${attr}]`)) {
      b.setAttribute("aria-pressed", String(b.getAttribute(attr) === wert));
    }
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  $("datei").addEventListener("change", async e => {
    const dateien = Array.from(e.target.files);
    e.target.value = ""; // gleiche Datei nochmals wählbar
    if (!dateien.length) return;
    melde(`Lese ${dateien.map(d => d.name).join(", ")} …`);
    const gelesen = [], fehler = [];
    for (const d of dateien) {
      try {
        if (!d.size) throw new Error("LEER");
        gelesen.push({ name: d.name, buffer: await d.arrayBuffer() });
      } catch (err) {
        console.error(err);
        fehler.push(d.name);
      }
    }
    if (fehler.length) {
      melde(`✗ ${fehler.join(", ")}: Die Datei konnte nicht gelesen werden. Liegt sie in OneDrive, ist sie vermutlich nur online gespeichert (Wolken-Symbol). ` +
        "Lösung: Im Explorer Rechtsklick auf die Datei → «Immer auf diesem Gerät beibehalten», kurz warten und nochmals wählen. " +
        "Oder auf onedrive.live.com: Datei öffnen → Datei → Kopie speichern → Kopie herunterladen, und die heruntergeladene Datei wählen. " +
        "Ist die Datei gerade in Excel geöffnet, Excel zuerst schliessen.", true);
    }
    if (gelesen.length) await ladeDateien(gelesen);
  });

  $("beispiel").addEventListener("click", async () => {
    try {
      const antwort = await fetch("beispieldaten/beispiel-finanzen.xlsx");
      if (!antwort.ok) throw new Error();
      await ladeDateien([{ name: "beispiel-finanzen.xlsx", buffer: await antwort.arrayBuffer() }], true);
    } catch {
      melde("Die Beispieldaten konnten nicht geladen werden. (Beim direkten Öffnen der Datei vom Computer geht das nicht – bitte über die Webadresse öffnen.)", true);
    }
  });

  $("monat").addEventListener("change", e => waehleMonat(e.target.value));
  $("monat-zurueck").addEventListener("click", () => {
    const m = zustand.daten.monate; waehleMonat(m[m.indexOf(zustand.monat) - 1]);
  });
  $("monat-vor").addEventListener("click", () => {
    const m = zustand.daten.monate; waehleMonat(m[m.indexOf(zustand.monat) + 1]);
  });

  for (const b of document.querySelectorAll("[data-zeitraum]")) {
    b.addEventListener("click", () => {
      zustand.zeitraum = b.dataset.zeitraum;
      setzeUmschalter("zeitraum", "data-zeitraum", zustand.zeitraum);
      kategorien(); zeichneDiagramme();
    });
  }
  for (const b of document.querySelectorAll("[data-kat]")) {
    b.addEventListener("click", () => {
      zustand.katModus = b.dataset.kat;
      setzeUmschalter("kat", "data-kat", zustand.katModus);
      kategorien();
    });
  }

  $("konto-filter").addEventListener("click", e => {
    const knopf = e.target.closest("[data-konto]");
    if (!knopf) return;
    zustand.kontoFilter = knopf.dataset.konto;
    setzeBuchungen(zustand.buchungen, false);
  });

  $("warnungen").addEventListener("click", e => {
    if (e.target.id !== "mehr-hinweise") return;
    zustand.alleHinweise = true;
    warnungsliste();
  });

  for (const b of document.querySelectorAll("[data-ansicht]")) b.addEventListener("click", () => zeigeAnsicht(b.dataset.ansicht));
  document.addEventListener("click", e => {
    if (e.target.closest("[data-zu-vermoegen]")) zeigeAnsicht("vermoegen");
    const zu = e.target.closest("[data-schliessen]");
    if (zu) zu.closest("dialog").close();
    const kop = e.target.closest("[data-kopiere]");
    if (kop) {
      const feld = $(kop.dataset.kopiere);
      inZwischenablage(feld.value, feld).then(ok => {
        kop.textContent = ok ? "Kopiert ✓" : "Bitte Text markieren und kopieren";
        if (ok && zustand.kopierListe && kop.dataset.kopiere.startsWith("kop-")) {
          markiereKopiert(kop.dataset.kopiere === "kop-pikett" ? zustand.kopierListe.pikett : zustand.kopierListe.eintraege);
        }
      });
    }
  });
  $("fx-posten").addEventListener("click", e => {
    const b = e.target.closest("[data-fx]");
    if (!b) return;
    const k = b.dataset.fx;
    fixMarken[k] = fixMarken[k] === b.dataset.marke ? "" : b.dataset.marke;
    if (!fixMarken[k]) delete fixMarken[k];
    speicherSchreiben(SPEICHER_FIXMARKEN, fixMarken);
    fixkostenAnsicht();
  });
  $("fx-posten").addEventListener("change", e => {
    const sel = e.target.closest("select[data-zuo]");
    if (!sel) return;
    const k = sel.dataset.zuo;
    const orig = (zustand.fixkosten || []).find(f => zuordnungSchluessel(f) === k);
    const z = { ...(fixZuordnung[k] || {}) };
    if (sel.dataset.feld === "konto") z.konto = sel.value === orig?.konto ? "" : sel.value;
    else z.bereich = orig && sel.value === window.Analyse.hauptgruppe(orig.gruppe) ? "" : sel.value;
    speichereZuordnung(k, z);   // alles neu rechnen (Fluss, Bereiche, Budget)
  });
  // Name/Betrag ändern, Kündigung bestätigen, rückgängig
  $("ansicht-fixkosten").addEventListener("click", e => {
    const um = e.target.closest("[data-umbenennen]");
    if (um) {
      const k = um.dataset.umbenennen;
      const f = fixEff().find(x => x.schluessel === k);
      if (!f) return;
      const name = prompt(`Neuer Name, z.B. nach Anbieterwechsel\n(leer = Name aus dem Excel: «${f.postenExcel}»)`, f.posten);
      if (name === null) return;
      const betragText = prompt(`Betrag pro Rechnung in CHF (${RHYTHMUS_KURZ(f.haeufigkeit)})\n(leer = Betrag aus dem Excel: ${Format.betrag(f.betragExcel)})`,
        f.betrag !== f.betragExcel ? String(f.betrag) : "");
      if (betragText === null) return;
      const z = { ...(fixZuordnung[k] || {}) };
      z.name = name.trim() && name.trim() !== f.postenExcel ? name.trim() : "";
      const b = window.Analyse.zuBetrag(betragText);
      z.betrag = b != null && Math.abs(b) !== f.betragExcel ? Math.abs(b) : null;
      speichereZuordnung(k, z);
      return;
    }
    const ok = e.target.closest("[data-bestaetigen]");
    if (ok) {
      const k = ok.dataset.bestaetigen;
      const ab = ok.closest(".fx-bestaetigen").querySelector("[data-ab]").value || naechsterMonat();
      const f = fixEff().find(x => x.schluessel === k);
      if (!confirm(`«${f ? f.posten : k}» als gekündigt speichern?\nAb ${Format.monat(ab)} zählt der Posten nicht mehr zu den Fixkosten.`)) return;
      delete fixMarken[ok.dataset.markeKey];
      speicherSchreiben(SPEICHER_FIXMARKEN, fixMarken);
      speichereZuordnung(k, { ...(fixZuordnung[k] || {}), gekuendigtAb: ab });
      melde(`✓ «${f ? f.posten : k}» ist ab ${Format.monat(ab)} gekündigt.`);
      return;
    }
    const auf = e.target.closest("[data-faellig-auf]");
    if (auf) {
      const k = auf.dataset.faelligAuf;
      if (offeneFaellig.has(k)) offeneFaellig.delete(k); else offeneFaellig.add(k);
      fixkostenAnsicht();
      return;
    }
    const mo = e.target.closest("[data-faellig]");
    if (mo) {
      const k = mo.dataset.faellig, m = Number(mo.dataset.monat);
      const f = fixEff().find(x => x.schluessel === k);
      if (!f) return;
      const neu = new Set(f.faellig);
      if (neu.has(m)) neu.delete(m); else neu.add(m);
      const liste = [...neu].sort((a, b) => a - b);
      const z = { ...(fixZuordnung[k] || {}) };
      if (liste.join() === (f.faelligExcel || []).join()) delete z.faellig; else z.faellig = liste;
      speichereZuordnung(k, z);
      return;
    }
    const fx = e.target.closest("[data-faellig-excel]");
    if (fx) {
      const k = fx.dataset.faelligExcel;
      const z = { ...(fixZuordnung[k] || {}) };
      delete z.faellig;
      speichereZuordnung(k, z);
      return;
    }
    const rg = e.target.closest("[data-rueckgaengig]");
    if (rg) {
      const k = rg.dataset.rueckgaengig;
      const z = { ...(fixZuordnung[k] || {}) };
      delete z.gekuendigtAb;
      speichereZuordnung(k, z);
    }
  });
  $("fx-alle").addEventListener("click", () => { zustand.fxAlle = !zustand.fxAlle; fixkostenAnsicht(); });
  $("v-erfassen").addEventListener("click", oeffneErfassung);
  $("v-import").addEventListener("click", () => {
    if (zustand.quelle?.beispiel) { melde("Bei den Beispieldaten kann nichts eingefügt werden.", true); return; } $("imp-meldung").hidden = true; $("dlg-import").showModal(); });
  $("v-kopieren-alle").addEventListener("click", () => {
    const o = offeneErfassungen();
    if (o.eintraege.length || o.pikett.length) {
      zeigeKopieren(o.eintraege, o.pikett, `${o.eintraege.length} Vermögenswerte${o.pikett.length ? ` und ${o.pikett.length}× Pikett` : ""} sind noch nicht im Excel.`);
      return;
    }
    const lokal = [...zustand.vmLokal.eintraege].sort((a, b) => a.datum.localeCompare(b.datum));
    zeigeKopieren(lokal, [...zustand.vmLokal.pikett].sort((a, b) => a.datum.localeCompare(b.datum)),
      lokal.length ? `Alles ist schon kopiert. Hier nochmals alle ${lokal.length} in der App erfassten Werte.` : "Noch keine Werte in der App erfasst.");
  });
  $("form-erfassung").addEventListener("submit", e => { e.preventDefault(); speichereErfassung(); });
  $("form-import").addEventListener("submit", e => { e.preventDefault(); importiereText(); });
  $("erf-konto-neu").addEventListener("click", () => {
    const konto = (prompt("Name des Kontos / der Anlage:") || "").trim();
    if (!konto) return;
    const art = window.Analyse.vermoegenEintrag({ datum: "2000-01-01", konto, art: prompt("Art: Konto, Rücklage, Vorsorge, Investment, Schulden oder Kinder", "Konto") || "Konto", stand: 0 }).art;
    if (!zustand.vmLokal.konten.some(k => k.konto === konto)) { zustand.vmLokal.konten.push({ konto, art }); speichereVmLokal(); }
    $("erf-liste").querySelector(".klein-hinweis")?.remove();
    $("erf-liste").insertAdjacentHTML("beforeend", erfassungZeile({ konto, art }));
  });
  $("start-vermoegen").addEventListener("click", () => {
    zustand.quelle = { beispiel: false, geladenAm: new Date().toISOString() };
    setzeBuchungen([], true);
    zeigeAnsicht("vermoegen");
  });

  $("details").addEventListener("toggle", () => { if ($("details").open && zustand.daten) zeichneDiagramme(); });

  $("suche").addEventListener("input", buchungsTabelle);
  for (const id of ["e-kat", "e-spar", "e-gross", "e-umb", "e-regeln", "e-ignorieren", "e-ruecklagen", "e-topf-saldo", "e-topf-ein", "e-bargeld"]) $(id).addEventListener("change", einstellungAendern);

  $("loeschen").addEventListener("click", () => {
    if (!confirm("Gespeicherte Finanzdaten von diesem Gerät löschen – auch die hier erfassten Vermögenswerte, Pikett und von Hand erfassten Ausgaben?\n\nTipp: vorher «Für Excel kopieren» nutzen. Deine Excel-Datei selbst bleibt unverändert.")) return;
    speicherLoeschen(SPEICHER_DATEN);
    speicherLoeschen(SPEICHER_VM);
    speicherLoeschen(SPEICHER_HAND);
    zustand.vmLokal = { eintraege: [], pikett: [], konten: [] };
    zustand.daten = null; zustand.quelle = null; zustand.buchungen = []; zustand.fixkosten = []; zustand.budgetsKonto = {}; zustand.kennzahlen = null; zustand.vermoegen = [];
    for (const id of Object.keys(diagramme)) { diagramme[id].destroy(); delete diagramme[id]; }
    $("dashboard").hidden = true;
    $("start").hidden = false;
    $("status").textContent = "Keine Datei geladen";
    $("datei-text").textContent = "Datei öffnen";
    melde("Die Daten wurden von diesem Gerät gelöscht.");
  });

  $("konten").addEventListener("click", e => {
    const knopf = e.target.closest("[data-entfernen]");
    if (!knopf) return;
    const konto = knopf.dataset.entfernen;
    if (!confirm(`Alle Buchungen von «${konto}» von diesem Gerät entfernen?`)) return;
    const rest = zustand.buchungen.filter(b => konto === "Finanz-Sheet" ? b.quelle !== "sheet" : ((b.kontoQuelle || b.konto) !== konto || b.quelle === "sheet"));
    if (konto === "Finanz-Sheet") zustand.fixkosten = [];
    if (!rest.length && !zustand.fixkosten.length) { $("loeschen").click(); return; }
    rest.forEach((b, i) => { b.nr = i; });
    setzeBuchungen(rest, false);
    speichern();
    melde(`«${konto}» wurde entfernt.`);
  });

  $("regeln-standard").addEventListener("click", () => {
    if (!confirm("Deine Regeln durch die Standard-Regeln ersetzen?")) return;
    $("e-regeln").value = window.Analyse.STANDARD_REGELN;
    einstellungAendern();
  });

  let flussTimer;
  window.addEventListener("resize", () => {
    clearTimeout(flussTimer);
    flussTimer = setTimeout(() => { if (zustand.daten) fluss(); }, 150);
  });

  // Hell/Dunkel gewechselt -> Diagrammfarben neu setzen
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (zustand.daten) { zeichneDiagramme(); vermoegenKarten(); kacheln(); }
  });

  // ---------- Start ----------

  const gespeichert = speicherLesen(SPEICHER_DATEN);
  const nurVermoegen = !gespeichert && (zustand.vmLokal.eintraege.length || zustand.vmLokal.pikett.length || handEintraege().length);
  if (gespeichert && Array.isArray(gespeichert.buchungen) &&
      (gespeichert.buchungen.length || (gespeichert.fixkosten || []).length || (gespeichert.vermoegen || []).length)) {
    zustand.quelle = { beispiel: false, geladenAm: gespeichert.geladenAm || gespeichert.quelle?.geladenAm };
    zustand.fixkosten = gespeichert.fixkosten || [];
    zustand.budgetsKonto = gespeichert.budgetsKonto || {};
    zustand.kennzahlen = gespeichert.kennzahlen || null;
    zustand.vermoegen = gespeichert.vermoegen || [];
    setzeBuchungen(gespeichert.buchungen, true);
  } else if (nurVermoegen) {
    zustand.quelle = { beispiel: false, geladenAm: new Date().toISOString() };
    setzeBuchungen([], true);
  }
  if (zustand.daten) {
    let a = "uebersicht";
    try { a = sessionStorage.getItem("finanzDashboard.ansicht") || a; } catch { /* egal */ }
    zeigeAnsicht(nurVermoegenGeladen() ? "vermoegen" : a);
  }

  // ---------- Versionsnummer und «Was ist neu?» ----------
  const SPEICHER_GESEHEN = "finanzDashboard.gesehenVersion.v1";
  function versionAnzeigen() {
    const V = window.FinanzVersion;
    if (!V) { $("app-version").closest(".fuss-version").hidden = true; return; }
    $("app-version").textContent = `Version ${V.nummer} vom ${Format.datum(V.datum)}`;
    $("neu-liste").innerHTML = V.aenderungen.map(a => `
      <section class="neu-version">
        <h3>Version ${a.nummer} <small>${Format.datum(a.datum)}</small></h3>
        <ul>${a.neu.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
      </section>`).join("");
    // Hinweis nach einem Update – einmal pro neuer Version
    let gesehen = speicherLesen(SPEICHER_GESEHEN);
    if (gesehen == null) {
      // Wer die App schon benutzt hat (Daten auf dem Gerät), sieht die Neuerungen dieser Version einmal
      let benutzt = false;
      try { benutzt = Object.keys(localStorage).some(k => k.startsWith("finanzDashboard.") && k !== SPEICHER_GESEHEN); } catch { /* egal */ }
      if (!benutzt) { speicherSchreiben(SPEICHER_GESEHEN, V.nummer); return; }
      gesehen = V.nummer - 1;
    }
    const neuer = V.aenderungen.filter(a => a.nummer > gesehen);
    if (!neuer.length) return;
    $("neu-hinweis-titel").textContent = neuer.length === 1
      ? `Neu in Version ${V.nummer}` : `Neu seit Version ${gesehen} (jetzt Version ${V.nummer})`;
    $("neu-hinweis-liste").innerHTML = neuer.flatMap(a => a.neu).map(t => `<li>${esc(t)}</li>`).join("");
    $("neu-hinweis").hidden = false;
  }
  const neuGelesen = () => {
    $("neu-hinweis").hidden = true;
    if (window.FinanzVersion) speicherSchreiben(SPEICHER_GESEHEN, window.FinanzVersion.nummer);
  };
  $("neu-ok").addEventListener("click", neuGelesen);
  $("neu-ok2").addEventListener("click", neuGelesen);
  for (const k of document.querySelectorAll("[data-was-ist-neu]")) {
    k.addEventListener("click", () => { if (window.FinanzVersion) { neuGelesen(); $("dlg-neu").showModal(); } });
  }
  versionAnzeigen();

  // ---------- Eigene Händler-Regeln (Schritt 4, nur auf diesem Gerät) ----------
  function hrInfo() {
    const n = haendlerRegeln().length;
    $("hr-info").textContent = n ? `${n} eigene ${n === 1 ? "Regel" : "Regeln"} gespeichert.` : "Noch keine eigenen Regeln.";
  }
  hrInfo();
  function hrKontext() {
    const A = window.Analyse;
    const kategorien = new Set([...A.regelZiele(A.STANDARD_REGELN), ...A.regelZiele(zustand.einst.regeln),
      ...zustand.buchungen.map(b => b.kategorieDatei),
      ...(zustand.daten ? Object.values(zustand.daten.proMonat).flatMap(m => Object.keys(m.nachKategorie)) : []),
      ...fixEff().map(f => f.gruppe)].filter(Boolean).map(k => k.trim().toLowerCase()));
    const fixPosten = new Set(fixEff().flatMap(f => [f.posten, f.postenExcel]).filter(Boolean).map(k => k.trim().toLowerCase()));
    return { kategorien, fixPosten };
  }
  let hrLetzteVorschau = null;
  $("hr-pruefen").addEventListener("click", () => {
    const v = window.Analyse.haendlerRegelnLesen($("hr-text").value, haendlerRegeln(), hrKontext());
    hrLetzteVorschau = v;
    const zeile = x => `<li><span>Zeile ${x.zeile}: <strong>${esc(x.regel ? x.regel.stichwort : x.text)}</strong>${x.regel ? ` → ${esc(x.regel.art)}${x.regel.kategorie ? ` · ${esc(x.regel.kategorie)}` : ""}${x.regel.ausser ? ` · ausser «${esc(x.regel.ausser)}»` : ""}${x.regel.betragBis != null ? ` · bis ${Format.chf(x.regel.betragBis)}` : ""}` : ""}${x.vorher ? ` <em>(bisher ${esc(x.vorher.art)}${x.vorher.kategorie ? ` · ${esc(x.vorher.kategorie)}` : ""})</em>` : ""}${x.grund ? ` – ${esc(x.grund)}` : ""}</span></li>`;
    const teil = (titel, liste, klasse) => liste.length ? `<h4 class="${klasse}">${titel} (${liste.length})</h4><ul class="kurzliste">${liste.map(zeile).join("")}</ul>` : "";
    const anzahl = v.neu.length + v.geaendert.length;
    $("hr-vorschau").innerHTML = teil("Neu", v.neu, "hr-neu") + teil("Geändert", v.geaendert, "hr-geaendert")
      + teil("Schon vorhanden / doppelt", v.doppelt, "hr-doppelt") + teil("Ungültig – wird nicht übernommen", v.ungueltig, "hr-ungueltig")
      + (anzahl ? `<button class="knopf knopf-primaer knopf-klein" type="button" id="hr-uebernehmen">${anzahl} ${anzahl === 1 ? "Regel" : "Regeln"} übernehmen</button>`
        : `<p class="klein-hinweis">Nichts zu übernehmen.</p>`);
    $("hr-vorschau").hidden = false;
  });
  $("hr-vorschau").addEventListener("click", e => {
    if (e.target.id !== "hr-uebernehmen" || !hrLetzteVorschau) return;
    const neu = window.Analyse.haendlerRegelnUebernehmen(haendlerRegeln(), hrLetzteVorschau);
    if (!speicherSchreiben(SPEICHER_HR, neu)) { melde("✗ Speichern fehlgeschlagen.", true); return; }
    const n = hrLetzteVorschau.neu.length, g = hrLetzteVorschau.geaendert.length;
    hrLetzteVorschau = null;
    $("hr-vorschau").hidden = true; $("hr-text").value = "";
    hrInfo();
    if (zustand.buchungen.length) setzeBuchungen(zustand.buchungen, false);
    melde(`✓ ${n} neue und ${g} geänderte Händler-Regeln übernommen.`);
  });
  // ---------- Tägliche Ausgaben von Hand (Schritt 10a) ----------
  function handEintraege() {
    const x = speicherLesen(SPEICHER_HAND);
    return Array.isArray(x) ? x : [];
  }
  function heuteIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function bekannteKategorien() {
    const A = window.Analyse;
    const ohne = new Set(["umbuchung", "lohn", "bargeldreserve", "bargeld", "nicht mitzählen", "nicht zugeordnet", "sparen"]);
    const alle = [...A.regelZiele(A.STANDARD_REGELN), ...A.regelZiele(zustand.einst.regeln),
      ...(zustand.daten ? Object.values(zustand.daten.proMonat).flatMap(m => Object.keys(m.variabelNachKategorie)) : []),
      ...handEintraege().map(e => e.kategorie)];
    const gesehen = new Map();
    for (const k of alle) if (k && !ohne.has(k.trim().toLowerCase()) && !gesehen.has(k.trim().toLowerCase())) gesehen.set(k.trim().toLowerCase(), k.trim());
    return [...gesehen.values()].sort((a, b) => a.localeCompare(b, "de"));
  }
  function zeigeAusgabeDialog(id) {
    const e = id ? handEintraege().find(x => x.id === id) : null;
    $("ag-titel").textContent = e ? "Ausgabe ändern" : "Ausgabe erfassen";
    $("ag-id").value = e ? e.id : "";
    $("ag-betrag").value = e ? e.betrag.toFixed(2) : "";
    $("ag-datum").value = e ? e.datum : heuteIso();
    $("ag-kategorie").value = e ? e.kategorie || "" : "";
    $("ag-zahlungsmittel").value = e ? e.zahlungsmittel : (speicherLesen("finanzDashboard.handLetzte.v1") || {}).zahlungsmittel || "Karte";
    $("ag-konto").value = e ? e.konto : (speicherLesen("finanzDashboard.handLetzte.v1") || {}).konto || "Privat";
    $("ag-notiz").value = e ? e.notiz || "" : "";
    $("ag-loeschen").hidden = !e;
    $("ag-fehler").hidden = true;
    scanInfo(""); $("ag-text-block").hidden = true; $("ag-text").value = "";
    $("ag-kategorien").innerHTML = bekannteKategorien().map(k => `<option value="${esc(k)}"></option>`).join("");
    $("dlg-ausgabe").showModal();
    if (!e) $("ag-betrag").focus();
  }
  function handGespeichert(liste, text) {
    if (!speicherSchreiben(SPEICHER_HAND, liste)) { melde("✗ Speichern fehlgeschlagen (privates Surfen oder Speicher voll?).", true); return false; }
    if (!zustand.quelle) zustand.quelle = { beispiel: false, geladenAm: new Date().toISOString() };
    if (zustand.quelle.beispiel) melde(`${text} Du siehst gerade die Beispieldaten – deine Einträge erscheinen mit deinen eigenen Daten.`);
    else { setzeBuchungen(zustand.buchungen, false); melde(text); }
    return true;
  }
  $("ausgabe-neu").addEventListener("click", () => zeigeAusgabeDialog(""));
  document.addEventListener("click", e => { if (e.target.closest("[data-ausgabe-neu]")) zeigeAusgabeDialog(""); });
  $("form-ausgabe").addEventListener("submit", ev => {
    ev.preventDefault();
    const betrag = Math.round(Number($("ag-betrag").value.replace(/[’'\s]/g, "").replace(",", ".")) * 100) / 100;
    const datum = $("ag-datum").value;
    const fehler = !(betrag > 0) ? "Bitte einen Betrag grösser als 0 eingeben (z.B. 12.50)."
      : !/^\d{4}-\d{2}-\d{2}$/.test(datum) ? "Bitte ein Datum wählen."
      : betrag > 100000 ? "Der Betrag ist sehr hoch – bitte prüfen." : "";
    if (fehler) { $("ag-fehler").textContent = fehler; $("ag-fehler").hidden = false; return; }
    const eintrag = {
      id: $("ag-id").value || `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      datum, betrag, kategorie: $("ag-kategorie").value.trim().slice(0, 60),
      zahlungsmittel: $("ag-zahlungsmittel").value, konto: $("ag-konto").value, notiz: $("ag-notiz").value.trim().slice(0, 80),
    };
    const liste = handEintraege().filter(x => x.id !== eintrag.id);
    liste.push(eintrag);
    speicherSchreiben("finanzDashboard.handLetzte.v1", { zahlungsmittel: eintrag.zahlungsmittel, konto: eintrag.konto });
    if (handGespeichert(liste, `✓ ${Format.chf(betrag)} ${$("ag-id").value ? "geändert" : "erfasst"}.`)) $("dlg-ausgabe").close();
  });
  $("ag-loeschen").addEventListener("click", () => {
    const id = $("ag-id").value;
    if (!id || !confirm("Diese Ausgabe löschen?")) return;
    if (handGespeichert(handEintraege().filter(x => x.id !== id), "Die Ausgabe wurde gelöscht.")) $("dlg-ausgabe").close();
  });
  $("hand-liste").addEventListener("click", e => {
    const b = e.target.closest("[data-hand]");
    if (b) zeigeAusgabeDialog(b.dataset.hand);
  });

  // ---------- Quittung / Screenshot lesen (Schritt 10b) ----------
  // Tesseract.js liegt in vendor/tesseract/ und wird erst beim ersten Scan geladen. Alles bleibt auf dem Gerät.
  let ocrWorker = null;
  function scanInfo(text, art = "") {
    const el = $("ag-scan-info");
    el.textContent = text; el.hidden = !text;
    el.className = `klein-hinweis ag-scan-info ${art}`;
  }
  function ladeSkript(src) {
    return new Promise((ok, nok) => {
      if (window.Tesseract) { ok(); return; }
      const s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = () => nok(new Error("Skript nicht geladen"));
      document.head.appendChild(s);
    });
  }
  // WebAssembly-SIMD vorhanden? (gleiche Prüfung wie in der Bibliothek «wasm-feature-detect»)
  function hatSimd() {
    try {
      return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
    } catch { return false; }
  }
  async function ocrBereit() {
    if (ocrWorker) return ocrWorker;
    scanInfo("Texterkennung wird geladen … Beim ersten Mal sind das ca. 4.5 MB, danach geht es auch offline.");
    await ladeSkript("vendor/tesseract/tesseract.min.js");
    const abs = pfad => new URL(pfad, location.href).href;
    ocrWorker = await window.Tesseract.createWorker("deu", 1, {
      workerPath: abs("vendor/tesseract/worker.min.js"),
      corePath: abs(`vendor/tesseract/tesseract-core-${hatSimd() ? "simd-" : ""}lstm.js`),
      langPath: abs("vendor/tesseract"),
      workerBlobURL: false, gzip: true, cacheMethod: "none",
    });
    return ocrWorker;
  }
  // Bild verkleinern, in Graustufen umwandeln und hellgraue Schrift abdunkeln (Hintergrund wird weiss)
  async function bildVorbereiten(datei, kontrast) {
    const url = URL.createObjectURL(datei);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const f = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, c.width, c.height);
      if (!kontrast) return c;
      const d = ctx.getImageData(0, 0, c.width, c.height);
      const p = d.data;
      const hist = new Uint32Array(256);
      for (let i = 0; i < p.length; i += 4) {
        const v = Math.round(0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]);
        p[i] = v; hist[v]++;
      }
      // Hintergrund = Helligkeit, die 85 % der Pixel nicht übersteigen
      let summe = 0, hg = 255;
      for (let v = 0; v < 256; v++) { summe += hist[v]; if (summe >= 0.85 * (p.length / 4)) { hg = v; break; } }
      const grenze = Math.max(120, Math.min(235, hg - 12));
      for (let i = 0; i < p.length; i += 4) {
        const v = p[i];
        const n = v >= grenze ? 255 : Math.round((v * v) / (grenze * grenze) * 153);
        p[i] = p[i + 1] = p[i + 2] = n;
      }
      ctx.putImageData(d, 0, 0);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function belegUebernehmen(r, quelle) {
    if (!r.gefunden.betrag && !r.gefunden.datum) {
      scanInfo(`In ${quelle} wurde kein Betrag gefunden. Bitte von Hand eintragen.`, "fehler");
      return;
    }
    if (r.betrag != null) $("ag-betrag").value = r.betrag.toFixed(2);
    if (r.datum) $("ag-datum").value = r.datum;
    if (r.geschaeft && !$("ag-notiz").value.trim()) $("ag-notiz").value = r.geschaeft;
    if (r.zahlungsmittel) $("ag-zahlungsmittel").value = r.zahlungsmittel;
    const teile = [r.betrag != null ? Format.chf(r.betrag) : "kein Betrag", r.datum ? Format.datum(r.datum) : "kein Datum"];
    if (r.geschaeft) teile.push(`«${r.geschaeft}»`);
    scanInfo(r.einnahme
      ? `Erkannt: ${teile.join(" · ")}. Achtung: Das sieht nach einem Geldeingang («erhalten») aus – hier werden nur Ausgaben erfasst.`
      : `Erkannt: ${teile.join(" · ")}. Bitte prüfen und speichern.`, r.einnahme ? "fehler" : "ok");
  }
  $("ag-bild").addEventListener("change", async ev => {
    const datei = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!datei) return;
    const knopf = $("ag-speichern");
    knopf.disabled = true;
    try {
      const w = await ocrBereit();
      scanInfo("Text wird gelesen … (nur auf diesem Gerät)");
      let r = window.Analyse.belegLesen((await w.recognize(await bildVorbereiten(datei, true))).data.text);
      if (!r.gefunden.betrag) {   // zweiter Versuch mit dem Originalbild
        const r2 = window.Analyse.belegLesen((await w.recognize(await bildVorbereiten(datei, false))).data.text);
        if (r2.gefunden.betrag) r = r2;
      }
      belegUebernehmen(r, "diesem Bild");
    } catch (err) {
      scanInfo("Das Bild konnte nicht gelesen werden. Versuch es mit «Text einfügen» oder trag die Ausgabe von Hand ein.", "fehler");
      try { if (ocrWorker) await ocrWorker.terminate(); } catch { /* egal */ }
      ocrWorker = null;
    } finally {
      knopf.disabled = false;
    }
  });
  $("ag-text-zeigen").addEventListener("click", () => {
    $("ag-text-block").hidden = !$("ag-text-block").hidden;
    if (!$("ag-text-block").hidden) $("ag-text").focus();
  });
  $("ag-text-lesen").addEventListener("click", () => {
    const t = $("ag-text").value;
    if (!t.trim()) { scanInfo("Bitte zuerst den kopierten Text einfügen.", "fehler"); return; }
    belegUebernehmen(window.Analyse.belegLesen(t), "diesem Text");
    $("ag-text").value = "";   // Text nicht aufbewahren
  });

  function handListe() {
    const m = zustand.monat;
    const alle = zustand.quelle?.beispiel ? [] : handEintraege();
    const liste = alle.filter(e => e.datum.slice(0, 7) === m).sort((a, b) => (a.datum < b.datum ? 1 : -1));
    const doppelt = zustand.handDoppelt || new Map();
    const summe = liste.filter(e => !doppelt.has(e.id)).reduce((a, e) => a + e.betrag, 0);
    $("hand-titel").textContent = liste.length
      ? `Von Hand erfasst im ${Format.monat(m)}: ${liste.length === 1 ? "1 Ausgabe" : `${liste.length} Ausgaben`} · ${Format.chf(summe)}`
      : `Von Hand erfasst im ${Format.monat(m)}: noch nichts`;
    $("hand-liste").innerHTML = liste.map(e => {
      const d = doppelt.get(e.id);
      return `<li class="${d ? "doppelt" : ""}"><button type="button" data-hand="${esc(e.id)}" aria-label="Ausgabe ändern">
        <span class="h-text">${esc(e.notiz || e.kategorie || "Ausgabe")}</span><span class="betrag">${Format.chf(e.betrag)}</span>
        <span class="h-unter">${Format.datum(e.datum)} · ${esc(e.kategorie || "automatisch")} · ${esc(e.zahlungsmittel)} · ${esc(e.konto)}${d ? ` · schon im Auszug vom ${Format.datum(d.datum)} (zählt nur einmal)` : ""}</span>
      </button></li>`;
    }).join("") || '<li class="leer">Tippe auf «+ Ausgabe», um eine Ausgabe festzuhalten – z.B. Bar, Twint oder Karte.</li>';
  }

  function rangliste() {
    const r = window.Analyse.kategorieRangliste(zustand.daten, zustand.monat);
    const total = r.reduce((a, x) => a + x.betrag, 0);
    $("rl-total").textContent = total ? `Total ${Format.chf(total)}` : "";
    const max = r.length ? r[0].betrag : 1;
    $("rl-liste").innerHTML = r.slice(0, 12).map(x => {
      const vergleich = x.schnitt == null ? "" : x.ueber >= 0.5
        ? `<span class="${x.auffaellig ? "hoch" : ""}">${Format.chf(x.ueber)} über deinem Schnitt (${Format.chf(x.schnitt)})</span>`
        : x.ueber <= -0.5 ? `${Format.chf(-x.ueber)} unter deinem Schnitt (${Format.chf(x.schnitt)})` : "wie dein Schnitt";
      const vor = x.vormonat == null ? "" : ` · Vormonat ${Format.chf(x.vormonat)}`;
      return `<li><span class="name">${esc(x.kategorie)}</span><span class="betrag">${Format.chf(x.betrag)}</span>
        <span class="spur" aria-hidden="true"><span class="fuellung" data-breite="${Math.max(1, x.betrag / max * 100).toFixed(1)}"></span></span>
        <span class="detail">${Math.round(x.anteil * 100)} %${vergleich ? ` · ${vergleich}` : ""}${vor}</span></li>`;
    }).join("") || '<li class="leer">Keine variablen Ausgaben in diesem Monat.</li>';
    for (const f of $("rl-liste").querySelectorAll("[data-breite]")) f.style.width = `${f.dataset.breite}%`;
    const spar = r.filter(x => x.auffaellig);
    $("rl-spar").hidden = !spar.length;
    $("rl-spar").innerHTML = spar.slice(0, 3).map(x => `<li class="warnung warnung">${ICONS.warnung}<div><strong>Sparpotenzial: ${esc(x.kategorie)}</strong><span>Diesen Monat ${Format.chf(x.ueber)} über deinem Schnitt der letzten ${x.vergleichsMonate} Monate (${Format.chf(x.schnitt)}).</span></div></li>`).join("");
  }

  function jahresvergleich() {
    const d = zustand.daten;
    const jahre = [...new Set(d.monate.map(m => m.slice(0, 4)))].sort().reverse();
    const sel = $("jv-jahr");
    const gewaehlt = sel.value && jahre.includes(sel.value) ? sel.value : (zustand.monat || jahre[0]).slice(0, 4);
    sel.innerHTML = jahre.map(j => `<option${j === gewaehlt ? " selected" : ""}>${j}</option>`).join("");
    const v = window.Analyse.jahresVergleich(d, gewaehlt, $("jv-art").value);
    const kurz = m => Format.monatKurz(m).split(" ")[0];
    const zelle = (w, schnitt) => w == null ? '<td class="jv-leer">–</td>'
      : `<td class="${schnitt > 0 && w > schnitt * 1.2 && w - schnitt >= 30 ? "jv-hoch" : ""}">${w ? Format.zahl(Math.round(w)) : "0"}</td>`;
    $("jv-tabelle").innerHTML = v.zeilen.length ? `
      <thead><tr><th>Kategorie</th>${v.monate.map(m => `<th>${esc(kurz(m))}</th>`).join("")}<th>Total</th><th>Ø Monat</th></tr></thead>
      <tbody>${v.zeilen.map(z => `<tr><td title="${esc(z.kategorie)}">${esc(z.kategorie)}</td>${z.werte.map(w => zelle(w, z.schnitt)).join("")}
        <td class="jv-sum">${Format.zahl(Math.round(z.total))}</td><td>${Format.zahl(Math.round(z.schnitt))}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total</td>${v.totalProMonat.map(w => w == null ? '<td class="jv-leer">–</td>' : `<td>${Format.zahl(Math.round(w))}</td>`).join("")}
        <td>${Format.zahl(Math.round(v.total))}</td><td>${Format.zahl(Math.round(v.schnitt))}</td></tr></tfoot>`
      : "<tbody><tr><td>Für dieses Jahr gibt es noch keine Ausgaben.</td></tr></tbody>";
    $("jv-info").textContent = v.zeilen.length
      ? `Beträge in CHF, gerundet. ${v.monateMitDaten} ${v.monateMitDaten === 1 ? "Monat" : "Monate"} mit Daten. Rot = mehr als 20 % über dem eigenen Monatsschnitt. Seitlich wischen für alle Monate.`
      : "";
  }
  $("jv-jahr").addEventListener("change", jahresvergleich);
  $("jv-art").addEventListener("change", jahresvergleich);

  // ---------- Monatssumme für Claude ----------
  function zeigeMonatssumme() {
    const m = zustand.monat;
    if (!zustand.daten || !m || !zustand.daten.proMonat[m]) { melde("Für diesen Monat gibt es noch keine Buchungen."); return; }
    const ansicht = zustand.kontoFilter !== "alle" ? `nur ${zustand.kontoFilter.replace(/\s*···\w{4}/g, "")}` : "";
    const text = window.Analyse.monatssumme(zustand.daten, m, {
      erstellt: new Date().toLocaleDateString("de-CH"), ansicht,
    });
    $("ms-text").value = text;
    $("ms-info").textContent = "Nur Summen – keine Einzelbuchungen, Händlernamen oder Kontonummern. "
      + "Kopieren und in den Chat einfügen, oder als .md-Datei auf dem Gerät speichern.";
    const knopf = $("dlg-monatssumme").querySelector("[data-kopiere]");
    knopf.textContent = "Kopieren";
    $("dlg-monatssumme").showModal();
  }
  $("ms-oeffnen").addEventListener("click", zeigeMonatssumme);
  $("ms-speichern").addEventListener("click", () => {
    const text = $("ms-text").value;
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `monatssumme-${zustand.monat}.md`; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    melde(`✓ «monatssumme-${zustand.monat}.md» gespeichert (nur auf diesem Gerät).`);
  });

  $("hr-export").addEventListener("click", () => {
    const regeln = haendlerRegeln();
    if (!regeln.length) { melde("Es gibt noch keine eigenen Regeln zum Exportieren."); return; }
    const text = window.Analyse.haendlerRegelnExport(regeln);
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "haendler-regeln.csv"; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    $("hr-text").value = text;
    melde(`✓ ${regeln.length} Regeln exportiert («haendler-regeln.csv»). Sie stehen auch im Textfeld zum Kopieren. Nicht ins Repository legen.`);
  });
  $("hr-loeschen").addEventListener("click", () => {
    if (!haendlerRegeln().length || !confirm("Alle eigenen Händler-Regeln von diesem Gerät löschen?")) return;
    speicherSchreiben(SPEICHER_HR, []);
    hrInfo();
    if (zustand.buchungen.length) setzeBuchungen(zustand.buchungen, false);
    melde("Die eigenen Händler-Regeln wurden gelöscht.");
  });

  // ---------- Sichern & Wiederherstellen (Datei bleibt auf dem Gerät) ----------
  const SPEICHER_LETZTE_SICHERUNG = "finanzDashboard.letzteSicherung.v1";
  function sicherungInfo() {
    if (!window.Sicherung) { $("sicherung-block").hidden = true; return; }
    const d = speicherLesen(SPEICHER_LETZTE_SICHERUNG);
    const tage = d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : null;
    $("sicherung-info").textContent = d
      ? `Letzte Sicherung auf diesem Gerät: ${Format.datum(d.slice(0, 10))}${tage > 30 ? " – Zeit für eine neue Sicherung." : "."}`
      : "Auf diesem Gerät wurde noch keine Sicherung gespeichert.";
  }
  sicherungInfo();

  const istIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  $("sicherung-erstellen").addEventListener("click", async () => {
    const S = window.Sicherung;
    const sicherung = S.erstellen(speicherLesen);
    const name = S.dateiname();
    const text = JSON.stringify(sicherung, null, 1);
    const fertig = () => {
      speicherSchreiben(SPEICHER_LETZTE_SICHERUNG, new Date().toISOString());
      sicherungInfo();
    };
    // iPhone/iPad: Teilen-Menü («In Dateien sichern») – zuverlässiger als ein Download, auch als Home-Bildschirm-App
    if (istIOS() && navigator.canShare) {
      try {
        const datei = new File([text], name, { type: "application/json" });
        if (navigator.canShare({ files: [datei] })) {
          await navigator.share({ files: [datei] });
          fertig();
          melde(`✓ Sicherung «${name}» erstellt. Bewahre sie in «Dateien» oder OneDrive auf – nicht im öffentlichen Repository.`);
          return;
        }
      } catch (e) {
        if (e && e.name === "AbortError") return;   // abgebrochen
      }
    }
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = name; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    fertig();
    melde(`✓ Sicherung «${name}» gespeichert (Ordner «Downloads»). Bewahre sie gut auf – nicht im öffentlichen Repository.`);
  });

  for (const k of document.querySelectorAll("[data-sicherung-laden]")) {
    k.addEventListener("click", () => {
      if (!window.Sicherung) { melde("✗ Die Sicherungs-Funktion konnte nicht geladen werden. Bitte die Seite neu laden.", true); return; }
      $("sicherung-datei").value = ""; $("sicherung-datei").click();
    });
  }
  $("sicherung-datei").addEventListener("change", async e => {
    const datei = e.target.files && e.target.files[0];
    if (!datei) return;
    const S = window.Sicherung;
    let sicherung;
    try {
      sicherung = S.lesen(await datei.text());
    } catch (err) {
      melde(`✗ ${err instanceof S.SicherungsFehler ? err.message : "Die Datei konnte nicht gelesen werden."}`, true);
      return;
    }
    const alt = {};
    for (const [name, key] of Object.entries(S.SCHLUESSEL)) alt[name] = speicherLesen(key);
    const { werte, zusammenfassung: z } = S.zusammenfuehren(alt, sicherung);
    const vom = sicherung.erstellt ? ` vom ${Format.datum(sicherung.erstellt.slice(0, 10))}` : "";
    const anz = (n, eins, mehr) => `${n} ${n === 1 ? eins : mehr}`;
    const liste = x => {
      const t = [];
      if (x.einstellungen) t.push("Einstellungen und Regeln");
      if (x.fixkosten) t.push(anz(x.fixkosten, "angepasster Fixkosten-Posten", "angepasste Fixkosten-Posten"));
      if (x.markierungen) t.push(anz(x.markierungen, "Markierung (Prüfen/Kündigen)", "Markierungen (Prüfen/Kündigen)"));
      if (x.artKonten) t.push(`Art bei ${anz(x.artKonten, "Vermögenskonto", "Vermögenskonten")}`);
      if (x.vermoegen) t.push(anz(x.vermoegen, "Vermögensstand", "Vermögensstände"));
      if (x.pikett) t.push(anz(x.pikett, "Pikett-Eintrag", "Pikett-Einträge"));
      if (x.bankKonten) t.push(`Kontowahl bei ${anz(x.bankKonten, "Bank-Konto", "Bank-Konten")}`);
      if (x.haendlerRegeln) t.push(anz(x.haendlerRegeln, "Händler-Regel", "Händler-Regeln"));
      if (x.ausgaben) t.push(anz(x.ausgaben, "von Hand erfasste Ausgabe", "von Hand erfasste Ausgaben"));
      return t;
    };
    const total = S.inhaltZaehlen(sicherung.inhalt);
    const excelHinweis = "Die Buchungen aus deiner Excel-Datei sind nie in der Sicherung – die öffnest du auf jedem Gerät mit «Datei öffnen».";
    if (total.leer) {
      alert(`Diese Sicherung${vom} enthält keine Anpassungen.\n\n`
        + "Wahrscheinlich wurde sie in einem Browser erstellt, in dem noch nichts angepasst war. "
        + "Safari, Chrome und die App auf dem Home-Bildschirm haben je einen eigenen Speicher. "
        + "Erstelle die Sicherung dort, wo du Kündigungen, Namen oder Vermögensstände erfasst hast.\n\n" + excelHinweis);
      return;
    }
    const inDatei = liste(total);
    const neuHier = liste({ ...z, einstellungen: z.einstellungen && total.einstellungen });
    if (!confirm(`Sicherung${vom} wiederherstellen?\n\nDie Sicherung enthält:\n• ${inDatei.join("\n• ")}`
      + `\n\nGleiche Einstellungen und Posten werden durch die Sicherung ersetzt. Bereits erfasste Vermögensstände bleiben unverändert`
      + `${z.uebersprungen ? ` (${z.uebersprungen} schon vorhanden)` : ""}.`
      + `${neuHier.length ? "" : "\n\nAuf diesem Gerät ist bereits alles vorhanden."}`
      + `\n\n${excelHinweis}`)) return;
    for (const [name, wert] of Object.entries(werte)) {
      if (!speicherSchreiben(S.SCHLUESSEL[name], wert)) { melde("✗ Speichern fehlgeschlagen (Speicher voll oder gesperrt).", true); return; }
    }
    try { sessionStorage.setItem("finanzDashboard.meldung", `✓ Sicherung${vom} wiederhergestellt. ${zustand.buchungen && zustand.buchungen.length ? "" : "Öffne jetzt deine Excel-Datei mit «Datei öffnen» – die Buchungen sind nicht in der Sicherung."}`); } catch { /* egal */ }
    location.reload();   // alles mit den wiederhergestellten Werten neu aufbauen
  });
  try {
    const m = sessionStorage.getItem("finanzDashboard.meldung");
    if (m) { sessionStorage.removeItem("finanzDashboard.meldung"); melde(m); }
  } catch { /* egal */ }

  // Offline-Funktion (nur über https, z.B. GitHub Pages)
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* ohne Offline-Modus weiter */ });
  }
})();
