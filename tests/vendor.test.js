/*
 * Prüft die mitgelieferte Texterkennung (vendor/tesseract/) und die Sicherheitsregeln.
 * Ohne Abhängigkeiten – nur der eingebaute Test-Runner von Node.
 */
"use strict";
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const wurzel = path.join(__dirname, "..");
const ordner = path.join(wurzel, "vendor", "tesseract");

describe("Texterkennung (vendor/tesseract)", () => {
  test("Dateien sind unverändert (Prüfsummen aus vendor/tesseract/README.md)", () => {
    const readme = fs.readFileSync(path.join(ordner, "README.md"), "utf8");
    const zeilen = [...readme.matchAll(/^([0-9a-f]{64})\s+(\S+)$/gm)];
    assert.ok(zeilen.length >= 7, "Prüfsummen fehlen");
    for (const [, summe, datei] of zeilen) {
      const ist = crypto.createHash("sha256").update(fs.readFileSync(path.join(ordner, datei))).digest("hex");
      assert.equal(ist, summe, datei);
    }
  });

  test("Lizenzdateien liegen bei", () => {
    for (const d of ["LICENSE-tesseract.js.md", "LICENSE-tesseract.js-core.txt"]) assert.ok(fs.existsSync(path.join(ordner, d)), d);
  });
});

describe("Sicherheitsregeln (Content-Security-Policy)", () => {
  const html = fs.readFileSync(path.join(wurzel, "index.html"), "utf8");
  const csp = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];

  test("nur eigene Dateien, kein fremder Server", () => {
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'self' 'wasm-unsafe-eval';/);
    assert.match(csp, /connect-src 'self';/);
    assert.match(csp, /worker-src 'self';/);
    assert.doesNotMatch(csp, /https?:|\*|'unsafe-inline'|'unsafe-eval'/);
  });
});
