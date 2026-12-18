/*
 * Sichern und Wiederherstellen der Anpassungen (nur lokal, ohne Upload).
 *
 * Die Sicherung ist eine kleine JSON-Datei, die auf dem Gerät gespeichert
 * wird (Download bzw. «In Dateien sichern»). Sie enthält NICHT die Daten aus
 * der Excel-Datei – die liest man auf jedem Gerät neu ein –, sondern nur, was
 * es nur in der App gibt:
 *   - Einstellungen (Schwellen, Regeln, «nicht mitzählen», Planwerte …)
 *   - Fixkosten: Konto/Bereich, Name, Betrag, Rechnungsmonate, Kündigungen,
 *     Markierungen «Prüfen»/«Kündigen»
 *   - Vermögen: Art pro Konto, Verlauf-Filter, in der App erfasste Stände und Pikett
 *   - Bank-Konten: zu welchem Konto («Privat», «Gem. Konto») ein Export gehört
 *   - eigene Händler-Regeln
 *
 * Diese Datei rechnet nur (kein Zugriff auf Seite oder Speicher) und wird
 * automatisch getestet (tests/sicherung.test.js).
 */
(function () {
  "use strict";

  const APP = "finanz-dashboard";
  const TYP = "sicherung";
  const VERSION = 1;
  const MAX_ZEICHEN = 5 * 1024 * 1024;   // grössere Dateien sind sicher keine Sicherung

  // Speicher-Schlüssel und ihre Namen in der Sicherung
  const SCHLUESSEL = {
    einstellungen: "finanzDashboard.einstellungen.v1",
    fixZuordnung: "finanzDashboard.fixZuordnung.v1",
    fixMarken: "finanzDashboard.fixMarken.v1",
    vmArt: "finanzDashboard.vmArt.v1",
    vmVerlauf: "finanzDashboard.vmVerlauf.v1",
    vermoegenLokal: "finanzDashboard.vermoegenLokal.v1",
    kontoWahl: "finanzDashboard.kontoWahl.v1",
    haendlerRegeln: "finanzDashboard.haendlerRegeln.v1",
    ausgabenLokal: "finanzDashboard.ausgabenLokal.v1",
  };

  const istObjekt = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const istDatum = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const istMonat = m => typeof m === "string" && /^\d{4}-\d{2}$/.test(m);
  const istZahl = z => typeof z === "number" && isFinite(z);
  const kurz = (s, n = 200) => String(s ?? "").slice(0, n);

  // ---------- Erstellen ----------

  // lies(schluessel) -> gespeicherter Wert oder null
  function erstellen(lies, jetzt = new Date()) {
    const inhalt = {};
    for (const [name, key] of Object.entries(SCHLUESSEL)) {
      const wert = lies(key);
      if (wert != null) inhalt[name] = wert;
    }
    return { app: APP, typ: TYP, version: VERSION, erstellt: jetzt.toISOString(), inhalt };
  }

  function dateiname(jetzt = new Date()) {
    const d = `${jetzt.getFullYear()}-${String(jetzt.getMonth() + 1).padStart(2, "0")}-${String(jetzt.getDate()).padStart(2, "0")}`;
    return `finanz-sicherung-${d}.json`;
  }

  // ---------- Prüfen (Datei kommt von aussen: nichts ungeprüft übernehmen) ----------

  class SicherungsFehler extends Error {}

  function lesen(text) {
    if (typeof text !== "string" || text.length > MAX_ZEICHEN) throw new SicherungsFehler("Die Datei ist zu gross für eine Sicherung.");
    let obj;
    try { obj = JSON.parse(text); } catch { throw new SicherungsFehler("Die Datei ist keine gültige Sicherung (kein lesbares Format)."); }
    return pruefen(obj);
  }

  // Liefert eine bereinigte Sicherung (nur bekannte Teile, nur gültige Werte)
  function pruefen(obj) {
    if (!istObjekt(obj) || obj.app !== APP || obj.typ !== TYP) {
      throw new SicherungsFehler("Das ist keine Sicherung des Finanz-Dashboards.");
    }
    if (!Number.isInteger(obj.version) || obj.version > VERSION) {
      throw new SicherungsFehler("Diese Sicherung stammt aus einer neueren Version. Bitte die Seite neu laden und nochmals versuchen.");
    }
    const ein = istObjekt(obj.inhalt) ? obj.inhalt : {};
    const inhalt = {};

    if (istObjekt(ein.einstellungen)) inhalt.einstellungen = einstellungenPruefen(ein.einstellungen);
    if (istObjekt(ein.fixZuordnung)) inhalt.fixZuordnung = zuordnungPruefen(ein.fixZuordnung);
    if (istObjekt(ein.fixMarken)) {
      inhalt.fixMarken = {};
      for (const [k, v] of Object.entries(ein.fixMarken)) if (v === "pruefen" || v === "kuendigen") inhalt.fixMarken[kurz(k, 400)] = v;
    }
    if (istObjekt(ein.vmArt)) {
      inhalt.vmArt = {};
      for (const [k, v] of Object.entries(ein.vmArt)) if (typeof v === "string" && v) inhalt.vmArt[kurz(k)] = kurz(v, 40);
    }
    if (istObjekt(ein.vmVerlauf)) {
      const v = ein.vmVerlauf;
      inhalt.vmVerlauf = {
        zr: ["3", "6", "12", "ytd", "alle"].includes(v.zr) ? v.zr : "alle",
        ab: v.ab === "auto" || istMonat(v.ab) ? v.ab : "auto",
      };
    }
    if (istObjekt(ein.vermoegenLokal)) inhalt.vermoegenLokal = vermoegenPruefen(ein.vermoegenLokal);
    if (Array.isArray(ein.haendlerRegeln)) {
      const arten = ["Ausgabe", "Einnahme", "Umbuchung", "Fixkosten", "Nicht mitzählen"];
      inhalt.haendlerRegeln = ein.haendlerRegeln
        .filter(r => istObjekt(r) && typeof r.stichwort === "string" && r.stichwort.trim().length >= 2 && arten.includes(r.art))
        .slice(0, 5000)
        .map(r => ({ stichwort: kurz(r.stichwort).trim(), art: r.art, kategorie: kurz(r.kategorie), ausser: kurz(r.ausser),
          betragBis: istZahl(r.betragBis) && r.betragBis > 0 ? r.betragBis : null, notiz: kurz(r.notiz, 300) }));
    }
    if (Array.isArray(ein.ausgabenLokal)) {
      const gesehen = new Set();
      inhalt.ausgabenLokal = ein.ausgabenLokal
        .filter(e => istObjekt(e) && typeof e.id === "string" && e.id && istDatum(e.datum) && istZahl(e.betrag) && e.betrag > 0 && e.betrag <= 1e6)
        .filter(e => !gesehen.has(e.id) && gesehen.add(e.id))
        .slice(0, 20000)
        .map(e => ({ id: kurz(e.id, 40), datum: e.datum, betrag: Math.round(e.betrag * 100) / 100, kategorie: kurz(e.kategorie, 60).trim(),
          zahlungsmittel: ["Bar", "Karte", "Twint", "Andere"].includes(e.zahlungsmittel) ? e.zahlungsmittel : "Andere",
          konto: ["Privat", "Gem. Konto"].includes(e.konto) ? e.konto : "Privat", notiz: kurz(e.notiz, 80).trim() }));
    }
    if (istObjekt(ein.kontoWahl)) {
      inhalt.kontoWahl = {};
      for (const [k, v] of Object.entries(ein.kontoWahl)) if (["Privat", "Gem. Konto", ""].includes(v)) inhalt.kontoWahl[kurz(k, 100)] = v;
    }

    if (!Object.keys(inhalt).length) throw new SicherungsFehler("Die Sicherung ist leer.");
    return { app: APP, typ: TYP, version: obj.version, erstellt: typeof obj.erstellt === "string" ? obj.erstellt : "", inhalt };
  }

  // Ältere Versionen speicherten Kontostand und Einzahlung des Rechnungs-Topfs
  // unter anderen Namen (…Saldo, …Einzahlung). Diese werden übernommen.
  function einstellungenAktualisieren(e) {
    if (!istObjekt(e)) return e;
    const r = { ...e };
    for (const [neu, endung] of [["topfSaldo", /Saldo$/], ["topfEinzahlung", /Einzahlung$/]]) {
      for (const k of Object.keys(r)) {
        if (k === neu || !endung.test(k)) continue;
        if (r[neu] == null || r[neu] === "") r[neu] = r[k];
        delete r[k];
      }
    }
    return r;
  }

  function einstellungenPruefen(e) {
    e = einstellungenAktualisieren(e);
    const r = {};
    for (const k of ["kategorieProzent", "minSparquote", "grosseAusgabe"]) if (istZahl(e[k])) r[k] = e[k];
    if (typeof e.bargeldAlsAusgabe === "boolean") r.bargeldAlsAusgabe = e.bargeldAlsAusgabe;
    for (const k of ["umbuchungen", "regeln", "topfSaldo", "topfEinzahlung", "ignorierePosten", "ruecklagen"]) {
      if (typeof e[k] === "string") r[k] = kurz(e[k], 20000);
    }
    return r;
  }

  function zuordnungPruefen(z) {
    const r = {};
    for (const [k, v] of Object.entries(z)) {
      if (!istObjekt(v)) continue;
      const e = {};
      for (const f of ["konto", "bereich", "name"]) if (typeof v[f] === "string" && v[f]) e[f] = kurz(v[f]);
      if (istZahl(v.betrag) && v.betrag >= 0) e.betrag = v.betrag;
      if (istMonat(v.gekuendigtAb)) e.gekuendigtAb = v.gekuendigtAb;
      if (Array.isArray(v.faellig)) e.faellig = [...new Set(v.faellig.filter(m => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b);
      if (Object.keys(e).length) r[kurz(k, 400)] = e;
    }
    return r;
  }

  function vermoegenPruefen(v) {
    const eintraege = (Array.isArray(v.eintraege) ? v.eintraege : [])
      .filter(e => istObjekt(e) && istDatum(e.datum) && typeof e.konto === "string" && e.konto.trim() && istZahl(e.stand))
      .map(e => ({
        datum: e.datum, konto: kurz(e.konto).trim(), art: kurz(e.art || "Andere", 40), stand: e.stand,
        eingezahlt: istZahl(e.eingezahlt) ? e.eingezahlt : null, notiz: kurz(e.notiz, 500), kopiert: e.kopiert === true,
      }));
    const pikett = (Array.isArray(v.pikett) ? v.pikett : [])
      .filter(p => istObjekt(p) && istDatum(p.datum) && (istZahl(p.betrag) || istZahl(p.anzahl)))
      .map(p => ({
        datum: p.datum, anzahl: istZahl(p.anzahl) ? p.anzahl : null, betrag: istZahl(p.betrag) ? Math.abs(p.betrag) : 0,
        aufKK: p.aufKK === true, kopiert: p.kopiert === true,
      }));
    const konten = (Array.isArray(v.konten) ? v.konten : [])
      .filter(k => istObjekt(k) && typeof k.konto === "string" && k.konto.trim())
      .map(k => ({ konto: kurz(k.konto).trim(), art: kurz(k.art || "Andere", 40) }));
    return { eintraege, pikett, konten };
  }

  // ---------- Zusammenführen ----------

  /*
   * alt: aktueller Speicher { name: wert }, neu: geprüfte Sicherung.
   * - Einstellungen, Zuordnungen, Markierungen, Art: die Sicherung gewinnt
   *   (gleiche Posten/Konten werden überschrieben, andere bleiben).
   * - Vermögens-Erfassungen: werden ergänzt, NIE überschrieben
   *   (gleicher Stichtag + Konto bleibt wie auf dem Gerät).
   * Liefert die neuen Werte und eine kurze Zusammenfassung.
   */
  function zusammenfuehren(alt, neu) {
    const i = neu.inhalt;
    const r = {};
    const z = { einstellungen: false, fixkosten: 0, markierungen: 0, artKonten: 0, vermoegen: 0, pikett: 0, bankKonten: 0, haendlerRegeln: 0, ausgaben: 0, uebersprungen: 0 };
    if (i.einstellungen) { r.einstellungen = { ...(alt.einstellungen || {}), ...i.einstellungen }; z.einstellungen = true; }
    if (i.fixZuordnung) { r.fixZuordnung = { ...(alt.fixZuordnung || {}), ...i.fixZuordnung }; z.fixkosten = Object.keys(i.fixZuordnung).length; }
    if (i.fixMarken) { r.fixMarken = { ...(alt.fixMarken || {}), ...i.fixMarken }; z.markierungen = Object.keys(i.fixMarken).length; }
    if (i.vmArt) { r.vmArt = { ...(alt.vmArt || {}), ...i.vmArt }; z.artKonten = Object.keys(i.vmArt).length; }
    if (i.vmVerlauf) r.vmVerlauf = { ...i.vmVerlauf };
    if (i.haendlerRegeln) {
      // gleiche Regel (Stichwort, Ausser, Grenze) aus der Sicherung gewinnt, andere bleiben
      const k = r => `${String(r.stichwort).toLowerCase()}|${String(r.ausser || "").toLowerCase()}|${r.betragBis ?? ""}`;
      const map = new Map((Array.isArray(alt.haendlerRegeln) ? alt.haendlerRegeln : []).map(r => [k(r), r]));
      for (const r of i.haendlerRegeln) map.set(k(r), r);
      r.haendlerRegeln = [...map.values()]; z.haendlerRegeln = i.haendlerRegeln.length;
    }
    if (i.ausgabenLokal) {
      // gleiche ID: schon vorhanden (bleibt), neue kommen dazu
      const liste = Array.isArray(alt.ausgabenLokal) ? [...alt.ausgabenLokal] : [];
      const ids = new Set(liste.map(e => e && e.id));
      for (const e of i.ausgabenLokal) {
        if (ids.has(e.id)) { z.uebersprungen++; continue; }
        ids.add(e.id); liste.push(e); z.ausgaben++;
      }
      r.ausgabenLokal = liste;
    }
    if (i.kontoWahl) { r.kontoWahl = { ...(alt.kontoWahl || {}), ...i.kontoWahl }; z.bankKonten = Object.keys(i.kontoWahl).length; }
    if (i.vermoegenLokal) {
      const a = alt.vermoegenLokal || {};
      const eintraege = Array.isArray(a.eintraege) ? [...a.eintraege] : [];
      const gesehen = new Set(eintraege.map(e => `${e.datum}|${String(e.konto).trim().toLowerCase()}`));
      for (const e of i.vermoegenLokal.eintraege) {
        const k = `${e.datum}|${e.konto.toLowerCase()}`;
        if (gesehen.has(k)) { z.uebersprungen++; continue; }
        gesehen.add(k); eintraege.push(e); z.vermoegen++;
      }
      const pikett = Array.isArray(a.pikett) ? [...a.pikett] : [];
      const monate = new Set(pikett.map(p => String(p.datum).slice(0, 7)));
      for (const p of i.vermoegenLokal.pikett) {
        if (monate.has(p.datum.slice(0, 7))) { z.uebersprungen++; continue; }
        monate.add(p.datum.slice(0, 7)); pikett.push(p); z.pikett++;
      }
      const konten = Array.isArray(a.konten) ? [...a.konten] : [];
      const namen = new Set(konten.map(k => String(k.konto).toLowerCase()));
      for (const k of i.vermoegenLokal.konten) if (!namen.has(k.konto.toLowerCase())) { namen.add(k.konto.toLowerCase()); konten.push(k); }
      r.vermoegenLokal = { ...a, eintraege, pikett, konten };
    }
    return { werte: r, zusammenfassung: z };
  }

  // Was steht insgesamt in der Sicherung? (für die Rückfrage vor dem Wiederherstellen)
  function inhaltZaehlen(inhalt) {
    const n = x => (istObjekt(x) ? Object.keys(x).length : 0);
    const v = istObjekt(inhalt.vermoegenLokal) ? inhalt.vermoegenLokal : {};
    const z = {
      einstellungen: n(inhalt.einstellungen),
      fixkosten: n(inhalt.fixZuordnung),
      markierungen: n(inhalt.fixMarken),
      artKonten: n(inhalt.vmArt),
      vermoegen: Array.isArray(v.eintraege) ? v.eintraege.length : 0,
      pikett: Array.isArray(v.pikett) ? v.pikett.length : 0,
      bankKonten: n(inhalt.kontoWahl),
      haendlerRegeln: Array.isArray(inhalt.haendlerRegeln) ? inhalt.haendlerRegeln.length : 0,
      ausgaben: Array.isArray(inhalt.ausgabenLokal) ? inhalt.ausgabenLokal.length : 0,
    };
    z.leer = Object.values(z).every(x => x === 0);
    return z;
  }

  window.Sicherung = { SCHLUESSEL, inhaltZaehlen, einstellungenAktualisieren, erstellen, dateiname, lesen, pruefen, zusammenfuehren, SicherungsFehler };
})();
