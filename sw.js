/*
 * Offline-Funktion ("Service Worker").
 * Speichert NUR die Programmdateien der Webseite auf dem Gerät,
 * damit sie auch ohne Internet startet. Deine Finanzdaten werden
 * hier nicht berührt.
 *
 * Nach Änderungen am Code: VERSION erhöhen, damit Geräte die neue
 * Version laden – gleiche Nummer wie in js/version.js (ein Test prüft das).
 */
const VERSION = "finanz-dashboard-v37";
const DATEIEN = [
  "./",
  "index.html",
  "css/style.css",
  "js/xlsx-reader.js",
  "js/rechnen.js",
  "js/sicherung.js",
  "js/version.js",
  "js/app.js",
  "vendor/chart.umd.min.js",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "beispieldaten/beispiel-finanzen.xlsx",
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: "reload" })))).then(() => self.skipWaiting()));
});

// Texterkennung (vendor/tesseract/, ca. 4.5 MB): erst beim ersten Scan geladen und in einem
// eigenen Speicher behalten, damit sie nicht nach jedem Update neu geladen werden muss.
// Bei einer neuen Tesseract-Version hier den Namen ändern.
const OCR_SPEICHER = "tesseract-7.0.0";

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(namen => Promise.all(namen.filter(n => n !== VERSION && n !== OCR_SPEICHER).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Zuerst aus dem Netz (damit Updates ankommen), sonst aus dem Offline-Speicher.
// «no-cache»: beim Server nachfragen statt eine bis zu 10 Minuten alte Kopie
// aus dem Browser-Zwischenspeicher zu nehmen – so kommen Updates sofort an.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  if (new URL(event.request.url).pathname.includes("/vendor/tesseract/")) {
    // Zuerst aus dem Speicher (die Dateien ändern sich nie), sonst aus dem Netz
    event.respondWith(caches.open(OCR_SPEICHER).then(c => c.match(event.request, { ignoreSearch: true })
      .then(treffer => treffer || fetch(event.request).then(antwort => {
        if (antwort.ok) c.put(event.request, antwort.clone());
        return antwort;
      }))));
    return;
  }
  event.respondWith(
    fetch(new Request(event.request.url, { cache: "no-cache", credentials: "same-origin" }))
      .then(antwort => {
        const kopie = antwort.clone();
        if (antwort.ok) caches.open(VERSION).then(c => c.put(event.request, kopie));
        return antwort;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
