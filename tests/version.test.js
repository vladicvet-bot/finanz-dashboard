/*
 * Prüft, dass Versionsnummer, «Was ist neu?» und Service Worker zusammenpassen.
 * Start: node --test
 */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const lies = datei => fs.readFileSync(path.join(__dirname, "..", datei), "utf8");
const window = {};
vm.runInNewContext(lies("js/version.js"), { window });
const V = window.FinanzVersion;

test("Versionsnummer in js/version.js und sw.js ist gleich", () => {
  const m = lies("sw.js").match(/const VERSION = "finanz-dashboard-v(\d+)"/);
  assert.ok(m, "VERSION in sw.js nicht gefunden");
  assert.equal(Number(m[1]), V.nummer, "sw.js VERSION und js/version.js passen nicht zusammen");
});

test("«Was ist neu?»: neueste Version zuerst, jede mit Datum und mindestens einem Punkt", () => {
  assert.equal(V.aenderungen[0].nummer, V.nummer);
  V.aenderungen.forEach((a, i) => {
    assert.ok(Number.isInteger(a.nummer));
    assert.match(a.datum, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Array.isArray(a.neu) && a.neu.length > 0, `Version ${a.nummer} ohne Beschreibung`);
    a.neu.forEach(t => assert.ok(typeof t === "string" && t.trim().length > 5));
    if (i > 0) {
      assert.ok(a.nummer < V.aenderungen[i - 1].nummer, "Nummern müssen absteigend sein");
      assert.ok(a.datum <= V.aenderungen[i - 1].datum, "Daten müssen absteigend sein");
    }
  });
});

test("alle Programmdateien sind im Service Worker für den Offline-Modus eingetragen", () => {
  const sw = lies("sw.js");
  const skripte = [...lies("index.html").matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  for (const s of skripte) assert.ok(sw.includes(`"${s}"`), `${s} fehlt in sw.js`);
});
